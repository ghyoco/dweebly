import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildDailyQueue, cardKey, replayEvents } from '../fsrs';
import { dailyBlock, dailyMissions, dailyRetries, firstPlan, preset, promptKey, resumeCursor, type DailyPlan } from '../daily';
import { practiceItems } from '../practice';
import { frequentMixups, progressBySkill } from '../progress';
import { parseAndValidateBackup, serializeBackup } from '../../storage/backup';
import { buildDefaultSettings, mergeWithDefaults, type DatasetBundle } from '../../storage/types';
import type { ReviewEvent, ReviewMode } from '../types';

const path = new URL('../../../assets/data/japun-web.json', import.meta.url);
const dataset = JSON.parse(readFileSync(path, 'utf8')) as DatasetBundle;
const items = practiceItems(dataset.items);
const today = new Date(2026, 11, 24, 23, 59);
const tomorrow = new Date(2026, 11, 25);
const find = (surface: string) => items.find(i => i.surface === surface)!;
function review(surface: string, mode: ReviewMode = 'recognition', patch: Partial<ReviewEvent> = {}): ReviewEvent {
  return {
    eventId: surface + mode, itemId: find(surface).id, rating: 3, mode, reviewedAt: today.toISOString(),
    deviceId: 'test', durationMs: 1400, ...patch,
  };
}
function missions(events: ReviewEvent[], patch: Partial<DailyPlan> = {}, now = today) {
  return dailyMissions({ plan: { ...firstPlan, ...patch }, items, states: replayEvents(events),
    events, now, strokes: dataset.strokes });
}

describe('Daily missions', () => {
  it('starts fresh profiles on Reading first and keeps the previous goals for old settings', () => {
    assert.deepEqual(mergeWithDefaults(null).dailyPlan, firstPlan);
    const legacy = mergeWithDefaults({ dailyNewLimit: 14, dailyReviewLimit: 75, lastSyncedSeq: 23 });
    assert.equal(legacy.dailyPlan, undefined);
    assert.equal(legacy.dailyNewLimit, 14);
    assert.equal(legacy.dailyReviewLimit, 75);
    assert.equal(legacy.lastSyncedSeq, 0);
    assert.equal(mergeWithDefaults({ ...legacy, lastSyncedSeq: 10 }).lastSyncedSeq, 10);
    assert.deepEqual(missions([]).map(m => [m.id, m.total]), [['recognition', 7], ['listening', 3]]);
  });

  it('distributes integer targets exactly and never adds writing to Reading first', () => {
    for (const focus of ['reading', 'balanced', 'writing'] as const) {
      for (let n = 1; n <= 100; n++) {
        const goals = preset(focus, n);
        assert.equal(goals.recognition + goals.writing + goals.listening, n);
        if (focus === 'reading') assert.equal(goals.writing, 0);
      }
    }
    assert.deepEqual(preset('writing', 20), { focus: 'writing', recognition: 5, listening: 5, writing: 10, speaking: 0 });
    assert.deepEqual(preset('balanced', 10), { focus: 'balanced', recognition: 4, listening: 3, writing: 3, speaking: 0 });
  });

  it('completes a new learner day without handwriting and unlocks vocabulary only at local midnight', () => {
    const events = missions([]).flatMap(m => m.cards.map(c => review(c.item.surface, c.mode)));
    const complete = missions(events);
    assert.equal(complete.length, 2);
    assert.ok(complete.every(m => m.done === m.total && m.cards.length === 0));
    const next = missions(events, {}, tomorrow);
    assert.ok(next.every(m => m.done === 0));
    assert.equal(next.find(m => m.id === 'vocabulary')?.cards.length, 5);
    assert.ok(next.every(m => m.id !== 'writing'));
  });

  it('credits 5 listening and 5 writing once per skill and item after restore, including practice', () => {
    const dailyPlan: DailyPlan = { ...firstPlan, focus: 'custom', listening: 5, writing: 5, recognition: 0 };
    const settings = { ...buildDefaultSettings(), dailyPlan, savedItems: [find('あ').id] };
    const events = [review('あ', 'listening'), review('あ', 'listening', { eventId: 'retry' }),
      review('い', 'listening', { rating: 1 }), review('あ', 'writing'), review('い', 'writing', { skippedKnown: true })];
    const restored = parseAndValidateBackup(serializeBackup(settings, events), settings);
    assert.deepEqual(restored.settings.dailyPlan, dailyPlan);
    assert.deepEqual(restored.settings.savedItems, settings.savedItems);
    const partial = missions(restored.events, dailyPlan);
    assert.deepEqual(partial.map(m => [m.id, m.done, m.total]), [['listening', 1, 5], ['writing', 1, 5]]);
    const answers = partial.flatMap(m => m.cards.map(c => review(c.item.surface, c.mode, { eventId: 'done-' + c.mode + c.item.id })));
    assert.ok(missions([...restored.events, ...answers], dailyPlan).every(m => m.done === 5));
  });

  it('restores independent speaking and reading schedules, targets and accuracy', () => {
    const dailyPlan = { ...firstPlan, speaking: 1, recognition: 1, listening: 0 };
    const settings = { ...buildDefaultSettings(), dailyPlan };
    const spoken = review('あ', 'speaking');
    const missed = review('あ', 'recognition', { rating: 1 });
    const restored = parseAndValidateBackup(serializeBackup(settings, [spoken, missed]), settings);
    assert.deepEqual(restored.settings.dailyPlan, dailyPlan);
    assert.deepEqual(missions(restored.events, dailyPlan).map(m => [m.id, m.done]), [['recognition', 0], ['speaking', 1]]);
    const states = replayEvents(restored.events);
    for (const event of [spoken, missed]) {
      const key = cardKey(event.itemId, event.mode);
      assert.deepEqual(states.get(key), replayEvents([event]).get(key));
    }
    const stats = progressBySkill(items, restored.events, states, today);
    assert.equal(stats.find(s => s.mode === 'speaking')?.summary?.accuracy, 100);
    assert.equal(stats.find(s => s.mode === 'recognition')?.summary?.accuracy, 0);
    assert.equal(mergeWithDefaults(JSON.parse('{"syncVersion":2,"lastSyncedSeq":7}')).lastSyncedSeq, 0);
  });

  it('keeps previous mistakes separate from current targets and excludes disabled skills', () => {
    const failed = [review('ね', 'recognition', { rating: 1 }), review('ね', 'writing', { rating: 1 })];
    const queue = missions(failed, {}, tomorrow);
    const mistakes = queue.find(m => m.id === 'mistakes');
    assert.equal(mistakes?.total, 1);
    assert.equal(mistakes?.cards[0].mode, 'recognition');
    assert.ok(!queue[0].cards.some(c => c.item.surface === 'ね'));
    const fixed = review('ね', 'recognition', { reviewedAt: tomorrow.toISOString(), eventId: 'retry' });
    const after = missions([...failed, fixed], {}, tomorrow);
    assert.equal(after[0].done, 0);
    assert.equal(after.find(m => m.id === 'mistakes')?.done, 1);
  });

  it('handles no targets, reduced eligible pools, and katakana only', () => {
    assert.deepEqual(missions([], { recognition: 0, listening: 0 }), []);
    const queue = missions([review('あ')], { script: 'katakana', writing: 100, listening: 4 });
    assert.equal(queue.find(m => m.id === 'writing')?.total, 71);
    assert.ok(queue.every(m => m.done === 0 && m.cards.every(c => c.item.script === 'katakana')));
  });

  it('shows one introduction per kana across skills and leaves writing instruction to the stroke demo', () => {
    const plan = { recognition: 1, listening: 1, writing: 1 };
    const [read, audio, write] = missions([], plan);
    assert.ok(read.cards[0].introduce);
    assert.ok(audio.cards[0].introduce);
    assert.equal(write.cards[0].introduce, false);
    const [, heard] = missions([review('あ')], plan);
    assert.equal(heard.cards[0].item.surface, 'あ');
    assert.equal(heard.cards[0].introduce, false);
    const [reading] = missions([review('あ', 'listening', { rating: 1 })], plan);
    assert.equal(reading.cards[0].introduce, false);
    assert.equal(missions([review('あ')], { script: 'katakana' })[0].cards[0].introduce, true);
  });

  it('keeps totals stable over blocks, then offers only the actual misses for retry', () => {
    const plan = { listening: 0 };
    const cursor = { attempted: new Set<string>(), skipAudio: false };
    const first = dailyBlock(missions([], plan), cursor);
    assert.equal(first.cards?.length, 5);
    const events = first.cards!.map(({ item }, i) => review(item.surface, 'recognition', { rating: i ? 3 : 1 }));
    cursor.attempted = new Set(first.cards!.map(promptKey));
    const remaining = missions(events, plan);
    assert.equal(remaining[0].done, 4);
    assert.equal(remaining[0].total, 7);
    const second = dailyBlock(remaining, cursor);
    assert.equal(second.cards?.length, 2);
    for (const card of second.cards!) {
      events.push(review(card.item.surface));
      cursor.attempted.add(promptKey(card));
    }
    assert.deepEqual(dailyBlock(missions(events, plan), cursor), { retries: 1 });
    cursor.attempted.clear();
    const retry = dailyBlock(missions(events, plan), cursor);
    assert.deepEqual(retry.cards?.map(c => c.item.surface), ['あ']);
    events.push(review('あ', 'recognition', { eventId: 'fixed' }));
    assert.equal(missions(events, plan)[0].done, 7);
    assert.deepEqual(dailyBlock(missions(events, plan), cursor), { retries: 0 });
  });

  it('excludes deferred audio from retry counts without losing the pending listening mission', () => {
    const plan = { recognition: 0, listening: 1, writing: 1 };
    const cursor = { attempted: new Set<string>(), skipAudio: true };
    assert.equal(dailyBlock(missions([], plan), cursor).id, 'writing');
    const remaining = missions([review('あ', 'writing')], plan);
    assert.deepEqual(dailyBlock(remaining, cursor), { retries: 0 });
    assert.equal(dailyBlock(remaining, { ...cursor, skipAudio: false }).id, 'listening');
  });

  it('resumes a partially completed listening block before earlier reading misses after reload', () => {
    const events = missions([])[0].cards.map((c, i) => review(c.item.surface, c.mode, { rating: i ? 3 : 1 }));
    events.push(review('あ', 'listening'));
    const pending = missions(events);
    const retries = dailyRetries(pending, replayEvents(events), today);
    const cursor = resumeCursor(pending, retries);
    assert.equal(retries.size, 1);
    const next = dailyBlock(pending, cursor);
    assert.equal(next.id, 'listening');
    assert.equal(next.cards?.length, 2);
    const reading = pending.filter(m => m.id === 'recognition');
    assert.equal(dailyBlock(reading, resumeCursor(reading, retries)).cards?.[0].item.surface, 'あ');
    for (const card of next.cards!) events.push(review(card.item.surface, card.mode));
    assert.deepEqual(dailyBlock(missions(events), cursor), { retries: 1 });
    assert.equal(dailyRetries(pending, replayEvents(events), tomorrow).size, 0);
  });

  it('ignores combinations in legacy caps and keeps listening replay independent across devices', () => {
    const before = [review('そ', 'writing'), review('そ')];
    const listening = review('そ', 'listening', { deviceId: 'other' });
    const replayed = replayEvents([listening, ...before, listening]);
    for (const [key, state] of replayEvents(before)) assert.deepEqual(replayed.get(key), state);
    assert.equal(replayed.get(cardKey(find('そ').id, 'listening'))?.reps, 1);
    const supplemental = replayEvents([review('きゃ'), review('あお')]);
    const legacy = buildDailyQueue(dataset.items, supplemental, 'recognition', {}, today);
    assert.equal(legacy.completedToday, 0);
    assert.equal(legacy.remainingNewToday, 8);
  });

  it('computes accuracy and response time by skill with no fake zero scores', () => {
    const events = [review('す', 'listening', { rating: 1 }), review('す'),
      review('す', 'recognition', { eventId: 'retry', rating: 1, durationMs: 2600 })];
    const [reading, audio, writing] = progressBySkill(items, events, replayEvents(events), today);
    assert.equal(reading.summary?.accuracy, 50);
    assert.equal(reading.summary?.seconds, '2.0');
    assert.deepEqual(audio.due, [find('す').id]);
    assert.deepEqual(audio.weak, [find('す').id]);
    assert.equal(writing.summary, undefined);
    assert.equal(frequentMixups(items, ['ぬめ', 'めぬ'])[0].count, 2);
  });
});
