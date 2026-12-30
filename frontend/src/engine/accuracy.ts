import { cardKey, type CardState } from './fsrs';
import type { ReviewEvent } from './types';

export function emptyTotals() {
  return { attempts: 0, hits: 0, duration: 0, due: 0 };
}

export type Totals = ReturnType<typeof emptyTotals>;

export function byCard(events: readonly ReviewEvent[]) {
  const totals = new Map<string, Totals>();
  for (const event of events) {
    if (event.skippedKnown) continue;
    const key = cardKey(event.itemId, event.mode);
    const entry = totals.get(key) ?? emptyTotals();
    entry.attempts++;
    entry.duration += event.durationMs;
    entry.hits += Number(event.rating > 1);
    totals.set(key, entry);
  }
  return totals;
}

export function isWeak(state: CardState, totals?: Totals) {
  return !state.knownSkipped && ((state.lastRating ?? 4) <= 2
    || (!!totals && totals.attempts > 0 && totals.hits / totals.attempts < 0.9));
}
