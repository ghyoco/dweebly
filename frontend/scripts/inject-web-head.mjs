import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const INDEX_PATH = path.join(ROOT, 'dist', 'index.html');

const VIEWPORT_TAG =
  '<meta name="viewport" content="width=device-width, initial-scale=1, shrink-to-fit=no, viewport-fit=cover" />';

const HEAD_SNIPPET = `    <meta name="theme-color" media="(prefers-color-scheme: light)" content="#ECF3FA" />
    <meta name="theme-color" media="(prefers-color-scheme: dark)" content="#0D1528" />
    <meta name="apple-mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-title" content="Japun" />
    <meta name="apple-mobile-web-app-status-bar-style" content="default" />
    <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />
    <link rel="icon" type="image/png" href="/favicon.png" />
    <link rel="manifest" href="/manifest.json" />
    <style id="japun-shinkai">
      :root {
        --focus-ring: #1256A6;
        color-scheme: light;
      }
      html, body {
        overflow-x: clip;
        background-color: #ECF3FA;
        -webkit-font-smoothing: antialiased;
        -moz-osx-font-smoothing: grayscale;
        text-rendering: optimizeLegibility;
        -webkit-tap-highlight-color: transparent;
      }
      @media (prefers-color-scheme: dark) {
        :root {
          --focus-ring: #69C5ED;
          color-scheme: dark;
        }
        html, body {
          background-color: #0D1528;
        }
      }
      :focus-visible {
        outline: 2px solid var(--focus-ring, #1256A6);
        outline-offset: 2px;
        border-radius: 6px;
      }
      @media (hover: hover) {
        [data-shinkai-pressable="true"] {
          transition: opacity 140ms ease-out;
        }
        [data-shinkai-pressable="true"]:not([aria-disabled="true"]):hover {
          opacity: 0.9;
        }
      }
      html.shinkai-theme-switching,
      html.shinkai-theme-switching *,
      html.shinkai-theme-switching *::before,
      html.shinkai-theme-switching *::after {
        transition: none !important;
      }
      @media (prefers-reduced-motion: reduce) {
        *, *::before, *::after {
          scroll-behavior: auto !important;
        }
      }
    </style>
  </head>`;

const html = readFileSync(INDEX_PATH, 'utf8');
if (!html.includes('id="japun-shinkai"')) {
  const updated = html
    .replace(/<meta\s+name="viewport"[^>]*>/i, VIEWPORT_TAG)
    .replace(/<title>[^<]*<\/title>/i, '<title>Japun — Japanese Reading &amp; Writing</title>')
    .replace('</head>', HEAD_SNIPPET);
  writeFileSync(INDEX_PATH, updated, 'utf8');
  console.log('Injected PWA icons, manifest, viewport-fit, and Shinkai styles into dist/index.html');
}

rmSync(path.join(ROOT, 'dist', 'metadata.json'), { force: true });
