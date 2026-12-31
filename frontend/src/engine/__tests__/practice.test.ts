import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { addMixup, buildDefaultSettings, mergeWithDefaults, type DatasetBundle } from '../../storage/types';
import { defaultSelection } from '../selection';
import { frequentMixups, progressBySkill } from '../progress';
import { replayEvents } from '../fsrs';
import {
  buildRound, gradePractice, readingChoices, isKana, kanaPool, listeningChoices, lookalikePairs, practiceHint, practiceItems,
  shuffledRecall, studyGroup, unlockedWords, writable,
} from '../practice';
import { readingPrompt } from '../readingPrompt';
import { matchesTypedReading } from '../reading';
import type { LearningItem, Rating, ReviewMode } from '../types';

const path = new URL('../../../assets/data/japun-web.json', import.meta.url);
const { items, strokes } = JSON.parse(readFileSync(path, 'utf8')) as DatasetBundle;
const all = practiceItems(items);
const skills: ReviewMode[] = ['recognition', 'listening', 'writing'];
const empty = replayEvents([]);
const bySurface = (surface: string) => all.find(i => i.surface === surface)!;
function review(item: LearningItem, mode: ReviewMode = 'recognition', rating: Rating = 3) {
  return { eventId: item.id + mode, itemId: item.id, mode, rating, durationMs: 700,
    reviewedAt: '2026-12-25T12:00:00Z', deviceId: 'local' };
}

describe('Practice selector and session', () => {
  it('offers one unambiguous contextual answer for every reading card', () => {
    for (const item of all) {
      const { kind, text, choices } = readingPrompt(item, all);
      assert.equal(new Set(choices.map(c => c.label.toLowerCase())).size, 4, item.id);
      assert.ok(choices.every(c => c.item.phase === item.phase && c.label.trim()));
      const correct = choices.find(c => c.item === item)!;
      if (isKana(item)) {
        assert.equal(kind, 'kana');
        assert.ok(text.includes(item.surface) && text.length > item.surface.length, item.id);
        assert.equal(choices.filter(c => matchesTypedReading(item, c.label)).length, 1);
        assert.equal(correct.label, item.romaji);
      } else {
        assert.equal(kind, item.exampleJp ? 'sentence' : 'word');
        assert.equal(text, item.exampleJp ?? item.surface);
        assert.equal(correct.label, item.exampleEn ?? item.meaning);
      }
      for (const choice of choices) {
        const result = gradePractice({ item, mode: 'recognition' }, all, choice.label, 900, choice.item);
        assert.equal(result.rating, choice === correct ? 3 : 1);
        assert.equal(result.answer, choice.label);
      }
    }
  });

  it('offers four distinct quiz answers, keeping kana scripts and combinations separate', () => {
    for (const item of all) {
      const choices = readingChoices(item, all);
      assert.equal(choices.length, 4, item.id);
      assert.ok(choices.includes(item));
      assert.equal(new Set(choices.map(i => i.meaning.toLowerCase())).size, 4);
      if (!isKana(item)) continue;
      assert.ok(choices.every(i => i.script === item.script && i.surface.length === item.surface.length));
      assert.equal(choices.filter(i => i.romaji === item.romaji).length, 1);
    }
  });

  it('grades quiz choices by identity and keeps the original timing thresholds', () => {
    const item = bySurface('あ'), other = bySurface('お');
    const card = { item, mode: 'recognition' as const };
    assert.equal(gradePractice(card, all, item.meaning, 800, item).rating, 3);
    assert.equal(gradePractice(card, all, item.meaning, 6000, item).rating, 2);
    const miss = gradePractice(card, all, other.meaning, 500, other);
    assert.equal(miss.rating, 1);
    assert.equal(miss.mistaken, other);
  });

  it('preserves original IDs and grades all 66 new combination readings', () => {
    assert.deepEqual(all.slice(0, items.length), items);
    assert.equal(new Set(all.map(i => i.id)).size, all.length);
    assert.deepEqual(practiceItems(all), all);
    const blends = all.filter(i => i.id.startsWith('combo:'));
    assert.equal(blends.length, 66);
    for (const blend of blends) {
      assert.ok(matchesTypedReading(blend, blend.romaji));
      assert.ok(practiceHint(blend).includes(blend.romaji));
      assert.ok(!writable(blend, strokes));
    }
  });

  it('keeps script independent from skill, including custom selections', () => {
    for (const script of ['hiragana', 'katakana'] as const) {
      for (const group of ['basic', 'marked', 'combinations'] as const) {
        const pool = kanaPool(all, script, group, [], empty, skills);
        assert.equal(pool.length, { basic: 46, marked: 25, combinations: 33 }[group]);
        const otherScript = script === 'katakana' ? /[ぁ-ん]/ : /[ァ-ン]/;
        for (const item of pool) assert.doesNotMatch(practiceHint(item) + (item.exampleJp ?? ''), otherScript);
        const cards = buildRound(pool, skills, strokes);
        assert.equal(cards.length, 10);
        assert.ok(cards.every(c => c.item.script === script));
        assert.deepEqual(new Set(cards.map(c => c.mode)), new Set(group === 'combinations' ? skills.slice(0, 2) : skills));
      }
    }
    const ids = ['キ', 'き', 'きゃ'].map(ch => bySurface(ch).id);
    const custom = kanaPool(all, 'katakana', 'custom', ids, empty, skills);
    assert.deepEqual(custom.map(i => i.surface), ['キ']);
    assert.equal(buildRound(custom, skills, strokes).length, 3);
  });

  it('excludes unwritable combinations without repeating a single writing target', () => {
    const pool = ['あ', 'きゃ'].map(bySurface);
    assert.deepEqual(buildRound(pool, ['writing'], strokes), [{ item: pool[0], mode: 'writing' }]);
    assert.deepEqual(buildRound(pool, ['writing'], {}), []);
    assert.deepEqual(buildRound([], skills, strokes), []);
    assert.deepEqual(buildRound(pool, [], strokes), []);
  });

  it('keeps listening choices distinct, unambiguous and in the same group', () => {
    for (const item of all) {
      const choices = listeningChoices(item, all, [item]);
      assert.ok(choices.includes(item));
      assert.equal(new Set(choices.map(i => i.surface)).size, 4);
      assert.equal(new Set(choices.map(i => i.romaji.replace(/wo/g, 'o'))).size, 4);
      for (const alternative of choices) {
        assert.equal(alternative.phase, item.phase);
        assert.equal(isKana(alternative), isKana(item));
        if (!isKana(item)) continue;
        assert.equal(alternative.surface.length, item.surface.length);
        assert.equal(alternative.orderIndex <= 46, item.orderIndex <= 46);
      }
    }
  });

  it('prefers the current block and familiar alternatives when returning to listening', () => {
    const vowels = ['あ', 'い', 'う', 'え', 'お'].map(bySurface);
    const states = replayEvents(vowels.map(i => review(i)));
    const choices = listeningChoices(vowels[0], all, vowels.slice(0, 2), states);
    assert.ok(choices.every(i => vowels.includes(i)));
    assert.ok(choices.includes(vowels[1]));
  });

  it('grades each skill by its own answer format, including word playback and alternate readings', () => {
    const item = bySurface('きゃ');
    const read = { item, mode: 'recognition' as const };
    assert.equal(gradePractice(read, all, 'kya', 900).rating, 3);
    assert.equal(gradePractice(read, all, 'きゃ', 900).rating, 1);
    const listen = { item, mode: 'listening' as const };
    assert.equal(gradePractice(listen, all, item.id, 6500).rating, 2);
    const mistaken = bySurface('きょ');
    assert.equal(gradePractice(listen, all, mistaken.id, 900).mistaken, mistaken);
    const word = all.find(i => i.id === 'word:あい')!;
    const attempt = gradePractice({ item: word, mode: 'listening' }, all, word.id, 500);
    assert.equal(attempt.item, word);
    assert.equal(attempt.mode, 'listening');
    assert.equal(attempt.rating, 3);
    const write = { item: word, mode: 'writing' as const };
    assert.throws(() => gradePractice(write, all, word.id, 1000), /rating bar/);
  });

  it('prioritizes actual mix-ups and weakest items by skill', () => {
    const pool = kanaPool(all, 'hiragana', 'basic', [], empty, skills);
    const pair = lookalikePairs(pool, ['めぬ', 'ぬめ', 'シツ']);
    assert.deepEqual(new Set(pair.slice(0, 2).map(i => i.surface)), new Set(['め', 'ぬ']));
    const states = replayEvents([review(pool[0]), review(pool[1], 'listening', 1), review(pool[2], 'recognition', 1)]);
    assert.deepEqual(kanaPool(all, 'hiragana', 'weak', [], states, ['recognition']), [pool[2]]);
    const events = [review(pool[0], 'recognition', 1), review(pool[0])];
    assert.deepEqual(kanaPool(all, 'hiragana', 'weak', [], states, ['recognition'], events), [pool[2], pool[0]]);
    assert.deepEqual(kanaPool(all, 'hiragana', 'weak', [], states, ['listening']), [pool[1]]);
  });

  it('introduces five in sequence and separates study order from recall order', () => {
    const pool = kanaPool(all, 'hiragana', 'basic', [], empty, skills);
    const lesson = studyGroup(pool, empty);
    assert.equal(lesson.map(i => i.surface).join(''), 'あいうえお');
    const cards = lesson.map(item => ({ item, mode: 'recognition' as const }));
    const quiz = shuffledRecall(cards);
    assert.notDeepEqual(quiz, cards);
    assert.deepEqual(new Set(quiz), new Set(cards));
    assert.equal(studyGroup(pool, replayEvents(lesson.map(i => review(i))))[0].surface, 'か');
  });

  it('keeps beginner word and kana events separate', () => {
    const known = ['あ', 'い'].map(bySurface);
    const heard = replayEvents(known.map(i => review(i, 'listening')));
    assert.deepEqual(unlockedWords(all, 'hiragana', heard), []);
    const words = unlockedWords(all, 'hiragana', replayEvents(known.map(i => review(i))));
    assert.ok(words.some(i => i.surface === 'あい'));
    assert.ok(words.every(i => i.id.startsWith('word:') && i.script === 'vocab' && /^[あい]+$/.test(i.surface)));
    assert.equal(replayEvents([review(words[0])]).size, 1);
  });
});

describe('Practice preferences and targeted drills', () => {
  it('tracks speaking and reading separately even for one mixed item', () => {
    const item = bySurface('ア');
    const mixed = buildRound([item], ['speaking', 'recognition'], strokes);
    assert.equal(mixed.length, 2);
    assert.deepEqual(new Set(mixed.map(c => c.mode)), new Set(['recognition', 'speaking']));
    const spoken = mixed.find(c => c.mode === 'speaking')!;
    const hit = gradePractice(spoken, all, item.romaji, 500);
    assert.equal(hit.mode, 'speaking');
    assert.equal(hit.rating, 3);
    assert.equal(gradePractice(spoken, all, '', 500).rating, 1);
    const states = replayEvents([review(item, 'speaking', 1)]);
    assert.deepEqual(kanaPool(all, 'katakana', 'weak', [], states, ['recognition']), []);
    assert.deepEqual(kanaPool(all, 'katakana', 'weak', [], states, ['speaking']), [item]);
    const saved = { ...defaultSelection, mode: 'speaking', mixed: ['recognition', 'speaking'] };
    assert.deepEqual(mergeWithDefaults({ practiceSelection: saved }).practiceSelection, saved);
  });

  it('round trips script, group, mode, JLPT level, mixed skills, and custom selection', () => {
    const practiceSelection = { ...defaultSelection, script: 'katakana' as const, group: 'custom' as const,
      level: 'n2' as const, custom: ['katakana-001', 'combo:キャ'], mode: 'listening' as const };
    assert.deepEqual(mergeWithDefaults({ practiceSelection }).practiceSelection, practiceSelection);
    assert.equal(mergeWithDefaults(JSON.parse('{"practiceSelection":{"group":"bad"}}')).practiceSelection, undefined);
  });

  it('launches listening mix-ups as listening while preserving legacy pairs as reading', () => {
    const settings = { ...buildDefaultSettings(), kanaMixups: ['あい', 'いあ'] };
    const { kanaMixups } = mergeWithDefaults(addMixup(settings, 'あい', 'listening'));
    const pairs = frequentMixups(items, kanaMixups);
    assert.deepEqual(pairs.map(p => [p.mode, p.count]), [['recognition', 2], ['listening', 1]]);
  });

  it('uses the same weak spots in Practice and Progress without counting flawless items', () => {
    const pool = ['あ', 'い', 'う'].map(bySurface);
    const events = [review(pool[0]), review(pool[1], 'recognition', 2), review(pool[2], 'recognition', 1),
      { ...review(pool[2]), eventId: 'corrected', reviewedAt: '2026-12-26T12:00:00Z' }];
    const states = replayEvents(events);
    const [stats] = progressBySkill(pool, events, states, new Date());
    const weak = kanaPool(pool, 'hiragana', 'weak', [], states, ['recognition'], events);
    assert.deepEqual(new Set(weak.map(item => item.id)), new Set(stats.weak));
    assert.equal(weak.length, 2);
  });
});
