import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const TTS_VOICE = 'ja-JP-NanamiNeural';
const MAX_TEXT_LENGTH = 120;
const EDGE_TTS_SCRIPT = [
  'import asyncio, sys, edge_tts',
  'async def main():',
  '    comm = edge_tts.Communicate(sys.argv[1], voice=sys.argv[2], rate=sys.argv[3])',
  '    await comm.save(sys.argv[4])',
  'asyncio.run(main())',
].join('\n');

const inFlight = new Map<string, Promise<string>>();

function resolveFfmpegBin(): string {
  const local = '/home/gyo/.local/bin/ffmpeg';
  return existsSync(local) ? local : 'ffmpeg';
}

function cacheKey(text: string, rate: string): string {
  return createHash('sha256').update(`${TTS_VOICE}|${rate}|${text}`).digest('hex').slice(0, 24);
}

function sendJsonError(res: ServerResponse, status: number, error: string): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify({ error }));
}

async function synthesizeAndPad(text: string, rate: string, finalPath: string): Promise<string> {
  const rawPath = `${finalPath}.${process.pid}.${Date.now()}.raw.mp3`;
  const tmpPath = `${finalPath}.${process.pid}.${Date.now()}.tmp.mp3`;
  try {
    await execFileAsync('python3', ['-c', EDGE_TTS_SCRIPT, text, TTS_VOICE, rate, rawPath], {
      timeout: 20_000,
    });
    await execFileAsync(
      resolveFfmpegBin(),
      [
        '-y',
        '-loglevel',
        'error',
        '-i',
        rawPath,
        '-af',
        'adelay=220|220,apad=pad_dur=0.45',
        '-ar',
        '24000',
        '-ac',
        '1',
        '-c:a',
        'libmp3lame',
        '-b:a',
        '64k',
        tmpPath,
      ],
      { timeout: 15_000 },
    );
    renameSync(tmpPath, finalPath);
    return finalPath;
  } finally {
    if (existsSync(rawPath)) rmSync(rawPath, { force: true });
    if (existsSync(tmpPath)) rmSync(tmpPath, { force: true });
  }
}

async function ensureCachedMp3(text: string, cacheDir: string): Promise<string> {
  mkdirSync(cacheDir, { recursive: true });
  const rate = text.length <= 4 ? '-22%' : '-12%';
  const key = cacheKey(text, rate);
  const finalPath = path.join(cacheDir, `${key}.mp3`);
  if (existsSync(finalPath) && statSync(finalPath).size > 0) return finalPath;

  const existing = inFlight.get(key);
  if (existing) return existing;

  const job = synthesizeAndPad(text, rate, finalPath).finally(() => {
    inFlight.delete(key);
  });
  inFlight.set(key, job);
  return job;
}

function parseByteRange(header: string | undefined, size: number): [number, number] | null {
  if (!header) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match) return null;
  const start = match[1] ? Number(match[1]) : 0;
  const end = match[2] ? Math.min(size - 1, Number(match[2])) : size - 1;
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || start > end || start >= size) {
    return null;
  }
  return [start, end];
}

function sendMp3(req: IncomingMessage, res: ServerResponse, filePath: string): void {
  const buf = readFileSync(filePath);
  const total = buf.length;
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
    res.end(buf.subarray(start, end + 1));
    return;
  }

  res.statusCode = 200;
  res.setHeader('Content-Length', String(total));
  res.end(buf);
}

export async function handleTtsAudio(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  cacheDir?: string,
): Promise<void> {
  if (!cacheDir) {
    sendJsonError(res, 503, 'Audio cache directory not configured');
    return;
  }
  const text = (url.searchParams.get('text') ?? '').trim();
  if (!text || text.length > MAX_TEXT_LENGTH) {
    sendJsonError(res, 400, `Query param "text" must be 1..${MAX_TEXT_LENGTH} characters`);
    return;
  }
  const mp3Path = await ensureCachedMp3(text, cacheDir);
  sendMp3(req, res, mp3Path);
}
