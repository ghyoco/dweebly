import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import type { CharacterStrokes, LearningItem, WebDatasetBundle } from '../src/types.ts';
import { buildJlptItems } from './jlpt-data.ts';
import { buildKanaItems } from './kana-data.ts';
import {
  buildCharacterStrokeMap,
  ensureKanjiVgXml,
  KANJIVG_RELEASE,
  parseKanjiVgIndex,
} from './kanjivg.ts';

const DATASET_VERSION = `1.1.0-${KANJIVG_RELEASE}`;
const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const BACKEND_ROOT = path.resolve(SCRIPT_DIR, '..');
const DATA_DIR = path.join(BACKEND_ROOT, 'data');
const CACHE_DIR = path.join(BACKEND_ROOT, '.cache');

function collectRequiredChars(items: readonly LearningItem[]): Set<string> {
  const chars = new Set<string>();
  for (const item of items) {
    for (const ch of item.targetChars) chars.add(ch);
    for (const ch of item.allChars) chars.add(ch);
    for (const ch of item.reading) chars.add(ch);
  }
  return chars;
}

function createDatasetSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
    CREATE TABLE items (
      id TEXT PRIMARY KEY,
      script TEXT NOT NULL,
      phase TEXT NOT NULL,
      order_index INTEGER NOT NULL,
      surface TEXT NOT NULL,
      reading TEXT NOT NULL,
      romaji TEXT NOT NULL,
      meaning TEXT NOT NULL,
      jlpt INTEGER,
      example_jp TEXT,
      example_reading TEXT,
      example_en TEXT,
      story TEXT,
      target_chars_json TEXT NOT NULL,
      all_chars_json TEXT NOT NULL
    );
    CREATE INDEX idx_items_phase_order ON items (phase, order_index);
    CREATE TABLE strokes (
      char TEXT PRIMARY KEY,
      unicode_hex TEXT NOT NULL,
      stroke_count INTEGER NOT NULL,
      view_box INTEGER NOT NULL,
      paths_json TEXT NOT NULL
    );
  `);
}

function insertMetaRows(db: DatabaseSync, bundle: WebDatasetBundle): void {
  const stmt = db.prepare('INSERT INTO meta (key, value) VALUES (?, ?)');
  stmt.run('version', bundle.version);
  stmt.run('generatedAt', bundle.generatedAt);
  stmt.run('kanjivgRelease', KANJIVG_RELEASE);
  stmt.run('itemsCount', String(bundle.items.length));
  stmt.run('strokesCount', String(Object.keys(bundle.strokes).length));
}

function insertItemRows(db: DatabaseSync, items: readonly LearningItem[]): void {
  const stmt = db.prepare(`
    INSERT INTO items (
      id, script, phase, order_index, surface, reading, romaji, meaning,
      jlpt, example_jp, example_reading, example_en, story, target_chars_json, all_chars_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const item of items) {
    stmt.run(
      item.id, item.script, item.phase, item.orderIndex, item.surface, item.reading,
      item.romaji, item.meaning, item.jlpt ?? null, item.exampleJp ?? null,
      item.exampleReading ?? null, item.exampleEn ?? null, item.story ?? null,
      JSON.stringify(item.targetChars), JSON.stringify(item.allChars),
    );
  }
}

function insertStrokeRows(db: DatabaseSync, strokes: Record<string, CharacterStrokes>): void {
  const stmt = db.prepare(`
    INSERT INTO strokes (char, unicode_hex, stroke_count, view_box, paths_json)
    VALUES (?, ?, ?, ?, ?)
  `);
  for (const stroke of Object.values(strokes)) {
    stmt.run(
      stroke.char, stroke.unicodeHex, stroke.strokeCount,
      stroke.viewBox, JSON.stringify(stroke.paths),
    );
  }
}

function insertDatasetRows(db: DatabaseSync, bundle: WebDatasetBundle): void {
  db.exec('BEGIN');
  try {
    insertMetaRows(db, bundle);
    insertItemRows(db, bundle.items);
    insertStrokeRows(db, bundle.strokes);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

function writeSqliteDataset(sqlitePath: string, bundle: WebDatasetBundle): void {
  if (existsSync(sqlitePath)) rmSync(sqlitePath);
  const db = new DatabaseSync(sqlitePath);
  try {
    createDatasetSchema(db);
    insertDatasetRows(db, bundle);
  } finally {
    db.close();
  }
}

function summarizeByPhase(items: readonly LearningItem[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const item of items) {
    counts[item.phase] = (counts[item.phase] ?? 0) + 1;
  }
  return counts;
}

export async function buildDataset(): Promise<WebDatasetBundle> {
  mkdirSync(DATA_DIR, { recursive: true });
  const items = [...buildKanaItems(), ...buildJlptItems()];
  const xml = await ensureKanjiVgXml(CACHE_DIR);
  const kanjiVgIndex = parseKanjiVgIndex(xml);
  const strokes = buildCharacterStrokeMap(collectRequiredChars(items), kanjiVgIndex);

  const bundle: WebDatasetBundle = {
    version: DATASET_VERSION,
    generatedAt: new Date().toISOString(),
    items,
    strokes,
  };

  writeSqliteDataset(path.join(DATA_DIR, 'japun.sqlite'), bundle);
  writeFileSync(path.join(DATA_DIR, 'japun-web.json'), JSON.stringify(bundle));
  return bundle;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const bundle = await buildDataset();
  console.log('Built japun dataset:', {
    version: bundle.version,
    totalItems: bundle.items.length,
    totalStrokes: Object.keys(bundle.strokes).length,
    phases: summarizeByPhase(bundle.items),
  });
}
