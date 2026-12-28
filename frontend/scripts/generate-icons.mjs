import { execFileSync } from 'node:child_process';
import { copyFileSync } from 'node:fs';

// The Android master has extra space for launcher masks. Keep both masters intact.
const root = new URL('../', import.meta.url);
const sizes = [
  [64, 'favicon.png'],
  [180, 'apple-touch-icon.png'],
  [192, 'icon-192.png'],
  [512, 'icon-512.png'],
];

for (const [size, name] of sizes) {
  execFileSync(
    'ffmpeg',
    [
      '-loglevel', 'error', '-y', '-i', 'assets/icon.png',
      '-vf', `scale=${size}:${size}:flags=lanczos`,
      '-pix_fmt', 'rgb24', '-compression_level', '9',
      '-frames:v', '1', `public/${name}`,
    ],
    { cwd: root, stdio: 'inherit' },
  );
}

copyFileSync(new URL('public/favicon.png', root), new URL('assets/favicon.png', root));
