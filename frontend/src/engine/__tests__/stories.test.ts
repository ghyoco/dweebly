import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { buildDailyQueue, computeStreak, localDay, replayEvents } from '../fsrs';
import { collectStories, dailyStory, storyChoices } from '../stories';
import type { LearningItem, ReviewEvent } from '../types';

const path = new URL('../../../assets/data/japun-web.json', import.meta.url);
const { items } = JSON.parse(readFileSync(path, 'utf8')) as { items: LearningItem[] };

function review(item: LearningItem, date: Date): ReviewEvent {
  return {
    eventId: item.id, itemId: item.id, mode: 'recognition', rating: 3,
    reviewedAt: date.toISOString(), durationMs: 1234, deviceId: 'test',
  };
}

describe('Story quiz', () => {
  it('offers five distinct lines and unambiguous answers in each story', () => {
    const stories = collectStories(items);
    assert.equal(stories.length, 20);
    for (const story of stories) {
      assert.equal(new Set(story.lines.map((line) => line.id)).size, 5);
      for (const line of story.lines) {
        assert.equal(line.phase, story.phase);
        const choices = storyChoices(line, items);
        assert.equal(choices.length, 4);
        assert.equal(new Set(choices.map((choice) => choice.meaning)).size, 4);
        assert.ok(choices.includes(line));
      }
    }
  });

  it('rotates at midnight in every level and gives kana learners N5 stories', () => {
    const today = new Date(2026, 2, 8, 23, 59);
    const tomorrow = new Date(2026, 2, 9, 0, 0);
    for (const phase of ['hiragana', 'katakana', 'n5', 'n4', 'n3', 'n2', 'n1'] as const) {
      const story = dailyStory(items, phase, today);
      assert.equal(story.phase, phase.startsWith('n') ? phase : 'n5');
      assert.notEqual(story.title, dailyStory(items, phase, tomorrow).title);
    }
  });

  it('keeps N4 unlocked after 85% of core N5 and interleaves extra words', () => {
    const core = items.filter((item) => !item.story);
    const original = core.filter((item) => !item.jlpt || (item.phase === 'n5' && item.orderIndex <= 109));
    const now = new Date(2026, 6, 1);
    const states = replayEvents(original.map((item) => review(item, new Date(2026, 5, 25))));
    const queue = buildDailyQueue(items, states, 'recognition', {}, now);
    assert.equal(queue.activePhase, 'n4');
    assert.equal(queue.newItems.filter((item) => !!item.story).length, 2);
    assert.equal(buildDailyQueue(items, states, 'writing', {}, now).activePhase, 'hiragana');
    assert.deepEqual(queue.unlockedPhases, buildDailyQueue(core, states, 'recognition', {}, now).unlockedPhases);
  });
});

describe('Local calendar', () => {
  it('counts consecutive days even across daylight saving changes', () => {
    for (const [month, day] of [[2, 8], [10, 1]]) {
      const days = [-1, 0, 1].map((delta) => new Date(2026, month, day + delta, 12));
      assert.equal(localDay(days[2]) - localDay(days[0]), 2);
      const events = days.map((date, i) => review(items[i], date));
      assert.deepEqual(computeStreak(events, days[2]), { current: 3, longest: 3, reviewedToday: true });
    }
  });

  it('resets caps at local midnight', () => {
    const before = new Date(2026, 2, 8, 23, 59);
    const after = new Date(2026, 2, 9, 0, 0);
    const events = [review(items[0], before)];
    const states = replayEvents(events);
    assert.equal(buildDailyQueue(items, states, 'recognition', {}, before).remainingNewToday, 7);
    assert.equal(buildDailyQueue(items, states, 'recognition', {}, after).remainingNewToday, 8);
    assert.equal(computeStreak(events, after).reviewedToday, false);
  });
});
