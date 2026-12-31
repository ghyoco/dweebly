import { cardKey, localDay, type CardState, type DailyQueue } from './fsrs';
import { isKana, writable, type PracticeCard, type ScriptFilter } from './practice';
import type { CharacterStrokes, LearningItem, ReviewEvent, ReviewMode } from './types';

export const skills = ['recognition', 'listening', 'writing', 'speaking'] as const;
export const missionLabels = {
  recognition: 'Reading', listening: 'Listening', writing: 'Writing', speaking: 'Speaking', mistakes: 'Past mistakes', vocabulary: 'Vocabulary',
};
export const focusNames = {
  reading: 'Reading first', balanced: 'Balanced', writing: 'Writing intensive', custom: 'Custom',
};
export const scripts = { hiragana: 'Hiragana', katakana: 'Katakana', mixed: 'Mixed scripts' };
export type MissionId = keyof typeof missionLabels;
export type Focus = keyof typeof focusNames;
export type DailyPlan = Record<MissionId, number> & { script: ScriptFilter; focus: Focus };
export type Mission = { id: MissionId; done: number; total: number; cards: PracticeCard[] };
type States = ReadonlyMap<string, CardState>;
type History = { events: ReviewEvent[]; states: States; now: Date };
type Input = History & {
  items: LearningItem[]; strokes: Record<string, CharacterStrokes>; plan: DailyPlan;
};

export function preset(focus: Exclude<Focus, 'custom'>, total: number) {
  const shares = { reading: [70, 30, 0], balanced: [40, 30, 30], writing: [25, 25, 50] };
  const fractions = shares[focus].map(value => total * value / 100);
  const count = fractions.map(Math.floor);
  const order = fractions.map((n, i) => ({ i, fraction: n - count[i] })).sort((a, b) => b.fraction - a.fraction);
  const remainder = total - count.reduce((sum, n) => sum + n, 0);
  for (const { i } of order.slice(0, remainder)) count[i]++;
  return { focus, recognition: count[0], listening: count[1], writing: count[2], speaking: 0 };
}

export const firstPlan: DailyPlan = { ...preset('reading', 10), mistakes: 5, vocabulary: 5, script: 'hiragana' };

function needsIntroduction(item: LearningItem, mode: ReviewMode, states: States) {
  // Writing already demonstrates each stroke. Other lessons share their introduction across skills.
  return mode !== 'writing' && !skills.some(skill => states.has(cardKey(item.id, skill)));
}

export function legacyMission(id: 'recognition' | 'writing', queue: DailyQueue, states: States): Mission {
  const cards = queue.queue.map(item => ({ item, mode: id, introduce: needsIntroduction(item, id, states) }));
  const done = queue.completedToday;
  return { id, cards, done, total: done + cards.length };
}

// Assign yesterday's outstanding mistakes before today's reviews. Fixing a mistake cannot move that slot mid-round.
function dailyHistory({ events, now }: History) {
  const today = localDay(now);
  const done = new Set<string>();
  const previous = new Map<string, ReviewEvent>();
  for (const event of events) {
    const date = localDay(new Date(event.reviewedAt));
    const key = cardKey(event.itemId, event.mode);
    if (date === today && !event.skippedKnown && event.rating > 1) done.add(key);
    if (date >= today) continue;
    const last = previous.get(key);
    const time = last && Date.parse(event.reviewedAt) - Date.parse(last.reviewedAt);
    if (!last || (time ?? 0) > 0 || (time === 0 && last.eventId < event.eventId)) previous.set(key, event);
  }
  const misses = [...previous.values()].filter(e => !e.skippedKnown && e.rating === 1)
    .sort((a, b) => Date.parse(b.reviewedAt) - Date.parse(a.reviewedAt) || a.eventId.localeCompare(b.eventId));
  return { done, misses, previous };
}

function missedToday(state: CardState | undefined, now: Date) {
  return state?.lastRating === 1 && state.lastReviewedAt && localDay(new Date(state.lastReviewedAt)) === localDay(now);
}

function priority(state: CardState | undefined, now: Date) {
  if (!state) return 2;
  if (state.knownSkipped) return 4;
  if (missedToday(state, now)) return -1;
  if (Date.parse(state.dueAt) <= now.getTime()) return 0;
  return (state.lastRating ?? 4) <= 2 ? 1 : 3;
}

function orderedCards(pool: LearningItem[], mode: ReviewMode, { states, now }: History) {
  const cards = pool.map(item => {
    const state = states.get(cardKey(item.id, mode));
    return { item, state, rank: priority(state, now) };
  });
  return cards.sort((a, b) => a.rank - b.rank || (a.state?.dueAt ?? '').localeCompare(b.state?.dueAt ?? '')
    || a.item.orderIndex - b.item.orderIndex)
    .map(({ item }) => ({ item, mode, introduce: isKana(item) && needsIntroduction(item, mode, states) }));
}

function mission(id: MissionId, limit: number, pool: PracticeCard[], doneKeys: Set<string>): Mission {
  const pending = pool.filter(c => !doneKeys.has(cardKey(c.item.id, c.mode)));
  const total = Math.min(limit, pool.length);
  const done = Math.min(total, pool.length - pending.length);
  return { id, done, total, cards: pending.slice(0, total - done) };
}

function mistakeCards(input: Input, kana: LearningItem[], misses: ReviewEvent[]) {
  const byId = new Map(kana.map(item => [item.id, item]));
  const cards: PracticeCard[] = [];
  for (const { itemId, mode } of misses) {
    if (cards.length === input.plan.mistakes) break;
    const item = byId.get(itemId);
    if (!item || !input.plan[mode] || (mode === 'writing' && !writable(item, input.strokes))) continue;
    cards.push({ item, mode });
  }
  return cards;
}

function eligibleWords({ items, plan }: Input, previous: Map<string, ReviewEvent>) {
  const read = (item: LearningItem) => previous.get(cardKey(item.id, 'recognition'));
  const known = new Set(items.filter(item => isKana(item) && (read(item)?.rating ?? 0) > 1).map(item => item.surface));
  return items.filter(item => item.id.startsWith('word:') && (plan.script === 'mixed' || item.phase === plan.script)
    && (read(item) || item.allChars.every(char => known.has(char))));
}

export function dailyMissions(input: Input): Mission[] {
  const { plan, items, strokes } = input;
  const kana = items.filter(i => isKana(i) && (plan.script === 'mixed' || i.script === plan.script));
  const { done, misses, previous } = dailyHistory(input);
  const mistakes = mistakeCards(input, kana, misses);
  const reserved = new Set(mistakes.map(c => cardKey(c.item.id, c.mode)));
  const missions = skills.map(mode => {
    const pool = kana.filter(i => !reserved.has(cardKey(i.id, mode)) && (mode !== 'writing' || writable(i, strokes)));
    return mission(mode, plan[mode], orderedCards(pool, mode, input), done);
  });
  // Freeze the word pool at local midnight so the target never grows during the session.
  const words = eligibleWords(input, previous);
  missions.push(mission('mistakes', plan.mistakes, mistakes, done));
  missions.push(mission('vocabulary', plan.vocabulary, orderedCards(words, 'recognition', input), done));
  return missions.filter(m => m.total > 0);
}

export type DailyCursor = { attempted: Set<string>; skipAudio: boolean };
export const promptKey = (card: PracticeCard) => cardKey(card.item.id, card.mode);

export function dailyRetries(missions: Mission[], states: States, now: Date) {
  return new Set(missions.flatMap(m => m.cards.map(promptKey)).filter(key => missedToday(states.get(key), now)));
}

export function resumeCursor(missions: Mission[], retryKeys: Set<string>): DailyCursor {
  const cards = missions.flatMap(m => m.cards);
  // Finish untouched prompts first after a reload. Writing's Again rating always restarts immediately.
  const pending = cards.filter(c => c.mode !== 'writing' && retryKeys.has(promptKey(c)));
  const attempted = new Set(pending.length < cards.length ? pending.map(promptKey) : []);
  return { attempted, skipAudio: false };
}

export function dailyBlock(missions: Mission[], cursor: DailyCursor) {
  const { attempted, skipAudio } = cursor;
  const available = missions.map(m => ({
    ...m, cards: m.cards.filter(c => !skipAudio || c.mode !== 'listening'),
  }));
  for (const { id, cards } of available) {
    const fresh = cards.filter(c => !attempted.has(promptKey(c)));
    if (fresh.length) return { id, cards: fresh.slice(0, 5) };
  }
  // The mission list already excludes successful reviews. Only today's pending attempts remain.
  return { retries: available.reduce((sum, m) => sum + m.cards.length, 0) };
}
