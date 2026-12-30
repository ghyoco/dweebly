import { cardKey, type CardState } from './fsrs';
import { kanaWords, lookalikesFor, type KanaScript, type KanaWord } from './kana';
import { matchesTypedReading } from './reading';
import type { LearningItem, Rating, ReviewEvent, StoredMixup } from './types';

export type KanaPrompt = LearningItem | KanaWord;
export type KanaMode = 'lesson' | 'review' | 'pairs' | 'speed' | 'words';
export type KanaRound = { mode: KanaMode; cards: KanaPrompt[]; goalMs?: number };
export type KanaResult = { card: KanaPrompt; answer: string; correct: boolean; ms: number; mistaken?: LearningItem };

export function shuffled<T>(items: readonly T[]): T[] {
  const deck = [...items];
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

function stats(reviews: ReviewEvent[]) {
  const count = reviews.length;
  const hits = reviews.filter(e => e.rating > 1).length;
  const duration = reviews.reduce((sum, e) => sum + e.durationMs, 0);
  return {
    count,
    accuracy: count ? Math.round(100 * hits / count) : 0,
    averageMs: count ? Math.round(duration / count) : 0,
  };
}

export function kanaStats(item: LearningItem, events: readonly ReviewEvent[]) {
  return stats(events.filter(e => e.itemId === item.id && e.mode === 'recognition' && !e.skippedKnown));
}

export function gradeKana(card: KanaPrompt, answer: string, ms: number, symbols: LearningItem[]): KanaResult {
  const correct = matchesTypedReading(card, answer);
  const guesses = !correct && answer && 'id' in card
    ? symbols.filter(item => matchesTypedReading(item, answer))
    : [];
  // A reading such as ji maps to two symbols. Only record unambiguous mistakes.
  return { card, answer, ms, correct, mistaken: guesses.length === 1 ? guesses[0] : undefined };
}

export function kanaRating(result: KanaResult): Rating {
  if (!result.correct) return 1;
  return result.ms > 5000 ? 2 : 3;
}

function frequentPair(mixups: readonly StoredMixup[], byGlyph: Map<string, LearningItem>) {
  const counts = new Map<string, number>();
  for (const entry of mixups) {
    const pair = typeof entry === 'string' ? entry : entry.pair;
    const key = [...pair].sort().join('');
    if (byGlyph.has(key[0]) && byGlyph.has(key[1])) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1])[0];
}

function pairedSymbols(symbols: LearningItem[], states: ReadonlyMap<string, CardState>, mixups: readonly StoredMixup[]) {
  const byGlyph = new Map(symbols.map(item => [item.surface, item]));
  const topPair = frequentPair(mixups, byGlyph);
  const lastReview = (item: LearningItem) => {
    const card = states.get(cardKey(item.id, 'recognition'));
    return card?.lastReviewedAt ? Date.parse(card.lastReviewedAt) : 0;
  };
  const pairs = symbols.flatMap(item => lookalikesFor(item.surface).flatMap(glyph => {
    const other = byGlyph.get(glyph);
    if (!other) return [];
    const a = lastReview(item), b = lastReview(other);
    return [{ glyphs: item.surface + glyph, last: Math.max(a, b), seen: Number(!!a) + Number(!!b) }];
  }));
  // Start with a familiar pair. Rotate the second through less practiced shapes.
  pairs.sort((a, b) => b.seen - a.seen || a.last - b.last);
  const first = topPair?.[0] ?? pairs[0]?.glyphs;
  if (!first) return { pairs: [], topPair };
  const options = [first, ...pairs.sort((a, b) => a.last - b.last).map(pair => pair.glyphs)];
  const selected = new Set<string>();
  for (const pair of options) {
    if (selected.has(pair[0]) || selected.has(pair[1])) continue;
    selected.add(pair[0]).add(pair[1]);
    if (selected.size === 4) break;
  }
  return { pairs: [...selected].map(glyph => byGlyph.get(glyph)!), topPair };
}

export function practiceProgress(symbols: LearningItem[], events: readonly ReviewEvent[]) {
  const ids = new Set(symbols.map(item => item.id));
  const reviews = events.filter(e => e.mode === 'recognition' && !e.skippedKnown && ids.has(e.itemId));
  const progress = stats(reviews);
  reviews.sort((a, b) => Date.parse(a.reviewedAt) - Date.parse(b.reviewedAt));
  const recent = stats(reviews.slice(-10));
  const goalMs = recent.count < 5 || recent.accuracy < 80 || recent.averageMs > 5000 ? 5000
    : recent.accuracy < 95 || recent.averageMs > 2000 ? 2000 : 1000;
  return { progress, goalMs };
}

export function kanaPlan(items: readonly LearningItem[], script: KanaScript, states: ReadonlyMap<string, CardState>,
  events: readonly ReviewEvent[], mixups: readonly StoredMixup[] = [], now = Date.now()) {
  const symbols = items.filter(item => item.script === script).sort((a, b) => a.orderIndex - b.orderIndex);
  const state = (item: LearningItem) => states.get(cardKey(item.id, 'recognition'));
  const studied = symbols.filter(state);
  const known = new Set(studied.filter(item => state(item)!.lastRating !== 1).map(item => item.surface));
  const words = kanaWords(items, script).filter(word => [...word.surface].every(glyph => known.has(glyph)));
  const basics = symbols.filter(item => item.orderIndex <= 46);
  const basicCount = basics.filter(state).length;
  const fresh = symbols.filter(item => !state(item) && (basicCount === basics.length || item.orderIndex <= 46));
  const due = studied.filter(item => !state(item)!.knownSkipped && Date.parse(state(item)!.dueAt) <= now);
  const weak = studied.filter(item => (state(item)!.lastRating ?? 4) <= 2);
  return {
    symbols, studied, fresh: fresh.slice(0, 5), basicCount, due, weak, words,
    ...pairedSymbols(symbols, states, mixups), ...practiceProgress(symbols, events),
  };
}

export type KanaPlan = ReturnType<typeof kanaPlan>;

export function kanaRound(plan: KanaPlan, mode: KanaMode): KanaRound {
  if (mode === 'words') return { mode, cards: shuffled(plan.words).slice(0, 8) };
  if (mode === 'speed') return { mode, cards: shuffled(plan.studied).slice(0, 10), goalMs: plan.goalMs };
  if (mode === 'lesson' || mode === 'pairs') return { mode, cards: shuffled(mode === 'lesson' ? plan.fresh : plan.pairs) };
  const retry = plan.due.filter(item => plan.weak.includes(item));
  const ordered = [...shuffled(retry), ...shuffled(plan.due), ...shuffled(plan.weak), ...shuffled(plan.studied)];
  return { mode, cards: shuffled([...new Set(ordered)].slice(0, 10)) };
}
