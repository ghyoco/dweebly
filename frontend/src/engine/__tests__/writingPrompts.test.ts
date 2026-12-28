import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import type { DatasetBundle } from '../../storage/types';
import { sentenceRomaji } from '../sentenceRomaji';
import { createWritingDeck } from '../writingPrompts';

const path = new URL('../../../assets/data/japun-web.json', import.meta.url);
const dataset = JSON.parse(readFileSync(path, 'utf8')) as DatasetBundle;
const { items } = dataset;

describe('Unlimited writing', () => {
  it('keeps drawing distinct consecutive answers in every mode and JLPT level', () => {
    for (const level of [5, 4, 3, 2, 1]) {
      const draw = createWritingDeck({ ...dataset, items: items.filter((i) => i.phase === `n${level}`) });
      let previous = draw('mixed');
      for (let i = 0; i < 100; i++) {
        for (const mode of ['word', 'sentence', 'mixed'] as const) {
          const prompt = draw(mode, previous);
          if (mode !== 'mixed') assert.equal(prompt.kind, mode);
          assert.notEqual(prompt.item.surface, previous.item.surface);
          assert.equal(prompt.item.jlpt, level);
          previous = prompt;
        }
      }
    }
  });

  it('offers every bundled word and leaves exactly one blank in both sentence cues', () => {
    for (const item of items.filter((i) => i.jlpt)) {
      const draw = createWritingDeck({ ...dataset, items: [item] });
      const word = draw('word');
      assert.equal(word.kind, 'word');
      assert.equal(word.item.surface, item.surface);
      if (!sentenceRomaji[item.surface]) continue;
      const prompt = draw('sentence');
      assert.equal(prompt.kind, 'sentence');
      assert.equal(prompt.sentence.replace('___', item.surface), item.exampleJp);
      assert.equal(prompt.sentence.includes(item.surface), false);
      assert.equal(prompt.sentenceRomaji.split('___').length, 2);
      assert.ok(item.exampleEn && item.romaji);
    }
  });

  it('separates a syllabic n from the next vowel without changing the original card', () => {
    for (const [surface, expected] of [['原因', "gen'in"], ['反映', "han'ei"], ['名前', 'namae']]) {
      const item = items.find((i) => i.surface === surface)!;
      const before = item.romaji;
      const draw = createWritingDeck({ ...dataset, items: [item] });
      assert.equal(draw('word').item.romaji, expected);
      assert.equal(draw('sentence').item.romaji, expected);
      assert.equal(item.romaji, before);
    }
  });

  it('keeps the answer romaji separate and pronounces the direction particle へ as e', () => {
    const school = items.find((i) => i.surface === '学校')!;
    const draw = createWritingDeck({ ...dataset, items: [school] });
    const prompt = draw('sentence');
    assert.equal(prompt.kind, 'sentence');
    assert.equal(prompt.sentence, '毎日___へ行きます。');
    assert.equal(prompt.sentenceRomaji, 'mainichi ___ e ikimasu.');
    assert.equal(prompt.item.romaji, 'gakkou');
  });

  it('excludes missing strokes, isolated kana, and ambiguous sentence blanks', () => {
    const water = items.find((i) => i.surface === '水')!;
    const kana = items.find((i) => i.phase === 'hiragana')!;
    const money = items.find((i) => i.surface === '金')!;
    const draw = createWritingDeck({
      ...dataset,
      items: [water, kana, money],
      strokes: { 水: dataset.strokes.水, [kana.surface]: dataset.strokes[kana.surface] },
    });
    assert.equal(draw('word').item, water);
    const repeated = { ...water, exampleJp: '水と水です。' };
    const prompt = createWritingDeck({ ...dataset, items: [repeated, money] })('sentence');
    assert.equal(prompt.item, money);
  });
});
