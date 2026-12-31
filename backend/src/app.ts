import { createHash, timingSafeEqual } from 'node:crypto';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import {
  countEvents,
  insertReviewEvents,
  openSyncDb,
  pullReviewEvents,
  readDatasetStats,
} from './db.ts';
import { syncPreferences } from './preferences.ts';
import { HttpError } from './httpError.ts';
import {
  createFailureLimiter,
  extractClientIp,
  type FailureLimiter,
  type RateLimitConfig,
} from './rateLimit.ts';
import { tryServeStaticWeb } from './staticWeb.ts';
import { createSttService, handleSttStatus, type SttService } from './sttAudio.ts';
import { createTtsService, type TtsRateLimitConfig, type TtsService } from './ttsAudio.ts';
import { parsePullLimit, parsePushPayload, parseSinceSeq } from './validation.ts';

export interface SyncServerConfig {
  syncDbPath: string;
  datasetWebPath: string;
  datasetSqlitePath: string;
  syncApiToken?: string;
  webDistDir?: string;
  audioCacheDir?: string;
  audioCacheMaxBytes?: number;
  audioRateLimit?: TtsRateLimitConfig;
  audioGlobalMissRateLimit?: RateLimitConfig;
  audioMaxConcurrent?: number;
  audioMaxWaitQueue?: number;
  ttsPythonBin?: string;
  sttPythonBin?: string;
  sttRateLimit?: RateLimitConfig;
  sttGlobalRateLimit?: RateLimitConfig;
  sttMaxQueue?: number;
  authFailureLimit?: RateLimitConfig;
  allowedOrigins?: readonly string[];
  trustProxy?: boolean;
}

export interface SyncServerHandle {
  server: Server;
  db: DatabaseSync;
  close: () => Promise<void>;
}

const MAX_BODY_BYTES = 1 * 1024 * 1024;
const DEFAULT_AUTH_FAILURE_LIMIT: RateLimitConfig = { windowMs: 5 * 60_000, maxRequests: 15 };
const KNOWN_ROUTE_METHODS: Record<string, readonly string[]> = {
  '/health': ['GET', 'HEAD'],
  '/dataset/web': ['GET', 'HEAD'],
  '/sync/push': ['POST'],
  '/sync/preferences': ['POST'],
  '/sync/pull': ['GET'],
  '/audio': ['GET', 'HEAD'],
  '/stt/status': ['GET'],
  '/stt': ['POST'],
};

function applySecurityHeaders(req: IncomingMessage, res: ServerResponse): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'microphone=(self), camera=(), geolocation=(), payment=(), usb=()');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  if (req.headers['x-forwarded-proto'] === 'https') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
}

function applyCorsHeaders(
  req: IncomingMessage,
  res: ServerResponse,
  allowedOrigins: ReadonlySet<string>,
): void {
  const origin = req.headers.origin;
  if (typeof origin !== 'string' || !allowedOrigins.has(origin)) return;
  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, HEAD, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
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

function isAuthorized(req: IncomingMessage, token: string): boolean {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return false;
  const providedHash = createHash('sha256').update(header.slice(7).trim(), 'utf8').digest();
  const expectedHash = createHash('sha256').update(token, 'utf8').digest();
  return timingSafeEqual(providedHash, expectedHash);
}

async function readJsonBody(req: IncomingMessage): Promise<unknown> {
  const rawLength = req.headers['content-length'];
  const declared = typeof rawLength === 'string' ? Number(rawLength) : NaN;
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
    req.pause();
    throw new HttpError(413, 'Request body too large');
  }
  const chunks: Buffer[] = [];
  let totalBytes = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += buf.length;
    if (totalBytes > MAX_BODY_BYTES) {
      req.pause();
      throw new HttpError(413, 'Request body too large');
    }
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  try {
    return JSON.parse(raw);
  } catch {
    throw new HttpError(400, 'Invalid JSON body');
  }
}

function handleHealth(req: IncomingMessage, res: ServerResponse, db: DatabaseSync, config: SyncServerConfig): void {
  const stats = readDatasetStats(config.datasetSqlitePath, config.datasetWebPath);
  const body = JSON.stringify({
    ok: true,
    eventsCount: countEvents(db),
    listening: true,
    speaking: true,
    datasetItems: stats.datasetItems,
    datasetStrokes: stats.datasetStrokes,
  });
  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Length', String(Buffer.byteLength(body)));
  res.end(req.method === 'HEAD' ? undefined : body);
}

function handleDatasetWeb(req: IncomingMessage, res: ServerResponse, webPath: string): void {
  if (!existsSync(webPath)) {
    sendJson(res, 404, { error: 'Dataset bundle not built yet' });
    return;
  }
  const size = statSync(webPath).size;
  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Length', String(size));
  res.setHeader('Cache-Control', 'public, max-age=3600');
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  const stream = createReadStream(webPath);
  stream.on('error', (err) => {
    console.error('[server] Dataset stream error:', err);
    if (!res.headersSent) sendJson(res, 500, { error: 'Internal server error' });
    else res.destroy();
  });
  stream.pipe(res);
}

async function handleSyncPush(req: IncomingMessage, res: ServerResponse, db: DatabaseSync): Promise<void> {
  const body = await readJsonBody(req);
  let events;
  try {
    events = parsePushPayload(body);
  } catch (err) {
    sendJson(res, 400, { error: err instanceof Error ? err.message : 'Invalid payload' });
    return;
  }
  sendJson(res, 200, insertReviewEvents(db, events));
}

function handleSyncPull(url: URL, res: ServerResponse, db: DatabaseSync, authenticated: boolean): void {
  let sinceSeq: number;
  let limit: number;
  try {
    sinceSeq = parseSinceSeq(url.searchParams.get('since_seq'));
    limit = parsePullLimit(url.searchParams.get('limit'));
  } catch (err) {
    sendJson(res, 400, { error: err instanceof Error ? err.message : 'Invalid query' });
    return;
  }
  const page = pullReviewEvents(db, sinceSeq, limit, url.searchParams.get('listening') === '1',
    url.searchParams.get('speaking') === '1');
  sendJson(res, 200, authenticated && url.searchParams.has('listening') ? { ...page, preferences: true } : page);
}

function isApiPath(pathname: string): boolean {
  return (
    pathname === '/health' ||
    pathname === '/dataset/web' ||
    pathname.startsWith('/sync/') ||
    pathname === '/stt'
  );
}

function isReservedApiPrefix(pathname: string): boolean {
  return (
    pathname === '/health' ||
    pathname === '/dataset' ||
    pathname.startsWith('/dataset/') ||
    pathname === '/sync' ||
    pathname.startsWith('/sync/') ||
    pathname === '/audio' ||
    pathname === '/stt' ||
    pathname.startsWith('/stt/')
  );
}

function parseRequestUrl(rawUrl: string | undefined): URL | null {
  try {
    return new URL(rawUrl ?? '/', 'http://localhost');
  } catch {
    return null;
  }
}

function enforceAuth(
  req: IncomingMessage,
  res: ServerResponse,
  pathname: string,
  token: string,
  authLimiter: FailureLimiter,
  trustProxy: boolean,
): boolean {
  if (token.length === 0 || !isApiPath(pathname)) return true;
  const ip = extractClientIp(req, trustProxy);
  const lock = authLimiter.check(ip);
  if (!lock.allowed) {
    sendJson(res, 429, { error: 'Too many authentication attempts' }, { 'Retry-After': String(lock.retryAfterSec) });
    return false;
  }
  if (isAuthorized(req, token)) return true;
  const failed = authLimiter.recordFailure(ip);
  if (!failed.allowed) {
    sendJson(res, 429, { error: 'Too many authentication attempts' }, { 'Retry-After': String(failed.retryAfterSec) });
  } else {
    sendJson(res, 401, { error: 'Unauthorized' });
  }
  return false;
}

function resolveSttStatusAuth(
  req: IncomingMessage,
  res: ServerResponse,
  token: string,
  authLimiter: FailureLimiter,
  trustProxy: boolean,
): boolean | 'handled' {
  if (token.length === 0) return true;
  if (req.headers.authorization === undefined) return false;
  const ip = extractClientIp(req, trustProxy);
  const lock = authLimiter.check(ip);
  if (!lock.allowed) {
    sendJson(res, 429, { error: 'Too many authentication attempts' }, { 'Retry-After': String(lock.retryAfterSec) });
    return 'handled';
  }
  if (isAuthorized(req, token)) return true;
  const failed = authLimiter.recordFailure(ip);
  if (!failed.allowed) {
    sendJson(res, 429, { error: 'Too many authentication attempts' }, { 'Retry-After': String(failed.retryAfterSec) });
    return 'handled';
  }
  return false;
}

async function dispatchRoute(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  db: DatabaseSync,
  config: SyncServerConfig,
  stt: SttService,
  tts: TtsService,
  token: string,
  authLimiter: FailureLimiter,
  trustProxy: boolean,
): Promise<void> {
  const method = req.method ?? 'GET';
  const allowedMethods = KNOWN_ROUTE_METHODS[url.pathname];
  if (allowedMethods && !allowedMethods.includes(method)) {
    sendJson(res, 405, { error: 'Method not allowed' }, { Allow: allowedMethods.join(', ') });
    return;
  }
  if (url.pathname === '/health') return handleHealth(req, res, db, config);
  if (url.pathname === '/dataset/web') return handleDatasetWeb(req, res, config.datasetWebPath);
  if (url.pathname === '/sync/push') return handleSyncPush(req, res, db);
  if (url.pathname === '/sync/pull') return handleSyncPull(url, res, db, !!token);
  if (url.pathname === '/sync/preferences' && token) {
    const prefs = syncPreferences(db, await readJsonBody(req));
    return sendJson(res, 200, prefs, { 'Cache-Control': 'no-store' });
  }
  if (url.pathname === '/audio') return tts.handleRequest(req, res, url);
  if (url.pathname === '/stt/status') {
    const auth = resolveSttStatusAuth(req, res, token, authLimiter, trustProxy);
    if (auth === 'handled') return;
    return handleSttStatus(res, stt, auth);
  }
  if (url.pathname === '/stt') return stt.handleTranscribe(req, res, url);
  if (isReservedApiPrefix(url.pathname)) {
    sendJson(res, 404, { error: 'Not found' });
    return;
  }
  if ((method === 'GET' || method === 'HEAD') && tryServeStaticWeb(url.pathname, method, res, config.webDistDir)) {
    return;
  }
  sendJson(res, 404, { error: 'Not found' });
}

function handleRequestError(req: IncomingMessage, res: ServerResponse, err: unknown): void {
  const isPublic = err instanceof HttpError;
  const status = isPublic ? err.statusCode : 500;
  const message = isPublic ? err.publicMessage : 'Internal server error';
  if (!isPublic) console.error('[server] Unhandled request error:', err);
  if (res.headersSent) return;
  const headers: Record<string, string> = { ...(isPublic ? err.headers : undefined) };
  if (status === 413) {
    headers.Connection = 'close';
    res.once('finish', () => req.socket?.destroy());
  }
  sendJson(res, status, { error: message }, headers);
}

export function createSyncServer(config: SyncServerConfig): SyncServerHandle {
  const db = openSyncDb(config.syncDbPath);
  const trustProxy = config.trustProxy ?? true;
  const allowedOrigins = new Set((config.allowedOrigins ?? []).map((o) => o.trim()).filter(Boolean));
  const authLimiter = createFailureLimiter(config.authFailureLimit ?? DEFAULT_AUTH_FAILURE_LIMIT);
  const stt = createSttService({
    pythonBin: config.sttPythonBin,
    rateLimit: config.sttRateLimit,
    globalRateLimit: config.sttGlobalRateLimit,
    maxQueue: config.sttMaxQueue,
    trustProxy,
  });
  const tts = createTtsService({
    cacheDir: config.audioCacheDir,
    datasetWebPath: config.datasetWebPath,
    cacheMaxBytes: config.audioCacheMaxBytes,
    rateLimit: config.audioRateLimit,
    globalMissRateLimit: config.audioGlobalMissRateLimit,
    maxConcurrentSynthesis: config.audioMaxConcurrent,
    maxSynthesisQueue: config.audioMaxWaitQueue,
    pythonBin: config.ttsPythonBin,
    trustProxy,
  });

  const server = createServer((req, res) => {
    void (async () => {
      applySecurityHeaders(req, res);
      applyCorsHeaders(req, res, allowedOrigins);
      if (req.method === 'OPTIONS') {
        res.statusCode = 204;
        res.end();
        return;
      }
      const url = parseRequestUrl(req.url);
      if (!url) {
        sendJson(res, 400, { error: 'Invalid request URL' });
        return;
      }
      const token = config.syncApiToken?.trim() ?? '';
      if (!enforceAuth(req, res, url.pathname, token, authLimiter, trustProxy)) return;
      await dispatchRoute(req, res, url, db, config, stt, tts, token, authLimiter, trustProxy);
    })().catch((err: unknown) => handleRequestError(req, res, err));
  });

  server.headersTimeout = 10_000;
  server.requestTimeout = 30_000;
  server.keepAliveTimeout = 5_000;
  server.maxHeadersCount = 64;
  server.maxRequestsPerSocket = 100;
  server.maxConnections = 128;

  const close = async (): Promise<void> => {
    stt.close();
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
    db.close();
  };
  return { server, db, close };
}
