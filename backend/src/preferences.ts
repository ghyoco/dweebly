import type { DatabaseSync } from 'node:sqlite';
import { HttpError } from './httpError.ts';

function ensure(condition: unknown): asserts condition {
  if (!condition) throw new HttpError(400, 'Invalid study preferences');
}

function record(value: unknown): asserts value is Record<string, unknown> {
  ensure(value && typeof value === 'object' && !Array.isArray(value));
}

function number(value: unknown, min = 0, max = 100) {
  ensure(typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max);
  return value;
}

function plan(value: unknown) {
  if (value === null) return null;
  record(value);
  const { script, focus, recognition, speaking = 0, listening, writing, mistakes, vocabulary } = value;
  ensure(typeof script === 'string' && ['hiragana', 'katakana', 'mixed'].includes(script));
  ensure(typeof focus === 'string' && ['reading', 'balanced', 'writing', 'custom'].includes(focus));
  return {
    script, focus, recognition: number(recognition), speaking: number(speaking), listening: number(listening),
    writing: number(writing), mistakes: number(mistakes), vocabulary: number(vocabulary),
  };
}

function parseMixup(value: unknown) {
  record(value);
  const { id, mode, pair } = value;
  ensure(typeof id === 'string' && /^[0-9]{13}-[A-Za-z0-9-]{1,60}$/.test(id));
  ensure(mode === 'listening' || mode === 'recognition');
  ensure(typeof pair === 'string' && /^(?:[ぁ-ん]{2}|[ァ-ン]{2})$/.test(pair) && pair[0] !== pair[1]);
  return { id, mode, pair };
}

function parsePreferences(value: unknown) {
  record(value);
  const { goalsChangedAt, dailyPlan, dailyNewLimit, dailyReviewLimit, bookmarkChanges, kanaMixups } = value;
  record(bookmarkChanges);
  ensure(Array.isArray(kanaMixups) && kanaMixups.length <= 64);
  ensure(Object.keys(bookmarkChanges).length <= 2000);
  const bookmarks: Record<string, number> = {};
  for (const [id, stamp] of Object.entries(bookmarkChanges)) {
    ensure(/^[a-zA-Z0-9_-]{1,128}$/.test(id) && !Object.hasOwn(Object.prototype, id));
    ensure(stamp !== 0);
    bookmarks[id] = number(stamp, -4102444800000, 4102444800000);
  }
  return {
    dailyPlan: plan(dailyPlan),
    dailyNewLimit: number(dailyNewLimit, 1, 40), dailyReviewLimit: number(dailyReviewLimit, 5, 150),
    goalsChangedAt: number(goalsChangedAt, 0, 4102444800000),
    bookmarkChanges: bookmarks, kanaMixups: kanaMixups.map(parseMixup),
  };
}

type Preferences = ReturnType<typeof parsePreferences>;

function mergeStored(current: Preferences, incoming: Preferences) {
  const goals = incoming.goalsChangedAt > current.goalsChangedAt ? incoming : current;
  // Signed timestamps keep offline removals from being undone by a stale device.
  const bookmarkChanges = { ...current.bookmarkChanges };
  for (const [id, stamp] of Object.entries(incoming.bookmarkChanges)) {
    if (Math.abs(stamp) > Math.abs(bookmarkChanges[id] ?? 0)) bookmarkChanges[id] = stamp;
  }
  ensure(Object.keys(bookmarkChanges).length <= 2000);
  const mixups = new Map([...incoming.kanaMixups, ...current.kanaMixups].map(entry => [entry.id, entry]));
  const kanaMixups = [...mixups.values()].sort((a, b) => a.id.localeCompare(b.id)).slice(-64);
  return { ...goals, bookmarkChanges, kanaMixups };
}

export function syncPreferences(db: DatabaseSync, body: unknown): Preferences {
  const incoming = parsePreferences(body);
  db.exec('BEGIN IMMEDIATE');
  try {
    const row = db.prepare('SELECT data FROM study_preferences WHERE id = 1').get();
    const next = row ? mergeStored(parsePreferences(JSON.parse(String(row.data))), incoming) : incoming;
    db.prepare('INSERT OR REPLACE INTO study_preferences (id, data) VALUES (1, ?)').run(JSON.stringify(next));
    db.exec('COMMIT');
    return next;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
