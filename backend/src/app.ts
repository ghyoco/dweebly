import { timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import {
  countEvents,
  insertReviewEvents,
  openSyncDb,
  pullReviewEvents,
  readDatasetStats,
} from './db.ts';
import { tryServeStaticWeb } from './staticWeb.ts';
import { createSttService, handleSttStatus, handleSttTranscribe, type SttService } from './sttAudio.ts';
import { handleTtsAudio } from './ttsAudio.ts';
import { parsePushPayload, parseSinceSeq } from './validation.ts';

export interface SyncServerConfig {
  syncDbPath: string;
  datasetWebPath: string;
  datasetSqlitePath: string;
  syncApiToken?: string;
  webDistDir?: string;
  audioCacheDir?: string;
  sttPythonBin?: string;
}

export interface SyncServerHandle {
  server: Server;
  db: DatabaseSync;
  close: () => Promise<void>;
}

const MAX_BODY_BYTES = 5 * 1024 * 1024;

function applyCorsHeaders(res: ServerResponse): void {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

function isAuthorized(req: IncomingMessage, token: string): boolean {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return false;
  const provided = Buffer.from(header.slice(7).trim(), 'utf8');
  const expected = Buffer.from(token, 'utf8');
  if (provided.length !== expected.length) return false;
  return timingSafeEqual(provided, expected);
}

async function readJsonBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let totalBytes = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += buf.length;
    if (totalBytes > MAX_BODY_BYTES) {
      throw Object.assign(new Error('Request body too large'), { statusCode: 413 });
    }
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  try {
    return JSON.parse(raw);
  } catch {
    throw Object.assign(new Error('Invalid JSON body'), { statusCode: 400 });
  }
}

function handleHealth(res: ServerResponse, db: DatabaseSync, config: SyncServerConfig): void {
  const stats = readDatasetStats(config.datasetSqlitePath, config.datasetWebPath);
  sendJson(res, 200, {
    ok: true,
    eventsCount: countEvents(db),
    datasetItems: stats.datasetItems,
    datasetStrokes: stats.datasetStrokes,
  });
}

function handleDatasetWeb(res: ServerResponse, webPath: string): void {
  if (!existsSync(webPath)) {
    sendJson(res, 404, { error: 'Dataset bundle not built yet' });
    return;
  }
  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  res.end(readFileSync(webPath));
}

async function handleSyncPush(
  req: IncomingMessage,
  res: ServerResponse,
  db: DatabaseSync,
): Promise<void> {
  const body = await readJsonBody(req);
  let events;
  try {
    events = parsePushPayload(body);
  } catch (err) {
    sendJson(res, 400, { error: err instanceof Error ? err.message : 'Invalid payload' });
    return;
  }
  const result = insertReviewEvents(db, events);
  sendJson(res, 200, result);
}

function handleSyncPull(url: URL, res: ServerResponse, db: DatabaseSync): void {
  let sinceSeq: number;
  try {
    sinceSeq = parseSinceSeq(url.searchParams.get('since_seq'));
  } catch (err) {
    sendJson(res, 400, { error: err instanceof Error ? err.message : 'Invalid query' });
    return;
  }
  sendJson(res, 200, pullReviewEvents(db, sinceSeq));
}

function isApiPath(pathname: string): boolean {
  return pathname === '/health' || pathname === '/dataset/web' || pathname.startsWith('/sync/');
}

async function dispatchRoute(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  db: DatabaseSync,
  config: SyncServerConfig,
  stt: SttService,
): Promise<void> {
  if (req.method === 'GET' && url.pathname === '/health') {
    return handleHealth(res, db, config);
  }
  if (req.method === 'GET' && url.pathname === '/dataset/web') {
    return handleDatasetWeb(res, config.datasetWebPath);
  }
  if (req.method === 'POST' && url.pathname === '/sync/push') {
    return handleSyncPush(req, res, db);
  }
  if (req.method === 'GET' && url.pathname === '/sync/pull') {
    return handleSyncPull(url, res, db);
  }
  if (req.method === 'GET' && url.pathname === '/audio') {
    return handleTtsAudio(req, res, url, config.audioCacheDir);
  }
  if (req.method === 'GET' && url.pathname === '/stt/status') {
    return handleSttStatus(res, stt);
  }
  if (req.method === 'POST' && url.pathname === '/stt') {
    return handleSttTranscribe(req, res, url, stt);
  }
  if (req.method === 'GET' && tryServeStaticWeb(url.pathname, res, config.webDistDir)) {
    return;
  }
  sendJson(res, 404, { error: 'Not found' });
}

async function routeRequest(
  req: IncomingMessage,
  res: ServerResponse,
  db: DatabaseSync,
  config: SyncServerConfig,
  stt: SttService,
): Promise<void> {
  applyCorsHeaders(res);
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }
  const url = new URL(req.url ?? '/', 'http://localhost');
  const token = config.syncApiToken?.trim() ?? '';
  if (token.length > 0 && isApiPath(url.pathname) && !isAuthorized(req, token)) {
    sendJson(res, 401, { error: 'Unauthorized' });
    return;
  }
  await dispatchRoute(req, res, url, db, config, stt);
}

export function createSyncServer(config: SyncServerConfig): SyncServerHandle {
  const db = openSyncDb(config.syncDbPath);
  const stt = createSttService(config.sttPythonBin);
  const server = createServer((req, res) => {
    void routeRequest(req, res, db, config, stt).catch((err: unknown) => {
      const status = (err as { statusCode?: number }).statusCode ?? 500;
      const message = err instanceof Error ? err.message : 'Internal server error';
      if (!res.headersSent) sendJson(res, status, { error: message });
    });
  });
  const close = async (): Promise<void> => {
    stt.close();
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
    db.close();
  };
  return { server, db, close };
}
