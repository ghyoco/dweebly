import { copyFileSync, existsSync, mkdirSync } from 'node:fs';

const source = new URL('../../backend/data/japun-web.json', import.meta.url);
const targetDir = new URL('../assets/data/', import.meta.url);
if (!existsSync(source)) {
  throw new Error('Missing backend/data/japun-web.json. Run backend build:data first.');
}

mkdirSync(targetDir, { recursive: true });
copyFileSync(source, new URL('japun-web.json', targetDir));
console.log('Synced assets/data/japun-web.json');
