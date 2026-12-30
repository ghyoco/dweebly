import type { LearningItem, PhaseId, Rating, ReviewEvent, ReviewMode } from './types';

export type CardStatus = 'new' | 'learning' | 'review' | 'relearning';

export interface CardState {
  itemId: string;
  mode: ReviewMode;
  stability: number;
  difficulty: number;
  reps: number;
  lapses: number;
  state: CardStatus;
  dueAt: string;
  lastReviewedAt: string | null;
  lastRating: Rating | null;
  firstReviewedAt: string | null;
  knownSkipped: boolean;
}

export interface DailyConfig {
  dailyNewLimit?: number;
  dailyReviewLimit?: number;
  phaseUnlockThreshold?: number;
}

export interface PhaseProgress {
  phase: PhaseId;
  total: number;
  progressed: number;
  ratio: number;
  unlocked: boolean;
}

export interface DailyQueue {
  activePhase: PhaseId;
  unlockedPhases: PhaseId[];
  phaseProgress: PhaseProgress[];
  dueReviews: LearningItem[];
  newItems: LearningItem[];
  queue: LearningItem[];
  totalDueCount: number;
  completedToday: number;
  remainingNewToday: number;
  remainingReviewsToday: number;
}

export interface StreakStats {
  current: number;
  longest: number;
  reviewedToday: boolean;
}

export const PHASE_ORDER: readonly PhaseId[] = [
  'hiragana',
  'katakana',
  'n5',
  'n4',
  'n3',
  'n2',
  'n1',
];

// Official FSRS-5 default parameter vector (w[0..18]).
export const FSRS5_DEFAULT_WEIGHTS: readonly number[] = [
  0.40255, 1.18385, 3.173, 15.69105, 7.1949, 0.5345, 1.4604, 0.0046, 1.54575, 0.1192,
  1.01925, 1.9395, 0.11, 0.29605, 2.2698, 0.2315, 2.9898, 0.51655, 0.6621,
];

const FSRS_FACTOR = 19 / 81;
const FSRS_DECAY = -0.5;
const REQUEST_RETENTION = 0.9;
const MAX_INTERVAL_DAYS = 36500;
const MS_PER_MINUTE = 60_000;
const MS_PER_DAY = 86_400_000;

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function initialDifficulty(rating: Rating, w: readonly number[]): number {
  return clamp(w[4] - Math.exp(w[5] * (rating - 1)) + 1, 1, 10);
}

function nextDifficulty(d: number, rating: Rating, w: readonly number[]): number {
  const delta = -w[6] * (rating - 3);
  const damped = d + (delta * (10 - d)) / 9;
  return clamp(w[7] * initialDifficulty(4, w) + (1 - w[7]) * damped, 1, 10);
}

function retrievability(elapsedDays: number, stability: number): number {
  const safeS = Math.max(stability, 0.01);
  return Math.pow(1 + (FSRS_FACTOR * Math.max(0, elapsedDays)) / safeS, FSRS_DECAY);
}

function nextIntervalDays(stability: number): number {
  const raw = (stability / FSRS_FACTOR) * (Math.pow(REQUEST_RETENTION, 1 / FSRS_DECAY) - 1);
  return clamp(Math.round(raw), 1, MAX_INTERVAL_DAYS);
}

function forgetStability(s: number, d: number, r: number, w: readonly number[]): number {
  const raw = w[11] * Math.pow(d, -w[12]) * (Math.pow(s + 1, w[13]) - 1) * Math.exp(w[14] * (1 - r));
  return Math.max(0.01, Math.min(s, raw));
}

function nextStability(
  card: CardState,
  rating: Rating,
  elapsedDays: number,
  w: readonly number[],
): number {
  if (card.state === 'new' || card.reps === 0) return Math.max(0.01, w[rating - 1]);
  if (elapsedDays < 1) {
    return Math.max(0.01, card.stability * Math.exp(w[17] * (rating - 3 + w[18])));
  }
  const r = retrievability(elapsedDays, card.stability);
  if (rating === 1) return forgetStability(card.stability, card.difficulty, r, w);
  const hardPenalty = rating === 2 ? w[15] : 1;
  const easyBonus = rating === 4 ? w[16] : 1;
  const growth =
    Math.exp(w[8]) *
    (11 - card.difficulty) *
    Math.pow(card.stability, -w[9]) *
    (Math.exp(w[10] * (1 - r)) - 1) *
    hardPenalty *
    easyBonus;
  return Math.max(0.01, card.stability * (1 + growth));
}

function nextStateAndDue(
  prevState: CardStatus,
  rating: Rating,
  stability: number,
  reviewedMs: number,
): { state: CardStatus; dueAt: string } {
  if (rating === 1) {
    const state: CardStatus = prevState === 'review' || prevState === 'relearning' ? 'relearning' : 'learning';
    return { state, dueAt: new Date(reviewedMs).toISOString() };
  }
  if (rating === 2 && prevState !== 'review') {
    return { state: 'learning', dueAt: new Date(reviewedMs + 12 * 60 * MS_PER_MINUTE).toISOString() };
  }
  const days = nextIntervalDays(stability);
  return { state: 'review', dueAt: new Date(reviewedMs + days * MS_PER_DAY).toISOString() };
}

export function cardKey(itemId: string, mode: ReviewMode): string {
  return `${itemId}:${mode}`;
}

export function createInitialCardState(itemId: string, mode: ReviewMode): CardState {
  return {
    itemId,
    mode,
    stability: 0,
    difficulty: 0,
    reps: 0,
    lapses: 0,
    state: 'new',
    dueAt: new Date(0).toISOString(),
    lastReviewedAt: null,
    lastRating: null,
    firstReviewedAt: null,
    knownSkipped: false,
  };
}

function scheduleKnownSkip(
  card: CardState,
  event: ReviewEvent,
  reviewedMs: number,
  weights: readonly number[],
): CardState {
  return {
    ...card,
    stability: Math.max(card.stability, 180),
    difficulty: card.difficulty || initialDifficulty(4, weights),
    reps: Math.max(card.reps, 1),
    state: 'review',
    dueAt: new Date(reviewedMs + 180 * MS_PER_DAY).toISOString(),
    lastReviewedAt: event.reviewedAt,
    lastRating: event.rating,
    firstReviewedAt: card.firstReviewedAt ?? event.reviewedAt,
    knownSkipped: true,
  };
}

function reviewTiming(card: CardState, rating: Rating, reviewedMs: number, weights: readonly number[]) {
  const elapsedDays = card.lastReviewedAt
    ? Math.max(0, (reviewedMs - Date.parse(card.lastReviewedAt)) / MS_PER_DAY)
    : 0;
  const stability = nextStability(card, rating, elapsedDays, weights);
  return { stability, ...nextStateAndDue(card.state, rating, stability, reviewedMs) };
}

export function reviewIntervalHours(card: CardState, rating: Rating, now: Date): number {
  const ms = now.getTime();
  const { dueAt } = reviewTiming(card, rating, ms, FSRS5_DEFAULT_WEIGHTS);
  return (Date.parse(dueAt) - ms) / (60 * MS_PER_MINUTE);
}

export function scheduleCard(
  card: CardState,
  event: ReviewEvent,
  weights: readonly number[] = FSRS5_DEFAULT_WEIGHTS,
): CardState {
  const reviewedMs = Date.parse(event.reviewedAt);
  if (!Number.isFinite(reviewedMs)) throw new Error(`Invalid reviewedAt timestamp: "${event.reviewedAt}"`);
  if (event.skippedKnown) return scheduleKnownSkip(card, event, reviewedMs, weights);

  const { stability, state, dueAt } = reviewTiming(card, event.rating, reviewedMs, weights);
  const isNew = card.state === 'new' || card.reps === 0;
  const difficulty = isNew ? initialDifficulty(event.rating, weights) : nextDifficulty(card.difficulty, event.rating, weights);
  return {
    ...card,
    stability: Number(stability.toFixed(4)),
    difficulty: Number(difficulty.toFixed(4)),
    reps: card.reps + 1,
    lapses: card.lapses + (card.state === 'review' && event.rating === 1 ? 1 : 0),
    state,
    dueAt,
    lastReviewedAt: event.reviewedAt,
    lastRating: event.rating,
    firstReviewedAt: card.firstReviewedAt ?? event.reviewedAt,
    knownSkipped: false,
  };
}

function compareEvents(a: ReviewEvent, b: ReviewEvent): number {
  const ta = Date.parse(a.reviewedAt);
  const tb = Date.parse(b.reviewedAt);
  if (ta !== tb) return ta - tb;
  if (a.reviewedAt !== b.reviewedAt) return a.reviewedAt < b.reviewedAt ? -1 : 1;
  if (a.eventId === b.eventId) return 0;
  return a.eventId < b.eventId ? -1 : 1;
}

export function replayEvents(events: readonly ReviewEvent[]): Map<string, CardState> {
  const unique = new Map<string, ReviewEvent>();
  for (const event of events) {
    if (!unique.has(event.eventId)) unique.set(event.eventId, event);
  }
  const sorted = [...unique.values()].sort(compareEvents);
  const states = new Map<string, CardState>();
  for (const event of sorted) {
    const key = cardKey(event.itemId, event.mode);
    const prev = states.get(key) ?? createInitialCardState(event.itemId, event.mode);
    states.set(key, scheduleCard(prev, event));
  }
  return states;
}

// Compare local calendar dates as integers so a 23- or 25-hour day still counts once.
export function localDay(date: Date): number {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / MS_PER_DAY;
}

function phaseIndex(phase: PhaseId): number {
  return PHASE_ORDER.indexOf(phase);
}

function compareItems(a: LearningItem, b: LearningItem): number {
  const pa = phaseIndex(a.phase);
  const pb = phaseIndex(b.phase);
  return pa !== pb ? pa - pb : a.orderIndex - b.orderIndex;
}

export function computePhaseProgress(
  items: readonly LearningItem[],
  states: ReadonlyMap<string, CardState>,
  mode: ReviewMode,
  unlockThreshold = 0.85,
): PhaseProgress[] {
  const result: PhaseProgress[] = [];
  let canUnlockNext = true;
  for (const phase of PHASE_ORDER) {
    const phaseItems = items.filter((item) => item.phase === phase);
    let progressed = 0;
    let core = 0;
    let coreSeen = 0;
    for (const item of phaseItems) {
      const st = states.get(cardKey(item.id, mode));
      const seen = Boolean(st && (st.knownSkipped || st.reps > 0));
      if (seen) progressed++;
      // Bonus words count toward completion without moving existing unlock thresholds.
      if (!item.story) {
        core++;
        if (seen) coreSeen++;
      }
    }
    const total = phaseItems.length;
    const ratio = total > 0 ? progressed / total : 1;
    const unlocked = canUnlockNext;
    result.push({ phase, total, progressed, ratio, unlocked });
    if (core > 0 && coreSeen / core < unlockThreshold) {
      canUnlockNext = false;
    }
  }
  return result;
}

function countTodayUsage(
  items: readonly LearningItem[],
  states: ReadonlyMap<string, CardState>,
  mode: ReviewMode,
  now: Date,
) {
  const today = localDay(now);
  const eligible = new Set(items.map(item => item.id));
  const retries = new Set<string>();
  let introducedToday = 0;
  let reviewSlotsUsed = 0;
  let completedToday = 0;
  for (const st of states.values()) {
    if (st.mode !== mode || st.knownSkipped || !st.lastReviewedAt || !eligible.has(st.itemId)) continue;
    if (localDay(new Date(st.lastReviewedAt)) !== today) continue;
    const isNew = st.firstReviewedAt && localDay(new Date(st.firstReviewedAt)) === today;
    if (isNew) introducedToday++;
    else if (st.lastRating === 1 || Date.parse(st.dueAt) > now.getTime()) reviewSlotsUsed++;
    if (st.lastRating === 1) retries.add(st.itemId);
    else completedToday++;
  }
  return { introducedToday, reviewSlotsUsed, completedToday, retries };
}

function dueItems(
  items: readonly LearningItem[],
  states: ReadonlyMap<string, CardState>,
  mode: ReviewMode,
  retries: ReadonlySet<string>,
  now: Date,
) {
  const due = items.flatMap(item => {
    const card = states.get(cardKey(item.id, mode));
    if (!card || card.knownSkipped || Date.parse(card.dueAt) > now.getTime()) return [];
    return [{ item, time: Date.parse(card.dueAt), retry: retries.has(item.id) }];
  });
  // Retry the most recent miss first, then work through the oldest scheduled reviews.
  return due.sort((a, b) => Number(b.retry) - Number(a.retry)
    || (a.retry ? b.time - a.time : a.time - b.time) || compareItems(a.item, b.item));
}

function findActivePhase(progress: readonly PhaseProgress[]): PhaseId {
  const inProgress = [...progress].reverse().find((p) => p.unlocked && p.total > 0 && p.progressed < p.total);
  if (inProgress) return inProgress.phase;
  const latestPopulated = [...progress].reverse().find((p) => p.unlocked && p.total > 0);
  return (latestPopulated ?? progress[0]).phase;
}

function interleaveStories(items: LearningItem[], progress: readonly PhaseProgress[]): LearningItem[] {
  // Weave one story word into every four new cards, without a backlog blocking later phases.
  const core = items.filter((item) => !item.story);
  const bonus = items.filter((item) => item.story);
  const seen = progress.reduce((sum, phase) => sum + phase.progressed, 0);
  const queue: LearningItem[] = [];
  let nextCore = 0;
  let nextBonus = 0;
  while (nextCore < core.length && nextBonus < bonus.length) {
    const isStoryTurn = (seen + queue.length + 1) % 4 === 0;
    queue.push(isStoryTurn ? bonus[nextBonus++] : core[nextCore++]);
  }
  return [...queue, ...core.slice(nextCore), ...bonus.slice(nextBonus)];
}

export function buildDailyQueue(
  items: readonly LearningItem[],
  states: ReadonlyMap<string, CardState>,
  mode: ReviewMode,
  config: DailyConfig = {},
  now: Date = new Date(),
): DailyQueue {
  const phaseProgress = computePhaseProgress(items, states, mode, config.phaseUnlockThreshold ?? 0.85);
  const unlockedSet = new Set(phaseProgress.filter((p) => p.unlocked).map((p) => p.phase));
  const { introducedToday, reviewSlotsUsed, completedToday, retries } = countTodayUsage(items, states, mode, now);
  const remainingNewToday = Math.max(0, (config.dailyNewLimit ?? 8) - introducedToday);
  const remainingReviewsToday = Math.max(0, (config.dailyReviewLimit ?? 25) - reviewSlotsUsed);
  const dueCandidates = dueItems(items, states, mode, retries, now);
  const newCandidates = items
    .filter((item) => unlockedSet.has(item.phase) && !states.has(cardKey(item.id, mode)))
    .sort(compareItems);
  // An unfinished card already occupies its original new or review slot.
  const slots = remainingReviewsToday + dueCandidates.filter(c => c.retry).length;
  const dueReviews = dueCandidates.slice(0, slots).map(c => c.item);
  const newItems = interleaveStories(newCandidates, phaseProgress).slice(0, remainingNewToday);
  return {
    activePhase: findActivePhase(phaseProgress),
    unlockedPhases: PHASE_ORDER.filter((p) => unlockedSet.has(p)),
    phaseProgress,
    dueReviews,
    newItems,
    queue: [...dueReviews, ...newItems],
    totalDueCount: dueCandidates.length,
    completedToday,
    remainingNewToday,
    remainingReviewsToday,
  };
}

function stableHash(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function distractorTier(target: LearningItem, candidate: LearningItem): number {
  if (candidate.phase === target.phase && candidate.script === target.script) return 0;
  if (candidate.script === target.script) return 1;
  return candidate.phase === target.phase ? 2 : 3;
}

export function buildQuizDistractors(
  target: LearningItem,
  pool: readonly LearningItem[],
  count = 3,
): LearningItem[] {
  if (count <= 0) return [];
  const candidates = pool
    .filter((item) => item.id !== target.id && item.surface !== target.surface)
    .sort(
      (a, b) =>
        distractorTier(target, a) - distractorTier(target, b) ||
        stableHash(`${target.id}:${a.id}`) - stableHash(`${target.id}:${b.id}`),
    );
  const picked: LearningItem[] = [];
  const seenIds = new Set<string>([target.id]);
  const seenMeanings = new Set<string>([target.meaning.toLowerCase()]);
  for (const item of candidates) {
    const meaningKey = item.meaning.toLowerCase();
    if (seenIds.has(item.id) || seenMeanings.has(meaningKey)) continue;
    seenIds.add(item.id);
    seenMeanings.add(meaningKey);
    picked.push(item);
    if (picked.length >= count) break;
  }
  return picked;
}

export function computeStreak(events: readonly ReviewEvent[], now: Date = new Date()): StreakStats {
  const dayKeys = new Set<number>();
  for (const event of events) {
    if (event.skippedKnown) continue;
    const ms = Date.parse(event.reviewedAt);
    if (Number.isFinite(ms)) dayKeys.add(localDay(new Date(ms)));
  }
  if (dayKeys.size === 0) {
    return { current: 0, longest: 0, reviewedToday: false };
  }
  const todayNum = localDay(now);
  const sortedDays = [...dayKeys].sort((a, b) => a - b);
  const reviewedToday = dayKeys.has(todayNum);

  let longest = 1;
  let run = 1;
  for (let i = 1; i < sortedDays.length; i += 1) {
    run = sortedDays[i] === sortedDays[i - 1] + 1 ? run + 1 : 1;
    if (run > longest) longest = run;
  }
  let current = 0;
  let cursor = reviewedToday ? todayNum : todayNum - 1;
  while (dayKeys.has(cursor)) {
    current += 1;
    cursor -= 1;
  }
  return { current, longest, reviewedToday };
}
