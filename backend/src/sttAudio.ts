import { execFile, spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { chmodSync, existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createInterface, type Interface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { HttpError } from './httpError.ts';
import { createRateLimiter, extractClientIp, type RateLimitConfig } from './rateLimit.ts';

const execFileAsync = promisify(execFile);
const SRC_DIR = path.dirname(fileURLToPath(import.meta.url));
const BACKEND_ROOT = path.resolve(SRC_DIR, '..');
const MAX_STT_BYTES = 1 * 1024 * 1024;
const MAX_AUDIO_SECONDS = 15;
const MAX_WAV_BYTES = 524_288;
const DEFAULT_MAX_QUEUE = 4;
const IDLE_TIMEOUT_MS = 10 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 30_000;
const WORKER_STARTUP_TIMEOUT_MS = 30_000;
const KILL_ESCALATION_MS = 2_000;
const MAX_STDERR_CHARS = 4096;
const DEFAULT_IP_RATE_LIMIT: RateLimitConfig = { windowMs: 60_000, maxRequests: 10 };
const DEFAULT_GLOBAL_RATE_LIMIT: RateLimitConfig = { windowMs: 60_000, maxRequests: 20 };

const WORKER_SCRIPT = [
  'import json, os, sys, wave, numpy as np',
  'from faster_whisper import WhisperModel',
  'model_name = os.environ.get("STT_MODEL", "base")',
  'local_only = os.environ.get("STT_LOCAL_ONLY", "1") != "0"',
  'model = WhisperModel(model_name, device="cpu", compute_type="int8", cpu_threads=4, local_files_only=local_only)',
  'moonshine = None',
  'try:',
  '    from moonshine_voice import Transcriber, ModelArch',
  '    mpath = os.path.expanduser("~/.cache/moonshine_voice/download.moonshine.ai/model/small-streaming-ja/quantized_26_08_23")',
  '    if os.path.isdir(mpath):',
  '        moonshine = Transcriber(model_path=mpath, model_arch=ModelArch.SMALL_STREAMING)',
  'except Exception:',
  '    moonshine = None',
  'sys.stdout.write(json.dumps({"ready": True}) + "\\n")',
  'sys.stdout.flush()',
  'for raw in sys.stdin:',
  '    line = raw.strip()',
  '    if not line: continue',
  '    try:',
  '        req = json.loads(line)',
  '        with wave.open(req["path"], "rb") as w:',
  '            nframes = w.getnframes()',
  '            if w.getframerate() != 16000 or w.getnchannels() != 1 or w.getsampwidth() != 2 or nframes > 16000 * 15:',
  '                raise ValueError("PUBLIC:Audio exceeds 15s duration or format limits")',
  '            pcm = np.frombuffer(w.readframes(nframes), dtype=np.int16).astype(np.float32) / 32768.0',
  '        rms = float(np.sqrt(np.mean(pcm * pcm))) if len(pcm) else 0.0',
  '        if rms < 0.004:',
  '            out = {"text": "", "alternatives": [], "noSpeech": True}',
  '        else:',
  '            alts = []',
  '            is_kana = req.get("mode") == "kana"',
  '            if moonshine is not None and not is_kana:',
  '                res = moonshine.transcribe_without_streaming(pcm.tolist(), 16000)',
  '                mtext = "".join(ln.text for ln in res.lines).strip()',
  '                if mtext: alts.append(mtext)',
  '            segs, _ = model.transcribe(pcm, language="ja", beam_size=3, temperature=0.0, vad_filter=False, condition_on_previous_text=False, max_new_tokens=32)',
  '            seg_list = list(segs)',
  '            wtext = "".join(s.text for s in seg_list).strip()',
  '            w_no_speech = (not wtext) or (len(seg_list) > 0 and all(s.no_speech_prob > 0.85 for s in seg_list))',
  '            if not w_no_speech and wtext not in alts: alts.append(wtext)',
  '            out = {"text": alts[0] if alts else "", "alternatives": alts, "noSpeech": len(alts) == 0}',
  '    except Exception as exc:',
  '        msg = str(exc)',
  '        out = {"error": msg[7:], "public": True} if msg.startswith("PUBLIC:") else {"error": msg}',
  '    sys.stdout.write(json.dumps(out, ensure_ascii=False) + "\\n")',
  '    sys.stdout.flush()',
].join('\n');

export interface SttResult {
  text: string;
  alternatives: string[];
  noSpeech: boolean;
}

export interface SttServiceConfig {
  pythonBin?: string;
  rateLimit?: RateLimitConfig;
  globalRateLimit?: RateLimitConfig;
  maxQueue?: number;
  trustProxy?: boolean;
}

export interface SttService {
  isAvailable: () => Promise<boolean>;
  handleTranscribe: (req: IncomingMessage, res: ServerResponse, url: URL) => Promise<void>;
  close: () => void;
}

interface PendingJob {
  resolve: (value: SttResult) => void;
  reject: (err: Error) => void;
  timer: NodeJS.Timeout;
}

interface WorkerHandle {
  send: (payload: { path: string; mode: 'kana' | 'word' }) => Promise<SttResult>;
  kill: () => void;
}

function resolveFfmpegBin(): string {
  const override = process.env.FFMPEG_BIN?.trim();
  if (override) return override;
  const local = '/home/gyo/.local/bin/ffmpeg';
  return existsSync(local) ? local : 'ffmpeg';
}

function resolvePythonBin(override?: string): string {
  if (override?.trim()) return override.trim();
  const venvPy = path.join(BACKEND_ROOT, '.venv', 'bin', 'python');
  return existsSync(venvPy) ? venvPy : 'python3';
}

export function isSupportedAudioHeader(buf: Buffer): boolean {
  if (buf.length < 12) return false;
  const head4 = buf.toString('ascii', 0, 4);
  if (head4 === 'RIFF' && buf.toString('ascii', 8, 12) === 'WAVE') return true;
  if (head4 === 'OggS' || head4 === 'fLaC') return true;
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) return true;
  if (buf.toString('ascii', 4, 8) === 'ftyp') return true;
  if (buf.toString('ascii', 0, 3) === 'ID3') return true;
  return buf[0] === 0xff && ((buf[1] ?? 0) & 0xe0) === 0xe0;
}

function isWav16kMonoPcm(buf: Buffer): boolean {
  if (buf.length < 44 || buf.length > MAX_WAV_BYTES) return false;
  if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') return false;
  if (buf.toString('ascii', 12, 16) !== 'fmt ') return false;
  return (
    buf.readUInt16LE(20) === 1 &&
    buf.readUInt16LE(22) === 1 &&
    buf.readUInt32LE(24) === 16000 &&
    buf.readUInt16LE(34) === 16
  );
}

async function prepareWav16k(
  audio: Buffer,
  workDir: string,
): Promise<{ wavPath: string; cleanup: () => void }> {
  const id = randomUUID();
  const rawPath = path.join(workDir, `stt-${id}.bin`);
  const wavPath = path.join(workDir, `stt-${id}.wav`);
  const cleanup = () => {
    rmSync(rawPath, { force: true });
    rmSync(wavPath, { force: true });
  };
  if (isWav16kMonoPcm(audio)) {
    writeFileSync(wavPath, audio, { mode: 0o600 });
    return { wavPath, cleanup };
  }
  writeFileSync(rawPath, audio, { mode: 0o600 });
  try {
    await execFileAsync(
      resolveFfmpegBin(),
      [
        '-nostdin', '-y', '-loglevel', 'error', '-protocol_whitelist', 'file',
        '-i', rawPath, '-vn', '-sn', '-dn', '-t', String(MAX_AUDIO_SECONDS),
        '-fs', String(MAX_WAV_BYTES), '-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le', wavPath,
      ],
      { timeout: 15_000 },
    );
    return { wavPath, cleanup };
  } catch (err) {
    cleanup();
    console.error('[stt] Audio decode failed:', err);
    throw new HttpError(400, 'Audio decode failed');
  }
}

function parseJsonLine(line: string): Record<string, unknown> | null {
  try {
    return JSON.parse(line) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function terminateChild(child: ChildProcessWithoutNullStreams): void {
  if (child.exitCode !== null || child.signalCode !== null) return;
  child.kill('SIGTERM');
  const forceTimer = setTimeout(() => {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
  }, KILL_ESCALATION_MS);
  forceTimer.unref();
}

function createWorkerHandle(
  child: ChildProcessWithoutNullStreams,
  rl: Interface,
  state: { pending: PendingJob | null; intentionalKill: boolean },
): WorkerHandle {
  const kill = () => {
    state.intentionalKill = true;
    rl.close();
    terminateChild(child);
  };
  const send = (payload: { path: string; mode: 'kana' | 'word' }) =>
    new Promise<SttResult>((resolve, reject) => {
      const timer = setTimeout(() => {
        kill();
        const job = state.pending;
        state.pending = null;
        job?.reject(new HttpError(504, 'Speech recognition timed out'));
      }, REQUEST_TIMEOUT_MS);
      state.pending = { resolve, reject, timer };
      child.stdin.write(`${JSON.stringify(payload)}\n`);
    });
  return { send, kill };
}

function handleWorkerLine(
  line: string,
  state: { pending: PendingJob | null; ready: boolean },
  startupTimer: NodeJS.Timeout,
  handle: WorkerHandle,
  resolveReady: (h: WorkerHandle) => void,
): void {
  const msg = parseJsonLine(line);
  if (!msg) return;
  if (!state.ready && msg.ready === true) {
    state.ready = true;
    clearTimeout(startupTimer);
    resolveReady(handle);
    return;
  }
  const job = state.pending;
  if (!job) return;
  clearTimeout(job.timer);
  state.pending = null;
  if (typeof msg.error === 'string') {
    if (msg.public === true) job.reject(new HttpError(400, msg.error));
    else {
      console.error('[stt] Worker transcription error:', msg.error);
      job.reject(new HttpError(500, 'Speech recognition failed'));
    }
    return;
  }
  const alts = Array.isArray(msg.alternatives) ? msg.alternatives.map(String).filter(Boolean) : [];
  job.resolve({ text: String(msg.text ?? ''), alternatives: alts, noSpeech: Boolean(msg.noSpeech) });
}

function spawnWorker(
  pythonBin: string,
  onChild: (child: ChildProcessWithoutNullStreams | null) => void,
  onExit: () => void,
): Promise<WorkerHandle> {
  return new Promise((resolve, reject) => {
    const child = spawn(pythonBin, ['-u', '-c', WORKER_SCRIPT], { stdio: ['pipe', 'pipe', 'pipe'] });
    onChild(child);
    const rl = createInterface({ input: child.stdout });
    const state = { pending: null as PendingJob | null, ready: false, stderr: '', intentionalKill: false };
    const handle = createWorkerHandle(child, rl, state);

    const fail = (err: Error, logDetail?: string) => {
      clearTimeout(startupTimer);
      onChild(null);
      onExit();
      if (logDetail && !state.intentionalKill) console.error('[stt] Worker failure:', logDetail);
      if (!state.ready) return reject(err);
      const job = state.pending;
      state.pending = null;
      if (job) {
        clearTimeout(job.timer);
        job.reject(err);
      }
    };
    const startupTimer = setTimeout(() => {
      handle.kill();
      fail(new HttpError(503, 'Speech recognition worker startup timed out'), 'startup timeout');
    }, WORKER_STARTUP_TIMEOUT_MS);

    child.stderr.on('data', (chunk: Buffer) => {
      state.stderr = (state.stderr + chunk.toString('utf8')).slice(-MAX_STDERR_CHARS);
    });
    child.on('error', (err) => fail(new HttpError(503, 'Speech recognition worker unavailable'), err.message));
    child.on('exit', (code) => fail(new HttpError(503, 'Speech recognition worker exited'), `code=${code ?? 'signal'} stderr=${state.stderr.trim().slice(-300)}`));
    rl.on('line', (line) => handleWorkerLine(line, state, startupTimer, handle, resolve));
  });
}

async function readBinaryBody(req: IncomingMessage): Promise<Buffer> {
  const rawLength = req.headers['content-length'];
  const declared = typeof rawLength === 'string' ? Number(rawLength) : NaN;
  if (Number.isFinite(declared) && declared > MAX_STT_BYTES) {
    req.pause();
    throw new HttpError(413, 'Audio clip too large');
  }
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > MAX_STT_BYTES) {
      req.pause();
      throw new HttpError(413, 'Audio clip too large');
    }
    chunks.push(buf);
  }
  return Buffer.concat(chunks);
}

function sendJson(
  res: ServerResponse,
  status: number,
  payload: unknown,
  extraHeaders?: Record<string, string>,
): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (extraHeaders) {
    for (const [k, v] of Object.entries(extraHeaders)) res.setHeader(k, v);
  }
  res.end(JSON.stringify(payload));
}

function trackDisconnect(req: IncomingMessage, res: ServerResponse): () => boolean {
  let closed = false;
  req.on('aborted', () => { closed = true; });
  res.on('close', () => { if (!res.writableEnded) closed = true; });
  return () => closed || res.destroyed;
}

function createWorkerPool(pythonBin: string, workDir: string) {
  let availability: Promise<boolean> | null = null;
  let worker: Promise<WorkerHandle> | null = null;
  let activeChild: ChildProcessWithoutNullStreams | null = null;
  let idleTimer: NodeJS.Timeout | null = null;
  let queue: Promise<void> = Promise.resolve();

  const clearIdle = () => {
    if (idleTimer) clearTimeout(idleTimer);
    idleTimer = null;
  };
  const closeWorker = () => {
    clearIdle();
    const current = worker;
    worker = null;
    if (activeChild) terminateChild(activeChild);
    if (current) void current.then((w) => w.kill()).catch((err) => console.error('[stt] Close error:', err));
  };
  const isAvailable = () => {
    availability ??= execFileAsync(pythonBin, ['-c', 'import faster_whisper, numpy'], { timeout: 5_000 })
      .then(() => true)
      .catch(() => false);
    return availability;
  };
  const ensureWorker = () => {
    worker ??= spawnWorker(
      pythonBin,
      (child) => { activeChild = child; },
      () => { worker = null; clearIdle(); },
    ).catch((err) => {
      worker = null;
      throw err;
    });
    return worker;
  };
  const enqueue = (audio: Buffer, mode: 'kana' | 'word', isDisconnected: () => boolean) => {
    const run = async (): Promise<SttResult | null> => {
      if (isDisconnected()) return null;
      if (!(await isAvailable())) throw new HttpError(503, 'Speech recognition worker is unavailable');
      const { wavPath, cleanup } = await prepareWav16k(audio, workDir);
      try {
        if (isDisconnected()) return null;
        const active = await ensureWorker();
        if (isDisconnected()) return null;
        clearIdle();
        idleTimer = setTimeout(closeWorker, IDLE_TIMEOUT_MS);
        idleTimer.unref();
        return await active.send({ path: wavPath, mode });
      } finally {
        cleanup();
      }
    };
    const next = queue.then(run, run);
    queue = next.then(() => undefined, () => undefined);
    return next;
  };
  return { isAvailable, enqueue, closeWorker };
}

export function createSttService(config: SttServiceConfig = {}): SttService {
  const workDir = mkdtempSync(path.join(tmpdir(), 'japun-stt-'));
  chmodSync(workDir, 0o700);
  const pool = createWorkerPool(resolvePythonBin(config.pythonBin), workDir);
  const maxQueue = config.maxQueue ?? DEFAULT_MAX_QUEUE;
  const trustProxy = config.trustProxy ?? true;
  const checkIpLimit = createRateLimiter(config.rateLimit ?? DEFAULT_IP_RATE_LIMIT);
  const checkGlobalLimit = createRateLimiter(config.globalRateLimit ?? DEFAULT_GLOBAL_RATE_LIMIT);
  let inFlightCount = 0;

  const handleTranscribe = async (req: IncomingMessage, res: ServerResponse, url: URL): Promise<void> => {
    const ipLimit = checkIpLimit(extractClientIp(req, trustProxy));
    if (!ipLimit.allowed) return sendJson(res, 429, { error: 'Too many speech requests' }, { 'Retry-After': String(ipLimit.retryAfterSec) });
    const globalLimit = checkGlobalLimit('global');
    if (!globalLimit.allowed) return sendJson(res, 429, { error: 'Speech recognition rate limit exceeded' }, { 'Retry-After': String(globalLimit.retryAfterSec) });
    if (inFlightCount >= maxQueue) return sendJson(res, 503, { error: 'Speech recognition busy, try again shortly' }, { 'Retry-After': '5' });

    inFlightCount += 1;
    const isDisconnected = trackDisconnect(req, res);
    try {
      const body = await readBinaryBody(req);
      if (isDisconnected()) return;
      if (body.length < 44) return sendJson(res, 400, { error: 'Audio payload is empty or too short' });
      if (!isSupportedAudioHeader(body)) return sendJson(res, 400, { error: 'Unsupported audio format' });
      const mode = url.searchParams.get('mode') === 'kana' ? 'kana' : 'word';
      const result = await pool.enqueue(body, mode, isDisconnected);
      if (result && !isDisconnected() && !res.headersSent) sendJson(res, 200, result);
    } finally {
      inFlightCount -= 1;
    }
  };

  const close = () => {
    pool.closeWorker();
    rmSync(workDir, { recursive: true, force: true });
  };
  return { isAvailable: pool.isAvailable, handleTranscribe, close };
}

export async function handleSttStatus(
  res: ServerResponse,
  stt: SttService | undefined,
  authorized: boolean,
): Promise<void> {
  const available = authorized && stt ? await stt.isAvailable() : false;
  res.setHeader('Cache-Control', 'no-store');
  sendJson(res, 200, { available });
}
