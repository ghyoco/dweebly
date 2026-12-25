import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getWritingTargets } from '../index';
import type { LearningItem } from '../index';

describe('wordTargets', () => {
  it('returns targetChars during hiragana and katakana phases', () => {
    const hira: LearningItem = {
      id: 'h-a',
      script: 'hiragana',
      phase: 'hiragana',
      orderIndex: 0,
      surface: 'あ',
      reading: 'あ',
      romaji: 'a',
      meaning: 'a',
      targetChars: ['あ'],
      allChars: ['あ'],
    };
    assert.deepEqual(getWritingTargets(hira, new Set(['あ']), false), ['あ']);
    assert.deepEqual(getWritingTargets(hira, new Set(), true), ['あ']);
  });

  it('returns kanji targets or full word during vocab/kanji phases', () => {
    const taberu: LearningItem = {
      id: 'v-taberu',
      script: 'vocab',
      phase: 'n5',
      orderIndex: 10,
      surface: '食べる',
      reading: 'たべる',
      romaji: 'taberu',
      meaning: 'to eat',
      jlpt: 5,
      targetChars: ['食'],
      allChars: ['食', 'べ', 'る'],
    };
    assert.deepEqual(getWritingTargets(taberu, new Set(['べ', 'る']), false), ['食']);
    assert.deepEqual(getWritingTargets(taberu, new Set(['べ', 'る']), true), ['食', 'べ', 'る']);
  });

  it('returns unmastered kana when vocab targetChars is empty, falling back to allChars', () => {
    const koko: LearningItem = {
      id: 'v-arigatou',
      script: 'vocab',
      phase: 'n5',
      orderIndex: 12,
      surface: 'ありがとう',
      reading: 'ありがとう',
      romaji: 'arigatou',
      meaning: 'thank you',
      jlpt: 5,
      targetChars: [],
      allChars: ['あ', 'り', 'が', 'と', 'う'],
    };
    assert.deepEqual(getWritingTargets(koko, new Set(['あ', 'り', 'う']), false), ['が', 'と']);
    assert.deepEqual(
      getWritingTargets(koko, new Set(['あ', 'り', 'が', 'と', 'う']), false),
      ['あ', 'り', 'が', 'と', 'う'],
    );
    assert.deepEqual(getWritingTargets(koko, new Set(['あ']), true), ['あ', 'り', 'が', 'と', 'う']);
  });

  it('preserves repeated characters and returns a fresh array copy', () => {
    const item: LearningItem = {
      id: 'v-koko',
      script: 'vocab',
      phase: 'n5',
      orderIndex: 13,
      surface: 'ここ',
      reading: 'ここ',
      romaji: 'koko',
      meaning: 'here',
      targetChars: [],
      allChars: ['こ', 'こ'],
    };
    const res = getWritingTargets(item, new Set(), false);
    assert.deepEqual(res, ['こ', 'こ']);
    res.push('x');
    assert.deepEqual(item.allChars, ['こ', 'こ']);
  });
});
