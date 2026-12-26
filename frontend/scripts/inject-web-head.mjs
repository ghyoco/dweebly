import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const INDEX_PATH = path.join(ROOT, 'dist', 'index.html');

const HEAD_SNIPPET = `    <meta name="theme-color" content="#F3EDE0" />
    <meta name="apple-mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-title" content="Japun" />
    <meta name="apple-mobile-web-app-status-bar-style" content="default" />
    <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />
    <link rel="icon" type="image/png" href="/favicon.png" />
    <link rel="manifest" href="/manifest.json" />
    <style id="japun-washi">
      html, body {
        overflow-x: clip;
        background-color: #F3EDE0;
        -webkit-font-smoothing: antialiased;
        -moz-osx-font-smoothing: grayscale;
        text-rendering: optimizeLegibility;
      }
      body {
        background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='180'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='180' height='180' filter='url(%23n)' opacity='0.032'/%3E%3C/svg%3E");
      }
    </style>
  </head>`;

const html = readFileSync(INDEX_PATH, 'utf8');
if (!html.includes('rel="apple-touch-icon"')) {
  const updated = html
    .replace('<title>Japun — Japanese Writing & Reading</title>', '<title>Japun · 日本語</title>')
    .replace('</head>', HEAD_SNIPPET);
  writeFileSync(INDEX_PATH, updated, 'utf8');
  console.log('Injected PWA icon, manifest, and washi styles into dist/index.html');
}
