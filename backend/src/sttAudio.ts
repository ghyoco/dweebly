import { execFile, spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createInterface, type Interface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const SRC_DIR = path.dirname(fileURLToPath(import.meta.url));
const BACKEND_ROOT = path.resolve(SRC_DIR, '..');
const MAX_STT_BYTES = 2 * 1024 * 1024;
const IDLE_TIMEOUT_MS = 10 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 30_000;
const WORKER_SCRIPT = [
  'import json, os, sys, wave, numpy as np',
  'from faster_whisper import WhisperModel',
  'model_name = os.environ.get("STT_MODEL", "base")',
  'local_only = os.environ.get("STT_LOCAL_ONLY", "0") == "1"',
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
  '            pcm = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32768.0',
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
  '        out = {"error": str(exc)}',
  '    sys.stdout.write(json.dumps(out, ensure_ascii=False) + "\\n")',
  '    sys.stdout.flush()',
].join('\n');

export interface SttResult {
  text: string;
  alternatives: string[];
  noSpeech: boolean;
}

export interface SttService {
  isAvailable: () => Promise<boolean>;
  transcribe: (audio: Buffer, mode: 'kana' | 'word') => Promise<SttResult>;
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
  const local = '/home/gyo/.local/bin/ffmpeg';
  return existsSync(local) ? local : 'ffmpeg';
}

function resolvePythonBin(override?: string): string {
  if (override?.trim()) return override.trim();
  const venvPy = path.join(BACKEND_ROOT, '.venv', 'bin', 'python');
  return existsSync(venvPy) ? venvPy : 'python3';
}

function isWav16kMonoPcm(buf: Buffer): boolean {
  if (buf.length < 44) return false;
  if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') return false;
  if (buf.toString('ascii', 12, 16) !== 'fmt ') return false;
  return (
    buf.readUInt16LE(20) === 1 &&
    buf.readUInt16LE(22) === 1 &&
    buf.readUInt32LE(24) === 16000 &&
    buf.readUInt16LE(34) === 16
  );
}

async function prepareWav16k(audio: Buffer, workDir: string): Promise<{ wavPath: string; cleanup: () => void }> {
  const id = `${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}`;
  const rawPath = path.join(workDir, `stt-${id}.bin`);
  const wavPath = path.join(workDir, `stt-${id}.wav`);
  const cleanup = () => {
    rmSync(rawPath, { force: true });
    rmSync(wavPath, { force: true });
  };
  if (isWav16kMonoPcm(audio)) {
    writeFileSync(wavPath, audio);
    return { wavPath, cleanup };
  }
  writeFileSync(rawPath, audio);
  try {
    await execFileAsync(
      resolveFfmpegBin(),
      ['-y', '-loglevel', 'error', '-i', rawPath, '-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le', wavPath],
      { timeout: 15_000 },
    );
    return { wavPath, cleanup };
  } catch (err) {
    cleanup();
    const detail = err instanceof Error ? err.message : 'unknown';
    throw Object.assign(new Error(`Audio decode failed: ${detail}`), { statusCode: 400 });
  }
}

function parseJsonLine(line: string): Record<string, unknown> | null {
  try {
    return JSON.parse(line) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function createWorkerHandle(child: ChildProcessWithoutNullStreams, rl: Interface, state: { pending: PendingJob | null }): WorkerHandle {
  const kill = () => {
    rl.close();
    if (!child.killed) child.kill('SIGTERM');
  };
  const send = (payload: { path: string; mode: 'kana' | 'word' }) =>
    new Promise<SttResult>((resolve, reject) => {
      const timer = setTimeout(() => {
        kill();
        if (!state.pending) return;
        const job = state.pending;
        state.pending = null;
        job.reject(new Error('STT worker timed out'));
      }, REQUEST_TIMEOUT_MS);
      state.pending = { resolve, reject, timer };
      child.stdin.write(`${JSON.stringify(payload)}\n`);
    });
  return { send, kill };
}

function spawnWorker(pythonBin: string, onExit: () => void): Promise<WorkerHandle> {
  return new Promise((resolve, reject) => {
    const child = spawn(pythonBin, ['-u', '-c', WORKER_SCRIPT], { stdio: ['pipe', 'pipe', 'pipe'] });
    const rl = createInterface({ input: child.stdout });
    const state: { pending: PendingJob | null; ready: boolean; stderr: string[] } = { pending: null, ready: false, stderr: [] };
    const handle = createWorkerHandle(child, rl, state);

    const fail = (err: Error) => {
      onExit();
      if (!state.ready) return reject(err);
      if (!state.pending) return;
      clearTimeout(state.pending.timer);
      const job = state.pending;
      state.pending = null;
      job.reject(err);
    };

    child.stderr.on('data', (chunk: Buffer) => state.stderr.push(chunk.toString('utf8')));
    child.on('error', fail);
    child.on('exit', (code) => {
      const detail = state.stderr.join('').trim().slice(-300);
      fail(new Error(`STT worker exited (${code ?? 'signal'})${detail ? `: ${detail}` : ''}`));
    });
    rl.on('line', (line) => {
      const msg = parseJsonLine(line);
      if (!msg) return;
      if (!state.ready && msg.ready === true) {
        state.ready = true;
        return resolve(handle);
      }
      if (!state.pending) return;
      clearTimeout(state.pending.timer);
      const job = state.pending;
      state.pending = null;
      if (typeof msg.error === 'string') job.reject(new Error(msg.error));
      else {
        const alts = Array.isArray(msg.alternatives) ? msg.alternatives.map(String).filter(Boolean) : [];
        job.resolve({ text: String(msg.text ?? ''), alternatives: alts, noSpeech: Boolean(msg.noSpeech) });
      }
    });
  });
}

export function createSttService(pythonBinOverride?: string): SttService {
  const pythonBin = resolvePythonBin(pythonBinOverride);
  const workDir = path.join(tmpdir(), 'japun-stt');
  mkdirSync(workDir, { recursive: true });
  let availability: Promise<boolean> | null = null;
  let worker: Promise<WorkerHandle> | null = null;
  let idleTimer: NodeJS.Timeout | null = null;
  let queue: Promise<void> = Promise.resolve();

  const clearIdle = () => {
    if (idleTimer) clearTimeout(idleTimer);
    idleTimer = null;
  };
  const close = () => {
    clearIdle();
    const current = worker;
    worker = null;
    if (current) void current.then((w) => w.kill()).catch(() => {});
  };
  const isAvailable = () => {
    availability ??= execFileAsync(pythonBin, ['-c', 'import faster_whisper, numpy'], { timeout: 5_000 })
      .then(() => true)
      .catch(() => false);
    return availability;
  };
  const ensureWorker = () => {
    worker ??= spawnWorker(pythonBin, () => {
      worker = null;
      clearIdle();
    }).catch((err) => {
      worker = null;
      throw err;
    });
    return worker;
  };
  const transcribe = (audio: Buffer, mode: 'kana' | 'word'): Promise<SttResult> => {
    const run = async (): Promise<SttResult> => {
      if (!(await isAvailable())) {
        throw Object.assign(new Error('Speech recognition worker is unavailable'), { statusCode: 503 });
      }
      const { wavPath, cleanup } = await prepareWav16k(audio, workDir);
      try {
        const active = await ensureWorker();
        clearIdle();
        idleTimer = setTimeout(close, IDLE_TIMEOUT_MS);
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
  return { isAvailable, transcribe, close };
}

async function readBinaryBody(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > MAX_STT_BYTES) {
      throw Object.assign(new Error('Audio clip too large'), { statusCode: 413 });
    }
    chunks.push(buf);
  }
  return Buffer.concat(chunks);
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

export async function handleSttStatus(res: ServerResponse, stt?: SttService): Promise<void> {
  const available = stt ? await stt.isAvailable() : false;
  res.setHeader('Cache-Control', 'no-store');
  sendJson(res, 200, { available });
}

export async function handleSttTranscribe(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  stt?: SttService,
): Promise<void> {
  if (!stt) {
    sendJson(res, 503, { error: 'Speech recognition is not enabled on this server' });
    return;
  }
  const body = await readBinaryBody(req);
  if (body.length < 44) {
    sendJson(res, 400, { error: 'Audio payload is empty or too short' });
    return;
  }
  const mode = url.searchParams.get('mode') === 'kana' ? 'kana' : 'word';
  const result = await stt.transcribe(body, mode);
  sendJson(res, 200, result);
}
