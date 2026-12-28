import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSyncServer } from './app.ts';

const SRC_DIR = path.dirname(fileURLToPath(import.meta.url));
const BACKEND_ROOT = path.resolve(SRC_DIR, '..');
const DATA_DIR = path.join(BACKEND_ROOT, 'data');

const port = Number(process.env.PORT ?? 8787);
const host = process.env.HOST ?? '127.0.0.1';
const syncApiToken = process.env.SYNC_API_TOKEN?.trim() ?? '';
if (!syncApiToken && process.env.ALLOW_INSECURE_NO_AUTH !== '1') {
  console.error(
    'Refusing to start: SYNC_API_TOKEN is empty. Set SYNC_API_TOKEN or ALLOW_INSECURE_NO_AUTH=1 for local dev.',
  );
  process.exit(1);
}

const webDistDir = process.env.WEB_DIST_DIR ?? path.resolve(BACKEND_ROOT, '../frontend/dist');
const audioCacheDir = process.env.AUDIO_CACHE_DIR ?? path.join(DATA_DIR, 'audio-cache');
const rawCacheMax = Number(process.env.AUDIO_CACHE_MAX_BYTES);
const audioCacheMaxBytes =
  Number.isInteger(rawCacheMax) && rawCacheMax > 0 ? rawCacheMax : undefined;
const allowedOrigins = (process.env.ALLOWED_ORIGINS ?? '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);
const trustProxy = process.env.TRUST_PROXY !== '0';

const handle = createSyncServer({
  syncDbPath: process.env.SYNC_DB_PATH ?? path.join(DATA_DIR, 'sync.sqlite'),
  datasetWebPath: process.env.DATASET_WEB_PATH ?? path.join(DATA_DIR, 'japun-web.json'),
  datasetSqlitePath: process.env.DATASET_SQLITE_PATH ?? path.join(DATA_DIR, 'japun.sqlite'),
  syncApiToken,
  webDistDir,
  audioCacheDir,
  audioCacheMaxBytes,
  ttsPythonBin: process.env.TTS_PYTHON_BIN,
  sttPythonBin: process.env.STT_PYTHON_BIN,
  allowedOrigins,
  trustProxy,
});

handle.server.listen(port, host, () => {
  const authMode = syncApiToken ? 'bearer-token' : 'open';
  const webMode = existsSync(path.join(webDistDir, 'index.html')) ? 'enabled' : 'disabled';
  console.log(
    `Japun sync server listening on http://${host}:${port} (auth: ${authMode}, web: ${webMode})`,
  );
});

function shutdown(signal: string): void {
  console.log(`Received ${signal}, shutting down sync server...`);
  void handle.close().then(() => process.exit(0));
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
