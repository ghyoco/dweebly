import { existsSync, readFileSync, statSync } from 'node:fs';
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
  '.map': 'application/json; charset=utf-8',
};

function safeDecodePath(pathname: string): string | null {
  try {
    return decodeURIComponent(pathname);
  } catch {
    return null;
  }
}

function sendFile(res: ServerResponse, filePath: string, urlPath: string): void {
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] ?? 'application/octet-stream';
  const isImmutable = urlPath.startsWith('/_expo/') || urlPath.startsWith('/assets/');
  const cacheControl =
    ext === '.html' ? 'no-cache' : isImmutable ? 'public, max-age=31536000, immutable' : 'public, max-age=3600';
  res.statusCode = 200;
  res.setHeader('Content-Type', contentType);
  res.setHeader('Cache-Control', cacheControl);
  res.end(readFileSync(filePath));
}

function isRegularFile(targetPath: string): boolean {
  return existsSync(targetPath) && statSync(targetPath).isFile();
}

export function tryServeStaticWeb(
  pathname: string,
  res: ServerResponse,
  webDistDir?: string,
): boolean {
  if (!webDistDir) return false;
  const rootDir = path.resolve(webDistDir);
  const indexPath = path.join(rootDir, 'index.html');
  if (!isRegularFile(indexPath)) return false;

  const decoded = safeDecodePath(pathname);
  if (decoded === null) return false;

  const relative = decoded.replace(/^\/+/, '');
  const resolved = path.resolve(rootDir, relative);
  if (resolved !== rootDir && !resolved.startsWith(`${rootDir}${path.sep}`)) {
    res.statusCode = 403;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ error: 'Forbidden' }));
    return true;
  }

  if (relative.length > 0 && isRegularFile(resolved)) {
    sendFile(res, resolved, decoded);
    return true;
  }

  if (path.extname(decoded) === '') {
    sendFile(res, indexPath, '/index.html');
    return true;
  }

  return false;
}
