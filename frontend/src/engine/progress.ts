import { byCard, emptyTotals, isWeak, type Totals } from './accuracy';
import { skills } from './daily';
import { cardKey, type CardState } from './fsrs';
import type { LearningItem, ReviewEvent, StoredMixup } from './types';

function measurements(totals: Totals) {
  const { attempts, duration, hits, due } = totals;
  if (!attempts) return undefined;
  return { attempts, hits, accuracy: Math.round(100 * hits / attempts), seconds: (duration / (attempts * 1000)).toFixed(1), due };
}

export function progressBySkill(items: LearningItem[], events: readonly ReviewEvent[],
  states: ReadonlyMap<string, CardState>, now: Date) {
  const all = byCard(events);
  return skills.map(mode => {
    const totals = emptyTotals();
    const cells = new Map<string, ReturnType<typeof measurements>>();
    const weak: string[] = [], due: string[] = [];
    for (const item of items) {
      const key = cardKey(item.id, mode);
      const cell = all.get(key), state = states.get(key);
      if (!cell || !state) continue;
      cell.due = Number(!state.knownSkipped && Date.parse(state.dueAt) <= now.getTime());
      totals.due += cell.due;
      totals.attempts += cell.attempts;
      totals.hits += cell.hits;
      totals.duration += cell.duration;
      cells.set(item.id, measurements(cell));
      if (cell.due) due.push(item.id);
      if (isWeak(state, cell)) weak.push(item.id);
    }
    return { mode, summary: measurements(totals), cells, weak, due };
  });
}

export function frequentMixups(items: LearningItem[], pairs: StoredMixup[] = []) {
  const byGlyph = new Map(items.map(item => [item.surface, item.id]));
  const counts = new Map<string, number>();
  for (const entry of pairs) {
    const pair = typeof entry === 'string' ? entry : entry.pair;
    const mode = typeof entry === 'string' ? 'recognition' : entry.mode;
    const key = [...pair].sort().join('');
    if (byGlyph.has(key[0]) && byGlyph.has(key[1])) counts.set(key + mode, (counts.get(key + mode) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1]).slice(0, 5)
    .map(([key, count]) => {
      const pair = key.slice(0, 2);
      const mode = key.endsWith('listening') ? 'listening' as const : 'recognition' as const;
      return { pair, count, mode, ids: [...pair].map(c => byGlyph.get(c)!) };
    });
}
