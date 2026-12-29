import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { buildDefaultSettings, mergeWithDefaults } from '../../storage/types';
import { parseAndValidateBackup, serializeBackup } from '../../storage/backup';
import { replayEvents } from '../fsrs';
import { gradeKana, kanaPlan, kanaRating, kanaRound, kanaStats, shuffled } from '../kanaPractice';
import type { LearningItem, ReviewEvent } from '../types';

const path = new URL('../../../assets/data/japun-web.json', import.meta.url);
const { items } = JSON.parse(readFileSync(path, 'utf8')) as { items: LearningItem[] };
const hiragana = items.filter(item => item.script === 'hiragana');
const now = Date.UTC(2026, 11, 25);

function seen(item: LearningItem, patch: Partial<ReviewEvent> = {}): ReviewEvent {
  return {
    itemId: item.id, mode: 'recognition', eventId: item.id, deviceId: 'device',
    reviewedAt: new Date(now).toISOString(), durationMs: 1500, rating: 3, ...patch,
  };
}

function plan(events: ReviewEvent[], mixups: string[] = [], time = now) {
  return kanaPlan(items, 'hiragana', replayEvents(events), events, mixups, time);
}

describe('Kana reading practice', () => {
  it('introduces five basics at a time before marked sounds and keeps scripts and writing independent', () => {
    const fresh = plan([seen(hiragana[0], { mode: 'writing' })]);
    assert.equal(fresh.fresh.map(i => i.surface).join(''), 'あいうえお');
    assert.equal(fresh.words.length, 0);
    const events = hiragana.slice(0, 45).map(item => seen(item));
    assert.equal(plan(events).fresh[0].surface, 'ん');
    assert.equal(plan(events).fresh.length, 1);
    events.push(seen(hiragana[45]));
    assert.equal(plan(events).fresh[0].surface, 'が');
    const kata = kanaPlan(items, 'katakana', replayEvents(events), events);
    assert.equal(kata.fresh.map(i => i.surface).join(''), 'アイウエオ');
    assert.equal(kata.studied.length, 0);
    assert.deepEqual(plan(hiragana.map(item => seen(item))).fresh, []);
  });

  it('checks typed variants and only attributes unambiguous mix-ups', () => {
    for (const [glyph, ...answers] of [['を', 'o', 'wo'], ['ぢ', 'ji', 'di'], ['づ', 'zu', 'du'], ['し', 'shi', 'si']]) {
      const item = hiragana.find(i => i.surface === glyph)!;
      for (const answer of answers) assert.ok(gradeKana(item, answer, 1000, hiragana).correct, answer);
    }
    const grade = (answer: string, ms = 1000) => gradeKana(hiragana[11], answer, ms, hiragana);
    assert.equal(kanaRating(grade('si')), 3);
    assert.equal(kanaRating(grade('ＳＨＩ', 5001)), 2);
    assert.equal(kanaRating(grade('し')), 1);
    assert.equal(kanaRating(grade('')), 1);
    assert.equal(grade('tsu').mistaken?.surface, 'つ');
    assert.equal(grade('ji').mistaken, undefined);
    assert.equal(grade('???').mistaken, undefined);
  });

  it('prioritizes failed and slow items and follows the existing FSRS due times', () => {
    const events = hiragana.slice(0, 16).map(item => seen(item));
    events[10].rating = 1;
    events[11].rating = 2;
    const current = plan(events);
    assert.deepEqual(current.due, [hiragana[10]]);
    const { cards } = kanaRound(current, 'review');
    assert.equal(new Set(cards).size, 10);
    assert.ok(cards.includes(hiragana[10]) && cards.includes(hiragana[11]));
    assert.equal(plan(events, [], now + 12 * 3600000).due.length, 2);
    assert.equal(plan(events, [], now + 4 * 86400000).due.length, events.length);
  });

  it('unlocks words only from correctly recalled or previously known sounds', () => {
    const events = [seen(hiragana[0]), seen(hiragana[1], { skippedKnown: true }), seen(hiragana[4], { rating: 1 })];
    const { cards } = kanaRound(plan(events), 'words');
    assert.ok(cards.some(item => item.surface === 'あい'));
    assert.ok(cards.every(item => /^[あい]+$/.test(item.surface) && !('id' in item)));
    assert.ok(cards.every(item => gradeKana(item, item.romaji, 1500, hiragana).correct));
    assert.ok(cards.every(item => !gradeKana(item, item.surface, 1500, hiragana).correct));
  });

  it('groups common mix-ups in either direction and rotates comparison prompts', () => {
    const current = plan([], ['めぬ', 'ねれ', 'ぬめ', 'シツ']);
    assert.equal(current.topPair[1], 2);
    assert.equal(new Set(current.pairs).size, 4);
    assert.deepEqual(current.pairs.slice(0, 2).map(item => item.surface).sort(), ['ぬ', 'め']);
    const next = plan(current.pairs.map(item => seen(item)));
    assert.ok(next.pairs.some(item => !current.pairs.includes(item)));
    assert.deepEqual(new Set(kanaRound(current, 'pairs').cards), new Set(current.pairs));
  });

  it('computes speed targets in timestamp order, excluding skipped and writing events', () => {
    const prior = hiragana.slice(0, 10).map(item => seen(item, { rating: 1 }));
    const recent = hiragana.slice(10, 20).map(item => seen(item, { reviewedAt: new Date(now + 1000).toISOString() }));
    assert.equal(plan(prior).goalMs, 5000);
    assert.equal(kanaRound(plan([...recent, ...prior]), 'speed').goalMs, 1000);
    assert.equal(plan([...recent.slice(0, 9), prior[0]]).goalMs, 2000);
    const stats = kanaStats(hiragana[0], [prior[0], seen(hiragana[0], { durationMs: 500 }),
      seen(hiragana[0], { mode: 'writing' }), seen(hiragana[0], { skippedKnown: true })]);
    assert.deepEqual(stats, { count: 2, accuracy: 50, averageMs: 1000 });
  });

  it('keeps only bounded kana pairs in backed up settings and accepts old backups', () => {
    const settings = buildDefaultSettings();
    assert.equal(mergeWithDefaults(settings).kanaMixups, undefined);
    settings.kanaMixups = ['あい', 'シツ', 'xx', 'あいえ', 'aa', 'おア', 'ああ', '__proto__'];
    const backup = parseAndValidateBackup(serializeBackup(settings, []), settings);
    assert.deepEqual(backup.settings.kanaMixups, ['あい', 'シツ']);
    assert.equal(mergeWithDefaults({ kanaMixups: Array(99).fill('めぬ') }).kanaMixups?.length, 64);
  });

  it('keeps the lesson in order while shuffling each quiz', () => {
    const lesson = plan([]);
    const expected = lesson.fresh.slice();
    const shuffledCards = shuffled(lesson.fresh);
    assert.notEqual(shuffledCards, lesson.fresh);
    assert.deepEqual(new Set(shuffledCards), new Set(expected));
    assert.deepEqual(lesson.fresh, expected);
  });
});
