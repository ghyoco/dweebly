import { byCard, isWeak } from './accuracy';
import { buildQuizDistractors, cardKey, type CardState } from './fsrs';
import { kanaTables, kanaWords, lookalikesFor, mnemonicFor, type KanaScript } from './kana';
import { gradeKana, shuffled } from './kanaPractice';
import type { CharacterStrokes, LearningItem, Rating, ReviewEvent, ReviewMode, StoredMixup } from './types';

export type PracticeCard = { item: LearningItem; mode: ReviewMode; speaking?: boolean; introduce?: boolean };
export type Attempt = PracticeCard & { ms: number; rating: Rating; answer: string; mistaken?: LearningItem };
export type ScriptFilter = KanaScript | 'mixed';
export type PracticeSet = 'basic' | 'marked' | 'combinations' | 'custom' | 'weak';
export type DrillSkill = ReviewMode | 'speaking';
export function reviewMode(skill: DrillSkill): ReviewMode {
  return skill === 'speaking' ? 'recognition' : skill;
}
export type PracticeMode = DrillSkill | 'learn' | 'pairs' | 'speed' | 'mixed';
type States = ReadonlyMap<string, CardState>;
type Strokes = Readonly<Record<string, CharacterStrokes>>;

export function isKana(item: LearningItem): boolean {
  return item.script === 'hiragana' || item.script === 'katakana';
}

export function practiceItems(items: readonly LearningItem[]): LearningItem[] {
  const extras = (['hiragana', 'katakana'] as const).flatMap(phase => {
    const letters = items.filter(item => item.script === phase && item.orderIndex <= 71);
    const blends = kanaTables(letters, phase).Combinations.flat().flatMap((tile, i): LearningItem[] => {
      if (!tile) return [];
      const { surface, romaji } = tile;
      return [{
        id: 'combo:' + surface, script: phase, phase, orderIndex: 72 + i,
        surface, reading: surface, romaji, meaning: 'Combination • ' + romaji, targetChars: [], allChars: [...surface],
      }];
    });
    const words = kanaWords(letters, phase).map((word, i): LearningItem => ({
      id: 'word:' + word.surface, script: 'vocab', phase, orderIndex: i + 1, ...word,
      targetChars: [], allChars: [...word.surface],
    }));
    return [...blends, ...words];
  });
  const existing = new Set(items.map(item => item.id));
  return [...items, ...extras.filter(item => !existing.has(item.id))];
}

export function practiceHint(item: LearningItem): string {
  if (!isKana(item)) return item.meaning;
  if (item.surface.length === 1) return mnemonicFor(item.surface);
  const [base, small] = item.surface;
  return base + ' and small ' + small + ' blend into one sound, ' + item.romaji + '.';
}

export function writable(item: LearningItem, strokes: Strokes): boolean {
  if (isKana(item) && item.surface.length !== 1) return false;
  return !!item.surface && [...item.surface].every(ch => strokes[ch]?.paths.length);
}

export function unlockedWords(items: LearningItem[], script: ScriptFilter, states: States) {
  const known = new Set(items.filter(i => isKana(i) && (states.get(cardKey(i.id, 'recognition'))?.lastRating ?? 0) > 1)
    .map(i => i.surface));
  return items.filter(i => i.id.startsWith('word:') && (script === 'mixed' || i.phase === script)
    && i.allChars.every(ch => known.has(ch)));
}

export function kanaPool(items: LearningItem[], script: ScriptFilter, group: PracticeSet,
  custom: readonly string[], states: States, skills: readonly ReviewMode[], events: readonly ReviewEvent[] = []): LearningItem[] {
  const kana = items.filter(item => isKana(item) && (script === 'mixed' || item.script === script));
  if (group === 'basic') return kana.filter(item => item.orderIndex <= 46);
  if (group === 'marked') return kana.filter(item => item.orderIndex > 46 && item.orderIndex <= 71);
  if (group === 'combinations') return kana.filter(item => item.orderIndex > 71);
  if (group === 'custom') return kana.filter(item => custom.includes(item.id));
  const totals = byCard(events);
  const weak = kana.flatMap(item => {
    const scores = skills.flatMap(mode => {
      const state = states.get(cardKey(item.id, mode));
      return state?.lastRating && isWeak(state, totals.get(cardKey(item.id, mode))) ? [state.lastRating - state.difficulty / 10] : [];
    });
    return scores.length ? [{ item, score: Math.min(...scores) }] : [];
  });
  return weak.sort((a, b) => a.score - b.score).map(row => row.item);
}

function similar(a: LearningItem, b: LearningItem): boolean {
  const x = a.surface, y = b.surface;
  if (x.length !== y.length || a.script !== b.script) return false;
  if (x.length === 2) return x[0] === y[0] || (x[1] === y[1] && lookalikesFor(x[0]).includes(y[0]));
  if (lookalikesFor(x).includes(y)) return true;
  const [left, mark] = x.normalize('NFD'), [right, other] = y.normalize('NFD');
  return !!mark && mark === other && lookalikesFor(left).includes(right);
}

export function lookalikePairs(pool: LearningItem[], mixups: readonly StoredMixup[] = []) {
  const counts = new Map<string, number>();
  for (const entry of mixups) {
    const pair = typeof entry === 'string' ? entry : entry.pair;
    const key = [...pair].sort().join('');
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const candidates = pool.flatMap((a, i) => pool.slice(i + 1).flatMap(b => {
    const score = counts.get([a.surface, b.surface].sort().join('')) ?? 0;
    return score || similar(a, b) ? [{ a, b, score }] : [];
  }));
  const result = new Set<LearningItem>();
  for (const { a, b } of shuffled(candidates).sort((x, y) => y.score - x.score)) {
    if (result.has(a) || result.has(b)) continue;
    result.add(a).add(b);
    if (result.size === 4) break;
  }
  return [...result];
}

export function studyGroup(pool: LearningItem[], states: States) {
  const unseen = pool.filter(item => !states.has(cardKey(item.id, 'recognition')));
  return unseen.length ? unseen.sort((a, b) => a.orderIndex - b.orderIndex).slice(0, 5) : shuffled(pool).slice(0, 5);
}

export function buildRound(pool: LearningItem[], skills: readonly DrillSkill[], strokes: Strokes): PracticeCard[] {
  const deck = shuffled(pool);
  const writing = deck.filter(item => writable(item, strokes));
  const modes = shuffled(skills.filter(mode => mode !== 'writing' || writing.length > 0));
  if (!deck.length || !modes.length) return [];
  const cards: PracticeCard[] = [];
  const limit = Math.min(10, Math.max(deck.length, modes.length));
  for (let i = 0; cards.length < limit && i < limit * modes.length; i++) {
    const skill = modes[i % modes.length];
    const mode = reviewMode(skill);
    const candidates = mode === 'writing' ? writing : deck;
    const item = candidates.find(other => !cards.some(c => c.item === other))
      ?? candidates.find(other => !cards.some(c => c.item === other && (c.speaking ? 'speaking' : c.mode) === skill));
    if (item) cards.push(skill === 'speaking' ? { item, mode, speaking: true } : { item, mode });
  }
  return cards;
}

function sound(item: LearningItem) {
  return item.romaji.toLowerCase().replace(/wo/g, 'o').replace(/ou/g, 'oo').replace(/ei/g, 'ee');
}

export function listeningChoices(item: LearningItem, items: LearningItem[], peers: LearningItem[], states?: States) {
  const eligible = items.filter(candidate => candidate.phase === item.phase &&
    (isKana(item) ? candidate.script === item.script && item.surface.length === candidate.surface.length &&
      (item.orderIndex <= 46) === (candidate.orderIndex <= 46)
      : !isKana(candidate)));
  const recent = new Set(peers.map(peer => peer.id));
  const score = (other: LearningItem) => {
    const known = states?.has(cardKey(other.id, 'recognition')) || states?.has(cardKey(other.id, 'listening'));
    return Number(recent.has(other.id)) * 4 + Number(!!known) * 2 + Number(isKana(item) && similar(item, other));
  };
  const picks = [item], used = new Set([sound(item)]);
  for (const other of shuffled(eligible).sort((a, b) => score(b) - score(a))) {
    if (used.has(sound(other)) || picks.some(p => p.surface === other.surface)) continue;
    used.add(sound(other));
    picks.push(other);
    if (picks.length === 4) break;
  }
  return shuffled(picks);
}

export function shuffledRecall(cards: PracticeCard[]) {
  const deck = shuffled(cards);
  if (deck.length > 1 && deck.every((card, i) => card === cards[i])) deck.reverse();
  return deck;
}

export function readingChoices(item: LearningItem, items: LearningItem[]) {
  const pool = items.filter(other => other.script === item.script && (
    !isKana(item) || (other.surface.length === item.surface.length && other.romaji !== item.romaji)
  ));
  return shuffled([item, ...buildQuizDistractors(item, pool)]);
}

export function gradePractice(card: PracticeCard, items: LearningItem[], answer: string, ms: number, choice?: LearningItem): Attempt {
  if (card.mode === 'writing') throw new Error('Use the writing rating bar to record a writing review.');
  const { item, mode } = card;
  if (mode === 'recognition') {
    if (choice) {
      const mistaken = choice.id === item.id ? undefined : choice;
      return { ...card, ms, answer: choice.meaning, mistaken, rating: mistaken ? 1 : ms > 5000 * item.surface.length ? 2 : 3 };
    }
    const symbols = isKana(item) ? items.filter(i => i.script === item.script) : [];
    const { correct, mistaken } = gradeKana(item, answer, ms, symbols);
    return { ...card, ms, answer, mistaken, rating: !correct ? 1 : ms > 5000 * item.surface.length ? 2 : 3 };
  }
  const selected = items.find(i => i.id === answer);
  const correct = item.id === answer;
  const rating = !correct ? 1 : ms > 5000 ? 2 : 3;
  return { ...card, ms, rating, answer: selected?.surface ?? '', mistaken: correct ? undefined : selected };
}
