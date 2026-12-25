import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSyncServer } from './app.ts';

const SRC_DIR = path.dirname(fileURLToPath(import.meta.url));
const BACKEND_ROOT = path.resolve(SRC_DIR, '..');
const DATA_DIR = path.join(BACKEND_ROOT, 'data');

const port = Number(process.env.PORT ?? 8787);
const host = process.env.HOST ?? '0.0.0.0';

const handle = createSyncServer({
  syncDbPath: process.env.SYNC_DB_PATH ?? path.join(DATA_DIR, 'sync.sqlite'),
  datasetWebPath: process.env.DATASET_WEB_PATH ?? path.join(DATA_DIR, 'japun-web.json'),
  datasetSqlitePath: process.env.DATASET_SQLITE_PATH ?? path.join(DATA_DIR, 'japun.sqlite'),
  syncApiToken: process.env.SYNC_API_TOKEN ?? '',
});

handle.server.listen(port, host, () => {
  const authMode = process.env.SYNC_API_TOKEN?.trim() ? 'bearer-token' : 'open';
  console.log(`Japun sync server listening on http://${host}:${port} (auth: ${authMode})`);
});

function shutdown(signal: string): void {
  console.log(`Received ${signal}, shutting down sync server...`);
  void handle.close().then(() => process.exit(0));
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
