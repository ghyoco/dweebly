import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = dirname(fileURLToPath(import.meta.url));
const frontendRoot = resolve(scriptDir, '..');
const backendDataDir = resolve(frontendRoot, '..', 'backend', 'data');
const targetDataDir = resolve(frontendRoot, 'assets', 'data');

mkdirSync(targetDataDir, { recursive: true });

const files = ['japun-web.json', 'japun.sqlite'];
let copied = 0;

for (const file of files) {
  const src = resolve(backendDataDir, file);
  const dst = resolve(targetDataDir, file);
  if (!existsSync(src)) {
    throw new Error(`Missing dataset artifact: ${src}. Run backend build:data first.`);
  }
  copyFileSync(src, dst);
  copied += 1;
  console.log(`Synced ${file} -> assets/data/${file}`);
}

console.log(`Dataset sync complete (${copied} files).`);
