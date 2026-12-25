import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import type { CharacterStrokes } from '../src/types.ts';

export const KANJIVG_RELEASE = 'r20260714';
const KANJIVG_XML_URL =
  'https://github.com/KanjiVG/kanjivg/releases/download/r20260714/kanjivg-20260714.xml.gz';
const KANJIVG_VIEWBOX = 109;

export async function ensureKanjiVgXml(cacheDir: string): Promise<string> {
  const archivePath = path.join(cacheDir, 'kanjivg-20260714.xml.gz');
  if (!existsSync(archivePath)) {
    mkdirSync(cacheDir, { recursive: true });
    const response = await fetch(KANJIVG_XML_URL);
    if (!response.ok) {
      throw new Error(`Failed to fetch KanjiVG archive: HTTP ${response.status}`);
    }
    const bytes = new Uint8Array(await response.arrayBuffer());
    writeFileSync(archivePath, bytes);
  }
  return gunzipSync(readFileSync(archivePath)).toString('utf8');
}

function toUnicodeHex(char: string): string {
  const codePoint = char.codePointAt(0);
  if (codePoint === undefined) {
    throw new Error(`Invalid empty character`);
  }
  return codePoint.toString(16).padStart(5, '0');
}

function extractPathsFromBlock(block: string): string[] {
  const paths: string[] = [];
  // KanjiVG XML guarantees <path id="kvg:XXXXX-sN" d="..."/> elements appear in stroke order.
  const pathRegex = /<path\b[^>]*\bd="([^"]+)"[^>]*\/?>/g;
  for (const match of block.matchAll(pathRegex)) {
    const d = match[1]?.trim();
    if (d) paths.push(d);
  }
  return paths;
}

export function parseKanjiVgIndex(xml: string): Map<string, string[]> {
  const index = new Map<string, string[]>();
  const kanjiRegex = /<kanji id="kvg:kanji_([0-9a-f]+)">([\s\S]*?)<\/kanji>/g;
  for (const match of xml.matchAll(kanjiRegex)) {
    const hex = match[1];
    const body = match[2];
    if (!hex || !body) continue;
    const paths = extractPathsFromBlock(body);
    if (paths.length > 0) {
      index.set(hex.padStart(5, '0'), paths);
    }
  }
  return index;
}

export function buildCharacterStrokeMap(
  chars: Iterable<string>,
  index: Map<string, string[]>,
): Record<string, CharacterStrokes> {
  const result: Record<string, CharacterStrokes> = {};
  const missing: string[] = [];
  for (const char of chars) {
    if (result[char]) continue;
    const unicodeHex = toUnicodeHex(char);
    const paths = index.get(unicodeHex);
    if (!paths || paths.length === 0) {
      missing.push(`${char} (U+${unicodeHex})`);
      continue;
    }
    result[char] = {
      char,
      unicodeHex,
      strokeCount: paths.length,
      viewBox: KANJIVG_VIEWBOX,
      paths,
    };
  }
  if (missing.length > 0) {
    throw new Error(`Missing KanjiVG strokes for: ${missing.join(', ')}`);
  }
  return result;
}
