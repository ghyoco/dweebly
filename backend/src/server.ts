import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSyncServer } from './app.ts';

const SRC_DIR = path.dirname(fileURLToPath(import.meta.url));
const BACKEND_ROOT = path.resolve(SRC_DIR, '..');
const DATA_DIR = path.join(BACKEND_ROOT, 'data');

const port = Number(process.env.PORT ?? 8787);
const host = process.env.HOST ?? '0.0.0.0';
const webDistDir = process.env.WEB_DIST_DIR ?? path.resolve(BACKEND_ROOT, '../frontend/dist');
const audioCacheDir = process.env.AUDIO_CACHE_DIR ?? path.join(DATA_DIR, 'audio-cache');

const handle = createSyncServer({
  syncDbPath: process.env.SYNC_DB_PATH ?? path.join(DATA_DIR, 'sync.sqlite'),
  datasetWebPath: process.env.DATASET_WEB_PATH ?? path.join(DATA_DIR, 'japun-web.json'),
  datasetSqlitePath: process.env.DATASET_SQLITE_PATH ?? path.join(DATA_DIR, 'japun.sqlite'),
  syncApiToken: process.env.SYNC_API_TOKEN ?? '',
  webDistDir,
  audioCacheDir,
  sttPythonBin: process.env.STT_PYTHON_BIN,
});

handle.server.listen(port, host, () => {
  const authMode = process.env.SYNC_API_TOKEN?.trim() ? 'bearer-token' : 'open';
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
