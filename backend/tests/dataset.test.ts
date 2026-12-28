import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import type { PhaseId, WebDatasetBundle } from '../src/types.ts';

const TEST_DIR = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(TEST_DIR, '../data');
const WEB_JSON_PATH = path.join(DATA_DIR, 'japun-web.json');
const SQLITE_PATH = path.join(DATA_DIR, 'japun.sqlite');

const EXPECTED_PHASE_MINS: Record<PhaseId, number> = {
  hiragana: 71,
  katakana: 71,
  n5: 148,
  n4: 104,
  n3: 74,
  n2: 54,
  n1: 54,
};

function loadWebBundle(): WebDatasetBundle {
  assert.equal(existsSync(WEB_JSON_PATH), true, 'japun-web.json must exist');
  return JSON.parse(readFileSync(WEB_JSON_PATH, 'utf8')) as WebDatasetBundle;
}

describe('Offline dataset integrity', () => {
  it('meets curriculum phase counts and unique IDs', () => {
    const bundle = loadWebBundle();
    const ids = new Set<string>();
    const counts: Record<string, number> = {};
    for (const item of bundle.items) {
      assert.equal(ids.has(item.id), false, `duplicate item id ${item.id}`);
      ids.add(item.id);
      assert.ok(item.surface.length > 0);
      assert.ok(item.reading.length > 0);
      assert.ok(item.romaji.length > 0);
      assert.ok(item.meaning.length > 0);
      assert.ok(item.allChars.length > 0, `${item.id} has empty allChars`);
      assert.ok(item.targetChars.length > 0, `${item.id} has empty targetChars`);
      if (item.exampleReading) {
        assert.equal(/[\u4e00-\u9fff]/.test(item.exampleReading), false, `kanji in exampleReading for ${item.id}`);
      }
      counts[item.phase] = (counts[item.phase] ?? 0) + 1;
    }
    for (const [phase, minCount] of Object.entries(EXPECTED_PHASE_MINS)) {
      assert.ok((counts[phase] ?? 0) >= minCount, `phase ${phase} count ${counts[phase]} < ${minCount}`);
    }
  });

  it('keeps the original 476 ID-to-surface mappings used by existing reviews', () => {
    const { items } = loadWebBundle();
    const original = items.filter((item) => !item.story).map((item) => [item.id, item.surface]);
    const digest = createHash('sha256').update(JSON.stringify(original)).digest('hex');
    assert.equal(digest, '20700f68d2ab780376708e30aac8fa8906b72689bba3d8eb240ec72c46d9e5d6');
  });

  it('includes unique story words, each used exactly once in its example', () => {
    const { items } = loadWebBundle();
    const surfaces = new Set<string>();
    for (const item of items) {
      assert.ok(!surfaces.has(item.surface), item.surface);
      surfaces.add(item.surface);
      if (!item.story) continue;
      assert.equal(item.exampleJp?.split(item.surface).length, 2, item.id);
      assert.ok(item.exampleReading?.includes(item.reading), item.id);
      assert.ok(item.exampleEn?.trim(), item.id);
    }
  });

  it('has real KanjiVG strokes for 100% of targetChars, allChars, and reading chars', () => {
    const bundle = loadWebBundle();
    for (const item of bundle.items) {
      for (const ch of [...item.targetChars, ...item.allChars, ...item.reading]) {
        const entry = bundle.strokes[ch];
        assert.ok(entry, `missing stroke data for ${ch} in ${item.id}`);
        assert.equal(entry.char, ch);
        assert.equal(entry.viewBox, 109);
        assert.equal(entry.strokeCount, entry.paths.length);
        assert.ok(entry.paths.length > 0);
        for (const d of entry.paths) {
          assert.match(d, /^[Mm]\s*-?\d/, `invalid SVG path for ${ch}: ${d}`);
        }
      }
    }
    assert.equal(bundle.strokes['あ']?.strokeCount, 3);
    assert.equal(bundle.strokes['ゃ']?.strokeCount, 3);
    assert.equal(bundle.strokes['ゅ']?.strokeCount, 2);
    assert.equal(bundle.strokes['ょ']?.strokeCount, 2);
    assert.equal(bundle.strokes['日']?.strokeCount, 4);
    assert.equal(bundle.strokes['本']?.strokeCount, 5);
    assert.equal(bundle.strokes['食']?.strokeCount, 9);
  });

  it('matches SQLite tables (items, strokes, meta) with web JSON bundle', () => {
    assert.equal(existsSync(SQLITE_PATH), true, 'japun.sqlite must exist');
    const bundle = loadWebBundle();
    const db = new DatabaseSync(SQLITE_PATH, { readOnly: true });
    try {
      const itemCount = db.prepare('SELECT COUNT(*) AS n FROM items').get() as { n: number };
      const strokeCount = db.prepare('SELECT COUNT(*) AS n FROM strokes').get() as { n: number };
      const metaVersion = db.prepare('SELECT value FROM meta WHERE key = ?').get('version') as {
        value: string;
      };
      assert.equal(Number(itemCount.n), bundle.items.length);
      assert.equal(Number(strokeCount.n), Object.keys(bundle.strokes).length);
      assert.equal(metaVersion.value, bundle.version);
      const stories = db.prepare('SELECT id, story FROM items WHERE story IS NOT NULL ORDER BY id').all();
      const expected = bundle.items.filter((item) => item.story).sort((a, b) => a.id.localeCompare(b.id));
      assert.deepEqual(stories.map((row) => [row.id, row.story]), expected.map((item) => [item.id, item.story]));
    } finally {
      db.close();
    }
  });
});
