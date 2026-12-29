import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { kanaTables, kanaWords, lookalikesFor, mnemonicFor } from '../kana';
import { matchesTypedReading } from '../reading';
import type { LearningItem } from '../types';

const path = new URL('../../../assets/data/japun-web.json', import.meta.url);
const { items } = JSON.parse(readFileSync(path, 'utf8')) as { items: LearningItem[] };

for (const script of ['hiragana', 'katakana'] as const) {
  const letters = items.filter(item => item.script === script);
  const glyphs = new Set(letters.map(item => item.surface));
  describe(`${script} reading aids`, () => {
    it('covers the bundled symbols with memory cues and reciprocal comparisons', () => {
      for (const glyph of glyphs) {
        assert.ok(mnemonicFor(glyph), glyph);
        const peers = lookalikesFor(glyph);
        assert.ok(peers.length > 0, glyph);
        for (const peer of peers) {
          assert.notEqual(peer, glyph);
          assert.ok(glyphs.has(peer), peer);
          assert.ok(lookalikesFor(peer).includes(glyph), glyph);
        }
      }
    });

    it('keeps vowel columns aligned and includes all common yōon blends', () => {
      const { Basic, Marked, Combinations } = kanaTables(items, script);
      assert.equal(Basic.flat().filter(Boolean).length, 46);
      assert.equal(Marked.flat().filter(Boolean).length, 25);
      assert.deepEqual(Basic[7].map(cell => cell?.romaji), ['ya', undefined, 'yu', undefined, 'yo']);
      assert.deepEqual(Basic[9].map(cell => cell?.romaji), ['wa', undefined, undefined, undefined, 'wo']);
      assert.equal(Basic[10][0]?.romaji, 'n');
      const cards = new Set([...Basic, ...Marked].flat().flatMap(cell => cell ? [cell.surface] : []));
      assert.deepEqual(cards, glyphs);
      const blends = new Map(Combinations.flat().map(cell => [cell?.surface, cell?.romaji]));
      assert.equal(blends.size, 33);
      assert.equal(blends.get(script === 'hiragana' ? 'しゃ' : 'シャ'), 'sha');
      assert.equal(blends.get(script === 'hiragana' ? 'ちゅ' : 'チュ'), 'chu');
      assert.equal(blends.get(script === 'hiragana' ? 'じょ' : 'ジョ'), 'jo');
    });

    it('offers words after the first five symbols and only uses playable kana', () => {
      const starters = kanaWords(letters.slice(0, 5), script);
      assert.ok(starters.length >= 3);
      const words = kanaWords(items, script);
      assert.ok(words.length >= 45);
      for (const word of words) {
        assert.ok([...word.surface].every(char => glyphs.has(char)), word.surface);
        assert.ok(matchesTypedReading(word, word.romaji), word.surface);
        assert.ok(!matchesTypedReading(word, word.surface), word.surface);
      }
    });
  });
}
