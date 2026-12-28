import { createReadStream, existsSync, lstatSync, realpathSync, statSync } from 'node:fs';
import type { ServerResponse } from 'node:http';
import path from 'node:path';

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

const WEB_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self'",
  "img-src 'self' data:",
  "media-src 'self'",
  "connect-src 'self' https:",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'none'",
  "form-action 'self'",
  "worker-src 'none'",
].join('; ');

function safeDecodePath(pathname: string): string | null {
  try {
    return decodeURIComponent(pathname);
  } catch {
    return null;
  }
}

function sendJsonStatus(res: ServerResponse, status: number, error: string): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify({ error }));
}

function sendFile(res: ServerResponse, filePath: string, urlPath: string, method: string): void {
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] ?? 'application/octet-stream';
  const isImmutable = urlPath.startsWith('/_expo/') || urlPath.startsWith('/assets/');
  const cacheControl =
    ext === '.html' ? 'no-cache' : isImmutable ? 'public, max-age=31536000, immutable' : 'public, max-age=3600';
  const size = statSync(filePath).size;

  res.statusCode = 200;
  res.setHeader('Content-Type', contentType);
  res.setHeader('Content-Length', String(size));
  res.setHeader('Cache-Control', cacheControl);
  if (ext === '.html') res.setHeader('Content-Security-Policy', WEB_CSP);
  if (method === 'HEAD') {
    res.end();
    return;
  }
  const stream = createReadStream(filePath);
  stream.on('error', (err) => {
    console.error('[staticWeb] Read stream failed:', err);
    if (!res.headersSent) sendJsonStatus(res, 500, 'Internal server error');
    else res.destroy();
  });
  stream.pipe(res);
}

function isContainedRegularFile(targetPath: string, realRoot: string): boolean {
  if (!existsSync(targetPath)) return false;
  const linkInfo = lstatSync(targetPath);
  if (linkInfo.isSymbolicLink() || !linkInfo.isFile()) return false;
  const realTarget = realpathSync(targetPath);
  return realTarget.startsWith(`${realRoot}${path.sep}`);
}

function isBlockedStaticPath(relative: string): boolean {
  if (relative === 'metadata.json' || relative.endsWith('.map')) return true;
  return relative.split('/').some((seg) => seg.startsWith('.'));
}

export function tryServeStaticWeb(
  pathname: string,
  method: string,
  res: ServerResponse,
  webDistDir?: string,
): boolean {
  if (!webDistDir || !existsSync(webDistDir)) return false;
  const realRoot = realpathSync(path.resolve(webDistDir));
  const indexPath = path.join(realRoot, 'index.html');
  if (!isContainedRegularFile(indexPath, realRoot)) return false;

  const decoded = safeDecodePath(pathname);
  if (decoded === null || decoded.includes('\0')) {
    sendJsonStatus(res, 400, 'Invalid path');
    return true;
  }

  const relative = decoded.replace(/^\/+/, '');
  if (relative.length > 0 && isBlockedStaticPath(relative)) return false;

  const resolved = path.resolve(realRoot, relative);
  if (resolved !== realRoot && !resolved.startsWith(`${realRoot}${path.sep}`)) {
    sendJsonStatus(res, 403, 'Forbidden');
    return true;
  }

  if (relative.length > 0 && isContainedRegularFile(resolved, realRoot)) {
    sendFile(res, resolved, decoded, method);
    return true;
  }

  if (path.extname(decoded) === '') {
    sendFile(res, indexPath, '/index.html', method);
    return true;
  }

  return false;
}
