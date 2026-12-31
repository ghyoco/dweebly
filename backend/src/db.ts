import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { Rating, ReviewEvent, ReviewMode, StoredReviewEvent } from './types.ts';

export interface PushResult {
  accepted: number;
  duplicates: number;
  latestSeq: number;
}

export interface PullResult {
  events: StoredReviewEvent[];
  latestSeq: number;
  hasMore: boolean;
}

export interface DatasetStats {
  datasetItems: number;
  datasetStrokes: number;
}

interface RawEventRow {
  seq: number;
  event_id: string;
  item_id: string;
  mode: string;
  rating: number;
  duration_ms: number;
  reviewed_at: string;
  device_id: string;
  skipped_known: number;
}

const datasetStatsCache = new Map<string, { mtimeMs: number; stats: DatasetStats }>();

export function openSyncDb(dbPath: string): DatabaseSync {
  mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 5000;');
  db.exec(`
    CREATE TABLE IF NOT EXISTS study_preferences (id INTEGER PRIMARY KEY CHECK (id = 1), data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS review_events (
      seq INTEGER PRIMARY KEY AUTOINCREMENT,
      event_id TEXT UNIQUE NOT NULL,
      item_id TEXT NOT NULL,
      mode TEXT NOT NULL,
      rating INTEGER NOT NULL,
      duration_ms INTEGER NOT NULL,
      reviewed_at TEXT NOT NULL,
      device_id TEXT NOT NULL,
      skipped_known INTEGER DEFAULT 0
    );
  `);
  return db;
}

export function getLatestSeq(db: DatabaseSync): number {
  const row = db
    .prepare('SELECT COALESCE(MAX(seq), 0) AS latest FROM review_events')
    .get() as { latest: number } | undefined;
  return Number(row?.latest ?? 0);
}

export function countEvents(db: DatabaseSync): number {
  const row = db
    .prepare('SELECT COUNT(*) AS total FROM review_events')
    .get() as { total: number } | undefined;
  return Number(row?.total ?? 0);
}

export function insertReviewEvents(
  db: DatabaseSync,
  events: readonly ReviewEvent[],
): PushResult {
  // Check existence first so SQLite AUTOINCREMENT does not advance seq on duplicate event_id.
  const existsStmt = db.prepare('SELECT 1 FROM review_events WHERE event_id = ?');
  const insertStmt = db.prepare(`
    INSERT OR IGNORE INTO review_events (
      event_id, item_id, mode, rating, duration_ms, reviewed_at, device_id, skipped_known
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  let accepted = 0;
  let duplicates = 0;
  db.exec('BEGIN');
  try {
    for (const ev of events) {
      if (existsStmt.get(ev.eventId)) {
        duplicates += 1;
        continue;
      }
      const result = insertStmt.run(
        ev.eventId, ev.itemId, ev.mode, ev.rating,
        ev.durationMs, ev.reviewedAt, ev.deviceId, ev.skippedKnown ? 1 : 0,
      );
      if (Number(result.changes) > 0) accepted += 1;
      else duplicates += 1;
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  return { accepted, duplicates, latestSeq: getLatestSeq(db) };
}

function mapEventRow(row: RawEventRow): StoredReviewEvent {
  return {
    seq: Number(row.seq),
    eventId: row.event_id,
    itemId: row.item_id,
    mode: row.mode as ReviewMode,
    rating: row.rating as Rating,
    durationMs: Number(row.duration_ms),
    reviewedAt: row.reviewed_at,
    deviceId: row.device_id,
    skippedKnown: Number(row.skipped_known) === 1,
  };
}

export function pullReviewEvents(db: DatabaseSync, sinceSeq: number, limit = 1000, listening = true, speaking = true): PullResult {
  const rows = db
    .prepare(`
      SELECT seq, event_id, item_id, mode, rating, duration_ms, reviewed_at, device_id, skipped_known
      FROM review_events
      WHERE seq > ? AND (? = 1 OR mode <> 'listening') AND (? = 1 OR mode <> 'speaking')
      ORDER BY seq ASC
      LIMIT ?
    `)
    .all(sinceSeq, Number(listening), Number(speaking), limit + 1) as unknown as RawEventRow[];
  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;
  return {
    events: page.map(mapEventRow),
    latestSeq: getLatestSeq(db),
    hasMore,
  };
}

function loadSqliteStats(sqlitePath: string): DatasetStats {
  const db = new DatabaseSync(sqlitePath, { readOnly: true });
  try {
    const items = db.prepare('SELECT COUNT(*) AS n FROM items').get() as { n: number };
    const strokes = db.prepare('SELECT COUNT(*) AS n FROM strokes').get() as { n: number };
    return { datasetItems: Number(items.n), datasetStrokes: Number(strokes.n) };
  } finally {
    db.close();
  }
}

function loadJsonStats(webJsonPath: string): DatasetStats {
  const parsed = JSON.parse(readFileSync(webJsonPath, 'utf8')) as {
    items?: unknown[];
    strokes?: Record<string, unknown>;
  };
  return {
    datasetItems: parsed.items?.length ?? 0,
    datasetStrokes: parsed.strokes ? Object.keys(parsed.strokes).length : 0,
  };
}

export function readDatasetStats(sqlitePath: string, webJsonPath: string): DatasetStats {
  const sourcePath = existsSync(sqlitePath) ? sqlitePath : existsSync(webJsonPath) ? webJsonPath : null;
  if (!sourcePath) return { datasetItems: 0, datasetStrokes: 0 };
  const mtimeMs = statSync(sourcePath).mtimeMs;
  const cached = datasetStatsCache.get(sourcePath);
  if (cached && cached.mtimeMs === mtimeMs) return cached.stats;

  const stats = sourcePath === sqlitePath ? loadSqliteStats(sqlitePath) : loadJsonStats(webJsonPath);
  datasetStatsCache.set(sourcePath, { mtimeMs, stats });
  return stats;
}
