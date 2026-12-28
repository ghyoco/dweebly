import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import type { DatasetBundle } from '../../storage/types';
import {
  buildWordFurigana,
  canAnswerInHiragana,
  getAnswerChars,
  type WritingScript,
} from '../index';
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

  it('attaches answerFurigana and sentenceFurigana to word and sentence prompts', () => {
    const school = items.find((i) => i.surface === '学校')!;
    const eat = items.find((i) => i.surface === '食べる')!;
    const drawSchool = createWritingDeck({ ...dataset, items: [school] });
    const drawEat = createWritingDeck({ ...dataset, items: [eat] });

    const wordPrompt = drawEat('word');
    assert.equal(wordPrompt.kind, 'word');
    assert.deepEqual(wordPrompt.answerFurigana, [
      { text: '食', reading: 'た' },
      { text: 'べる' },
    ]);

    const sentencePrompt = drawSchool('sentence');
    assert.equal(sentencePrompt.kind, 'sentence');
    assert.deepEqual(sentencePrompt.answerFurigana, [{ text: '学校', reading: 'がっこう' }]);
    assert.deepEqual(sentencePrompt.sentenceFurigana.before, [{ text: '毎日', reading: 'まいにち' }]);
    assert.deepEqual(sentencePrompt.sentenceFurigana.answer, [{ text: '学校', reading: 'がっこう' }]);
    assert.deepEqual(sentencePrompt.sentenceFurigana.after, [
      { text: 'へ' },
      { text: '行', reading: 'い' },
      { text: 'きます。' },
    ]);

    for (const item of items.filter((i) => i.jlpt && sentenceRomaji[i.surface])) {
      const prompt = createWritingDeck({ ...dataset, items: [item] })('sentence');
      assert.equal(prompt.kind, 'sentence');
      assert.deepEqual(prompt.answerFurigana, buildWordFurigana(item.surface, item.reading));
      const rebuilt = [
        ...prompt.sentenceFurigana.before,
        ...prompt.sentenceFurigana.answer,
        ...prompt.sentenceFurigana.after,
      ].map((s) => s.text).join('');
      assert.equal(rebuilt, item.exampleJp);
    }
  });

  it('supports hiragana answering across all bundled JLPT items and handles missing strokes cleanly', () => {
    const jlptItems = items.filter((i) => i.jlpt);
    assert.ok(jlptItems.length >= 430);
    for (const item of jlptItems) {
      assert.equal(canAnswerInHiragana(item, dataset.strokes), true, `${item.id} (${item.reading})`);
      assert.deepEqual(getAnswerChars(item, 'hiragana', dataset.strokes), [...item.reading]);
      assert.deepEqual(getAnswerChars(item, 'kanji', dataset.strokes), [...item.surface]);
    }

    const yoonWord = items.find((i) => i.reading.includes('ょ'))!;
    assert.equal(canAnswerInHiragana(yoonWord, dataset.strokes), true);
    const strokesWithoutSmallYo = { ...dataset.strokes };
    delete strokesWithoutSmallYo['ょ'];
    assert.equal(canAnswerInHiragana(yoonWord, strokesWithoutSmallYo), false);
    assert.deepEqual(getAnswerChars(yoonWord, 'hiragana', strokesWithoutSmallYo), [...yoonWord.surface]);

    const katakanaItem = items.find((i) => i.phase === 'katakana')!;
    assert.equal(canAnswerInHiragana(katakanaItem, dataset.strokes), false);
    const script: WritingScript = 'hiragana';
    assert.deepEqual(getAnswerChars(katakanaItem, script, dataset.strokes), [...katakanaItem.surface]);

    const emptyReading = { ...yoonWord, reading: '' };
    assert.equal(canAnswerInHiragana(emptyReading, dataset.strokes), false);
  });
});
