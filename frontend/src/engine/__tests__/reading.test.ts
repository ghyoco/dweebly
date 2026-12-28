import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { matchesAnySpokenReading, matchesSpokenReading, matchesTypedReading, needsRomaji } from '../reading';
import type { LearningItem } from '../types';

const path = new URL('../../../assets/data/japun-web.json', import.meta.url);
const { items } = JSON.parse(readFileSync(path, 'utf8')) as { items: LearningItem[] };
const card = (surface: string) => items.find(item => item.surface === surface)!;

describe('Reading practice', () => {
  it('accepts every canonical reading without rewarding a pasted prompt', () => {
    for (const item of items) {
      assert.ok(matchesTypedReading(item, item.romaji), item.id);
      assert.equal(matchesTypedReading(item, item.reading), !needsRomaji(item), item.id);
      assert.ok(!matchesTypedReading(item, item.surface), item.id);
      assert.ok(matchesSpokenReading(item, item.surface), item.id);
      assert.ok(matchesSpokenReading(item, item.reading), item.id);
    }
  });

  it('handles Japanese keyboards, romaji variants and long vowels', () => {
    for (const [surface, answer] of [
      ['あ', ' Ａ '], ['シ', 'si'], ['つ', 'tu'], ['ぢ', 'di'], ['フ', 'hu'], ['ち', 'ti'],
      ['学校', 'ｶﾞｯｺｳ'], ['学校', 'Gakkō'], ['大きい', 'ōkii'], ['息をのむ', 'ikio nomu'],
    ]) assert.ok(matchesTypedReading(card(surface), answer), answer);
  });

  it('rejects partial words, typos, missing vowels and copied kana', () => {
    for (const answer of [' ', 'gakko', 'gakk', 'ga kou', 'がこう', 'がっこうです']) {
      assert.ok(!matchesTypedReading(card('学校'), answer));
    }
    assert.ok(!matchesTypedReading(card('あ'), 'ア'));
    assert.ok(!matchesTypedReading(card('し'), 'chi'));
  });

  it('compares full transcripts, including kana, numbers and punctuation', () => {
    assert.ok(matchesSpokenReading(card('学校'), ' ガッコウ。'));
    assert.ok(matchesSpokenReading(card('四'), '４'));
    assert.ok(matchesSpokenReading(card('あ'), 'アー。'));
    assert.ok(matchesSpokenReading(card('う'), 'うっ。'));
    assert.ok(matchesSpokenReading(card('か'), 'かっ'));
    assert.ok(matchesSpokenReading(card('え'), 'え？'));
    assert.ok(matchesSpokenReading(card('ヲ'), 'お'));
    assert.ok(matchesSpokenReading(card('づ'), 'ズ'));
    assert.ok(!matchesSpokenReading(card('四'), '5'));
    assert.ok(!matchesSpokenReading(card('あ'), 'うっ'));
    assert.ok(!matchesSpokenReading(card('学校'), 'がっ'));
    assert.ok(!matchesSpokenReading(card('あ'), 'あい'));
    assert.ok(!matchesSpokenReading(card('あ'), '。'));
    assert.equal(matchesAnySpokenReading(card('き'), ['気', '木', 'き']), 'き');
    assert.equal(matchesAnySpokenReading(card('あ'), ['い', 'う']), null);
  });
});
