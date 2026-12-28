import React from 'react';
import { ScrollViewStyleReset } from 'expo-router/html';

const GLOBAL_WEB_CSS = `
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
`;

export default function RootHtml({
  children,
}: {
  children: React.ReactNode;
}): React.JSX.Element {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta
          name="viewport"
          content="width=device-width, initial-scale=1, shrink-to-fit=no, viewport-fit=cover"
        />
        <meta name="theme-color" media="(prefers-color-scheme: light)" content="#ECF3FA" />
        <meta name="theme-color" media="(prefers-color-scheme: dark)" content="#0D1528" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-title" content="Japun" />
        <meta name="apple-mobile-web-app-status-bar-style" content="default" />
        <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />
        <link rel="icon" type="image/png" href="/favicon.png" />
        <link rel="manifest" href="/manifest.json" />
        <title>Japun — Japanese Reading &amp; Writing</title>
        <ScrollViewStyleReset />
        <style id="japun-shinkai" dangerouslySetInnerHTML={{ __html: GLOBAL_WEB_CSS }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
