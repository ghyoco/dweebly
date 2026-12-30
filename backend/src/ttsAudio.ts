import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  utimesSync,
} from 'node:fs';
import { readFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import { promisify } from 'node:util';
import { HttpError } from './httpError.ts';
import { createRateLimiter, extractClientIp, type RateLimitConfig } from './rateLimit.ts';
import type { WebDatasetBundle } from './types.ts';

export type TtsRateLimitConfig = RateLimitConfig;

export interface TtsServiceConfig {
  cacheDir?: string;
  datasetWebPath: string;
  cacheMaxBytes?: number;
  rateLimit?: RateLimitConfig;
  globalMissRateLimit?: RateLimitConfig;
  maxConcurrentSynthesis?: number;
  maxSynthesisQueue?: number;
  pythonBin?: string;
  trustProxy?: boolean;
}

export interface TtsService {
  handleRequest: (req: IncomingMessage, res: ServerResponse, url: URL) => Promise<void>;
}

interface CachedMp3Entry {
  filePath: string;
  size: number;
  mtimeMs: number;
}

interface FileLease {
  filePath: string;
  release: () => void;
}

const execFileAsync = promisify(execFile);
const TTS_VOICE = 'ja-JP-NanamiNeural';
const MAX_TEXT_LENGTH = 120;
const DEFAULT_CACHE_MAX_BYTES = 50 * 1024 * 1024;
const DEFAULT_RATE_LIMIT: RateLimitConfig = { windowMs: 60_000, maxRequests: 60 };
const DEFAULT_GLOBAL_MISS_LIMIT: RateLimitConfig = { windowMs: 60_000, maxRequests: 20 };
const DEFAULT_MAX_CONCURRENT = 2;
const DEFAULT_MAX_SYNTH_QUEUE = 8;

const EDGE_TTS_SCRIPT = [
  'import asyncio, sys, edge_tts',
  'async def main():',
  '    comm = edge_tts.Communicate(sys.argv[1], voice=sys.argv[2], rate=sys.argv[3])',
  '    await comm.save(sys.argv[4])',
  'asyncio.run(main())',
].join('\n');

function resolveFfmpegBin(): string {
  const override = process.env.FFMPEG_BIN?.trim();
  if (override) return override;
  const local = '/home/gyo/.local/bin/ffmpeg';
  return existsSync(local) ? local : 'ffmpeg';
}

function resolveTtsPythonBin(override?: string): string {
  return override?.trim() || process.env.TTS_PYTHON_BIN?.trim() || 'python3';
}

function cacheKey(text: string, rate: string): string {
  return createHash('sha256').update(`${TTS_VOICE}|${rate}|${text}`).digest('hex').slice(0, 24);
}

function sendJsonError(
  res: ServerResponse,
  status: number,
  error: string,
  extraHeaders?: Record<string, string>,
): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (extraHeaders) {
    for (const [k, v] of Object.entries(extraHeaders)) res.setHeader(k, v);
  }
  res.end(JSON.stringify({ error }));
}

function loadAllowedTtsTexts(datasetWebPath: string): ReadonlySet<string> {
  const allowed = new Set<string>();
  if (!existsSync(datasetWebPath)) return allowed;
  try {
    const bundle = JSON.parse(readFileSync(datasetWebPath, 'utf8')) as Partial<WebDatasetBundle>;
    if (bundle.items?.length) {
      // The trainer generates these sounds and introductory words outside the core curriculum.
      for (const [bases, endings] of [['きしちにひみりぎじびぴ', 'ゃゅょ'], ['キシチニヒミリギジビピ', 'ャュョ']] as const) {
        for (const base of bases) for (const end of endings) allowed.add(base + end);
      }
      const words = 'あい あお いい いえ うえ おい あう いか あか あき いく かお ここ きく おか エイ アイ イエイ オウム イカ カキ エコ ココア キク コイ カイ カカオ';
      for (const word of words.split(' ')) allowed.add(word);
    }
    for (const item of bundle.items ?? []) {
      for (const candidate of [item.surface, item.reading, item.exampleJp]) {
        const trimmed = typeof candidate === 'string' ? candidate.trim() : '';
        if (trimmed) allowed.add(trimmed);
      }
    }
  } catch (err) {
    console.warn('[tts] Failed to load dataset allowlist; failing closed:', err);
  }
  return allowed;
}

function collectCachedMp3s(cacheDir: string): CachedMp3Entry[] {
  const entries: CachedMp3Entry[] = [];
  for (const name of readdirSync(cacheDir)) {
    if (!name.endsWith('.mp3') || name.includes('.raw.') || name.includes('.tmp.')) continue;
    const filePath = path.join(cacheDir, name);
    try {
      const info = lstatSync(filePath);
      if (!info.isSymbolicLink() && info.isFile()) {
        entries.push({ filePath, size: info.size, mtimeMs: info.mtimeMs });
      }
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
    }
  }
  return entries;
}

function pruneAudioCache(
  cacheDir: string,
  maxBytes: number,
  keepPath: string,
  activeFiles: ReadonlyMap<string, number>,
): void {
  const entries = collectCachedMp3s(cacheDir);
  let totalBytes = entries.reduce((sum, entry) => sum + entry.size, 0);
  if (totalBytes <= maxBytes) return;

  entries.sort((a, b) => a.mtimeMs - b.mtimeMs);
  for (const entry of entries) {
    if (totalBytes <= maxBytes) break;
    if (entry.filePath === keepPath || (activeFiles.get(entry.filePath) ?? 0) > 0) continue;
    rmSync(entry.filePath, { force: true });
    totalBytes -= entry.size;
  }
}

async function synthesizeAndPad(
  pythonBin: string,
  text: string,
  rate: string,
  finalPath: string,
): Promise<string> {
  const nonce = randomUUID();
  const rawPath = `${finalPath}.${nonce}.raw.mp3`;
  const tmpPath = `${finalPath}.${nonce}.tmp.mp3`;
  try {
    await execFileAsync(pythonBin, ['-c', EDGE_TTS_SCRIPT, text, TTS_VOICE, rate, rawPath], {
      timeout: 20_000,
    });
    await execFileAsync(
      resolveFfmpegBin(),
      [
        '-nostdin', '-y', '-loglevel', 'error', '-i', rawPath,
        '-af', 'adelay=220|220,apad=pad_dur=0.45',
        '-ar', '24000', '-ac', '1', '-c:a', 'libmp3lame', '-b:a', '64k',
        tmpPath,
      ],
      { timeout: 15_000 },
    );
    renameSync(tmpPath, finalPath);
    return finalPath;
  } catch (err) {
    console.error('[tts] Synthesis failed:', err);
    throw new HttpError(502, 'Audio synthesis failed');
  } finally {
    if (existsSync(rawPath)) rmSync(rawPath, { force: true });
    if (existsSync(tmpPath)) rmSync(tmpPath, { force: true });
  }
}

function createSemaphore(maxConcurrent: number, maxQueue: number): () => Promise<() => void> {
  let active = 0;
  const waiters: Array<() => void> = [];

  return async () => {
    if (active >= maxConcurrent) {
      if (waiters.length >= maxQueue) {
        throw new HttpError(503, 'Audio synthesis busy, try again shortly', { 'Retry-After': '5' });
      }
      await new Promise<void>((resolve) => waiters.push(resolve));
    }
    active += 1;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      active -= 1;
      const next = waiters.shift();
      if (next) next();
    };
  };
}

export function parseByteRange(header: string | undefined, size: number): [number, number] | null {
  if (!header || size <= 0) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match) return null;
  const [, startStr, endStr] = match;
  if (!startStr && !endStr) return null;
  if (!startStr && endStr) {
    const suffix = Number(endStr);
    if (!Number.isInteger(suffix) || suffix <= 0) return null;
    return [Math.max(0, size - suffix), size - 1];
  }
  const start = Number(startStr);
  const end = endStr ? Math.min(size - 1, Number(endStr)) : size - 1;
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || start > end || start >= size) {
    return null;
  }
  return [start, end];
}

async function sendMp3(req: IncomingMessage, res: ServerResponse, filePath: string): Promise<void> {
  const total = statSync(filePath).size;
  res.setHeader('Content-Type', 'audio/mpeg');
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');

  const rangeHeader = req.headers.range;
  if (rangeHeader) {
    const range = parseByteRange(rangeHeader, total);
    if (!range) {
      res.statusCode = 416;
      res.setHeader('Content-Range', `bytes */${total}`);
      res.end();
      return;
    }
    const [start, end] = range;
    res.statusCode = 206;
    res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
    res.setHeader('Content-Length', String(end - start + 1));
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    const buf = await readFile(filePath);
    res.end(buf.subarray(start, end + 1));
    return;
  }

  res.statusCode = 200;
  res.setHeader('Content-Length', String(total));
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  res.end(await readFile(filePath));
}

function touchLru(filePath: string): void {
  try {
    const now = new Date();
    utimesSync(filePath, now, now);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
      console.warn('[tts] Failed to update cache mtime:', err);
    }
  }
}

export function createTtsService(config: TtsServiceConfig): TtsService {
  const allowedTexts = loadAllowedTtsTexts(config.datasetWebPath);
  const checkRateLimit = createRateLimiter(config.rateLimit ?? DEFAULT_RATE_LIMIT);
  const checkGlobalMissLimit = createRateLimiter(config.globalMissRateLimit ?? DEFAULT_GLOBAL_MISS_LIMIT);
  const acquireSynthSlot = createSemaphore(
    config.maxConcurrentSynthesis ?? DEFAULT_MAX_CONCURRENT,
    config.maxSynthesisQueue ?? DEFAULT_MAX_SYNTH_QUEUE,
  );
  const maxBytes = config.cacheMaxBytes ?? DEFAULT_CACHE_MAX_BYTES;
  const pythonBin = resolveTtsPythonBin(config.pythonBin);
  const trustProxy = config.trustProxy ?? true;
  const inFlight = new Map<string, Promise<string>>();
  const activeFiles = new Map<string, number>();

  const retainFile = (filePath: string): FileLease => {
    activeFiles.set(filePath, (activeFiles.get(filePath) ?? 0) + 1);
    let released = false;
    return {
      filePath,
      release: () => {
        if (released) return;
        released = true;
        const count = (activeFiles.get(filePath) ?? 1) - 1;
        if (count <= 0) activeFiles.delete(filePath);
        else activeFiles.set(filePath, count);
      },
    };
  };

  const ensureCachedMp3 = async (text: string, cacheDir: string): Promise<FileLease> => {
    mkdirSync(cacheDir, { recursive: true });
    const rate = text.length <= 4 ? '-22%' : '-12%';
    const key = cacheKey(text, rate);
    const finalPath = path.join(cacheDir, `${key}.mp3`);

    if (existsSync(finalPath) && lstatSync(finalPath).isFile() && statSync(finalPath).size > 0) {
      const lease = retainFile(finalPath);
      touchLru(finalPath);
      return lease;
    }

    const existing = inFlight.get(key);
    if (existing) {
      const savedPath = await existing;
      return retainFile(savedPath);
    }

    const missLimit = checkGlobalMissLimit('global');
    if (!missLimit.allowed) {
      throw new HttpError(429, 'Audio synthesis rate limit exceeded', {
        'Retry-After': String(missLimit.retryAfterSec),
      });
    }

    const releaseSlot = await acquireSynthSlot();
    const job = synthesizeAndPad(pythonBin, text, rate, finalPath)
      .then((savedPath) => {
        pruneAudioCache(cacheDir, maxBytes, savedPath, activeFiles);
        return savedPath;
      })
      .finally(() => {
        inFlight.delete(key);
        releaseSlot();
      });
    inFlight.set(key, job);
    const savedPath = await job;
    return retainFile(savedPath);
  };

  const handleRequest = async (req: IncomingMessage, res: ServerResponse, url: URL): Promise<void> => {
    if (!config.cacheDir) {
      sendJsonError(res, 503, 'Audio cache directory not configured');
      return;
    }
    const limit = checkRateLimit(extractClientIp(req, trustProxy));
    if (!limit.allowed) {
      sendJsonError(res, 429, 'Too many audio requests', { 'Retry-After': String(limit.retryAfterSec) });
      return;
    }
    const text = (url.searchParams.get('text') ?? '').trim();
    if (!text || text.length > MAX_TEXT_LENGTH) {
      sendJsonError(res, 400, `Query param "text" must be 1..${MAX_TEXT_LENGTH} characters`);
      return;
    }
    if (!allowedTexts.has(text)) {
      sendJsonError(res, 404, 'Audio text is not in dataset');
      return;
    }
    const lease = await ensureCachedMp3(text, config.cacheDir);
    try {
      await sendMp3(req, res, lease.filePath);
    } finally {
      lease.release();
    }
  };

  return { handleRequest };
}
