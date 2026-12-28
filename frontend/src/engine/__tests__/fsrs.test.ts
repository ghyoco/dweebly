import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  cardKey,
  createInitialCardState,
  scheduleCard,
  reviewIntervalHours,
  replayEvents,
  buildDailyQueue,
  buildQuizDistractors,
  computeStreak,
} from '../index';
import type { LearningItem, PhaseId, ReviewEvent } from '../index';

function makeItems(phase: PhaseId, count: number): LearningItem[] {
  const script = phase === 'hiragana' || phase === 'katakana' ? phase : 'vocab';
  return Array.from({ length: count }, (_, i) => ({
    id: `${phase}-${i}`,
    script,
    phase,
    orderIndex: i,
    surface: `${phase}_${i}`,
    reading: `r_${phase}_${i}`,
    romaji: `rm_${phase}_${i}`,
    meaning: `meaning_${phase}_${i}`,
    targetChars: [`${phase[0]}${i}`],
    allChars: [`${phase[0]}${i}`],
  }));
}

function makeEvent(
  eventId: string,
  itemId: string,
  rating: 1 | 2 | 3 | 4,
  reviewedAt: string,
  extra: Partial<ReviewEvent> = {},
): ReviewEvent {
  return {
    eventId,
    itemId,
    mode: 'recognition',
    rating,
    durationMs: 2500,
    reviewedAt,
    deviceId: 'ipad-1',
    ...extra,
  };
}

describe('fsrs', () => {
  it('progresses intervals monotonically across ratings and repeated Good reviews', () => {
    const base = createInitialCardState('item-1', 'recognition');
    const t0 = '2026-01-01T10:00:00.000Z';
    const again = scheduleCard(base, makeEvent('e1', 'item-1', 1, t0));
    const hard = scheduleCard(base, makeEvent('e2', 'item-1', 2, t0));
    const good = scheduleCard(base, makeEvent('e3', 'item-1', 3, t0));
    const easy = scheduleCard(base, makeEvent('e4', 'item-1', 4, t0));

    assert.ok(Date.parse(again.dueAt) < Date.parse(hard.dueAt));
    assert.ok(Date.parse(hard.dueAt) < Date.parse(good.dueAt));
    assert.ok(Date.parse(good.dueAt) < Date.parse(easy.dueAt));

    // Repeated Good reviews grow stability and interval
    const r2 = scheduleCard(good, makeEvent('e5', 'item-1', 3, good.dueAt));
    const r3 = scheduleCard(r2, makeEvent('e6', 'item-1', 3, r2.dueAt));
    assert.ok(r2.stability > good.stability);
    assert.ok(r3.stability > r2.stability);

    // Lapse on review card increments lapses and enters relearning
    const lapsed = scheduleCard(r3, makeEvent('e7', 'item-1', 1, r3.dueAt));
    assert.equal(lapsed.lapses, 1);
    assert.equal(lapsed.state, 'relearning');
    assert.ok(lapsed.stability < r3.stability);
  });

  it('replays shuffled iPhone + iPad logs deterministically and deduplicates eventIds', () => {
    const events: ReviewEvent[] = [
      makeEvent('evt-b', 'h-1', 3, '2026-01-01T10:00:00.000Z', { deviceId: 'iphone' }),
      makeEvent('evt-a', 'h-1', 2, '2026-01-01T10:00:00.000Z', { deviceId: 'ipad' }),
      makeEvent('evt-c', 'h-1', 3, '2026-01-04T12:00:00.000Z', { deviceId: 'iphone' }),
      makeEvent('evt-d', 'h-2', 4, '2026-01-02T09:00:00.000Z', { deviceId: 'ipad', mode: 'writing' }),
      makeEvent('evt-c', 'h-1', 3, '2026-01-04T12:00:00.000Z', { deviceId: 'iphone' }), // duplicate
    ];
    const forward = replayEvents(events);
    const reversed = replayEvents([...events].reverse());
    const shuffled = replayEvents([events[2], events[0], events[4], events[3], events[1]]);

    assert.deepEqual([...forward.entries()], [...reversed.entries()]);
    assert.deepEqual([...forward.entries()], [...shuffled.entries()]);
    assert.equal(forward.get(cardKey('h-1', 'recognition'))?.reps, 3);
    assert.equal(forward.get(cardKey('h-2', 'writing'))?.reps, 1);
  });

  it('enforces daily new/review caps without death spirals and prioritizes most overdue', () => {
    const items = makeItems('hiragana', 60);
    // 40 items reviewed 20 days ago -> all 40 overdue on 2026-02-01
    const events: ReviewEvent[] = items.slice(0, 40).map((item, idx) =>
      makeEvent(
        `e-${idx}`,
        item.id,
        3,
        new Date(Date.parse('2026-01-01T08:00:00.000Z') + idx * 3_600_000).toISOString(),
      ),
    );
    const states = replayEvents(events);
    const now = new Date('2026-02-01T12:00:00.000Z');
    const q = buildDailyQueue(items, states, 'recognition', { dailyNewLimit: 8, dailyReviewLimit: 25 }, now);

    assert.equal(q.totalDueCount, 40);
    assert.equal(q.dueReviews.length, 25);
    assert.equal(q.newItems.length, 8);
    assert.equal(q.queue.length, 33);
    // Most overdue item (hiragana-0) comes first
    assert.equal(q.dueReviews[0].id, 'hiragana-0');
    assert.equal(q.dueReviews[24].id, 'hiragana-24');

    // Reviewing 3 new items today reduces remainingNewToday by 3, and an Again->Good re-review stays counted once
    const todayEvents: ReviewEvent[] = [
      ...events,
      makeEvent('n-1', 'hiragana-40', 1, '2026-02-01T09:00:00.000Z'),
      makeEvent('n-1b', 'hiragana-40', 3, '2026-02-01T09:15:00.000Z'),
      makeEvent('n-2', 'hiragana-41', 3, '2026-02-01T09:20:00.000Z'),
      makeEvent('n-3', 'hiragana-42', 4, '2026-02-01T09:25:00.000Z'),
    ];
    const qAfter = buildDailyQueue(items, replayEvents(todayEvents), 'recognition', { dailyNewLimit: 8 }, now);
    assert.equal(qAfter.remainingNewToday, 5);
    assert.equal(qAfter.newItems.length, 5);
  });

  it('unlocks curriculum phases at >=85% seen or skippedKnown', () => {
    const items = [...makeItems('hiragana', 10), ...makeItems('katakana', 10), ...makeItems('n5', 10)];
    const now = new Date('2026-02-10T12:00:00.000Z');

    // 8/10 = 80% -> katakana still locked
    const events80 = items.slice(0, 8).map((it, i) => makeEvent(`s-${i}`, it.id, 3, '2026-02-01T10:00:00.000Z'));
    const q80 = buildDailyQueue(items, replayEvents(events80), 'recognition', {}, now);
    assert.deepEqual(q80.unlockedPhases, ['hiragana']);

    // 9/10 = 90% -> katakana unlocks!
    const events90 = [...events80, makeEvent('s-8', items[8].id, 3, '2026-02-01T10:00:00.000Z')];
    const q90 = buildDailyQueue(items, replayEvents(events90), 'recognition', {}, now);
    assert.deepEqual(q90.unlockedPhases, ['hiragana', 'katakana']);
    assert.ok(q90.newItems.some((i) => i.phase === 'katakana'));

    // Skip all hiragana & katakana -> n5 unlocks immediately without consuming dailyNewLimit
    const skipEvents = items
      .slice(0, 20)
      .map((it, i) => makeEvent(`skip-${i}`, it.id, 4, now.toISOString(), { skippedKnown: true }));
    const qSkipped = buildDailyQueue(items, replayEvents(skipEvents), 'recognition', { dailyNewLimit: 8 }, now);
    assert.deepEqual(qSkipped.unlockedPhases, ['hiragana', 'katakana', 'n5']);
    assert.equal(qSkipped.activePhase, 'n5');
    assert.equal(qSkipped.newItems.length, 8);
    assert.ok(qSkipped.newItems.every((i) => i.phase === 'n5'));
  });

  it('builds unique quiz distractors preferring same phase and script', () => {
    const pool = [...makeItems('hiragana', 6), ...makeItems('n5', 6)];
    const target = pool[0];
    const distractors = buildQuizDistractors(target, pool, 3);
    assert.equal(distractors.length, 3);
    assert.ok(distractors.every((d) => d.id !== target.id));
    assert.ok(distractors.every((d) => d.phase === 'hiragana'));
    assert.equal(new Set(distractors.map((d) => d.id)).size, 3);
  });

  it('computes current, longest, and reviewedToday streaks while ignoring skippedKnown', () => {
    assert.deepEqual(computeStreak([], new Date('2026-02-10T12:00:00Z')), {
      current: 0,
      longest: 0,
      reviewedToday: false,
    });

    const events: ReviewEvent[] = [
      makeEvent('1', 'a', 3, '2026-02-01T09:00:00Z'),
      makeEvent('2', 'a', 3, '2026-02-02T09:00:00Z'),
      makeEvent('3', 'a', 3, '2026-02-03T09:00:00Z'),
      makeEvent('4', 'a', 3, '2026-02-04T09:00:00Z'), // 4-day historical longest
      makeEvent('5', 'a', 3, '2026-02-08T09:00:00Z'),
      makeEvent('6', 'a', 3, '2026-02-09T09:00:00Z'),
      makeEvent('7', 'b', 4, '2026-02-10T09:00:00Z', { skippedKnown: true }), // ignored
    ];
    // On Feb 10 before reviewing today: streak from Feb 8-9 is still alive (2)
    assert.deepEqual(computeStreak(events, new Date('2026-02-10T12:00:00Z')), {
      current: 2,
      longest: 4,
      reviewedToday: false,
    });
    // After reviewing today on Feb 10: current = 3, reviewedToday = true
    const withToday = [...events, makeEvent('8', 'a', 3, '2026-02-10T11:00:00Z')];
    assert.deepEqual(computeStreak(withToday, new Date('2026-02-10T12:00:00Z')), {
      current: 3,
      longest: 4,
      reviewedToday: true,
    });
    // Missing Feb 10 & Feb 11 -> streak resets to 0
    assert.deepEqual(computeStreak(events, new Date('2026-02-11T12:00:00Z')), {
      current: 0,
      longest: 4,
      reviewedToday: false,
    });
  });
});

describe('Immediate retries', () => {
  const items = makeItems('hiragana', 4);
  const now = new Date(2026, 5, 15, 12);
  const earlier = new Date(2026, 5, 1, 12).toISOString();

  for (const mode of ['writing', 'recognition'] as const) {
    it(`repeats the last new ${mode} card even at both limits until it is finished`, () => {
      const events: ReviewEvent[] = [];
      const queue = () => buildDailyQueue(items, replayEvents(events), mode,
        { dailyNewLimit: 1, dailyReviewLimit: 0 }, now);
      for (const id of ['a', 'b']) {
        events.push(makeEvent(id, items[0].id, 1, now.toISOString(), { mode }));
        assert.deepEqual(queue().queue, [items[0]]);
        assert.equal(queue().completedToday, 0);
        assert.equal(queue().remainingNewToday, 0);
      }
      events.push(makeEvent('c', items[0].id, 3, now.toISOString(), { mode }));
      assert.equal(queue().completedToday, 1);
      assert.deepEqual(queue().queue, []);
      assert.equal(replayEvents(events).get(cardKey(items[0].id, mode))?.reps, 3);
    });
  }

  it('prioritizes retries over overdue cards without consuming an extra review slot', () => {
    const events = items.map(item => makeEvent(item.id, item.id, 3, earlier));
    const queue = () => buildDailyQueue(items, replayEvents(events), 'recognition',
      { dailyReviewLimit: 2 }, now);
    events.push(makeEvent('again', items[0].id, 1, now.toISOString()));
    assert.deepEqual(queue().queue, items.slice(0, 2));
    events.push(makeEvent('good', items[0].id, 3, now.toISOString()));
    assert.deepEqual(queue().queue, [items[1]]);
    assert.equal(queue().completedToday, 1);
    assert.equal(buildDailyQueue(items, replayEvents(events), 'writing', {}, now).completedToday, 0);
  });

  it('shows intervals consistent with the actual saved schedule', () => {
    const first = createInitialCardState(items[0].id, 'recognition');
    const later = scheduleCard(first, makeEvent('first', items[0].id, 3, earlier));
    for (const card of [first, later]) {
      for (const rating of [1, 2, 3, 4] as const) {
        const scheduled = scheduleCard(card, makeEvent('test', card.itemId, rating, now.toISOString()));
        const delay = Date.parse(scheduled.dueAt) - now.getTime();
        assert.equal(reviewIntervalHours(card, rating, now) * 3600000, delay);
      }
    }
    assert.deepEqual(([1, 2, 3, 4] as const).map(r => reviewIntervalHours(first, r, now)), [0, 12, 72, 384]);
  });
});
