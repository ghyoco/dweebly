import type { DatasetBundle } from '../storage/types';
import { sentenceRomaji } from './sentenceRomaji';
import type { LearningItem } from './types';

export type WritingMode = 'mixed' | 'word' | 'sentence';

export interface SentencePrompt {
  item: LearningItem;
  kind: 'sentence';
  sentence: string;
  sentenceRomaji: string;
}

export type WritingPrompt = SentencePrompt | { kind: 'word'; item: LearningItem };

// The bundled readings omit the apostrophe separating ん from a following vowel.
const readingHints: Readonly<Record<string, string>> = { げんいん: "gen'in", はんえい: "han'ei" };

function clarifyReading(item: LearningItem): LearningItem {
  const romaji = readingHints[item.reading];
  return romaji ? { ...item, romaji } : item;
}

function blankSentence(item: LearningItem): SentencePrompt[] {
  const { surface, reading, exampleJp, exampleEn, exampleReading } = item;
  const romaji = sentenceRomaji[surface];
  // Inflected or repeated words can move the blank or give the answer away.
  if (!romaji || !exampleEn) return [];
  if (exampleJp?.split(surface).length !== 2 || exampleReading?.split(reading).length !== 2) return [];
  return [{
    item,
    kind: 'sentence',
    sentence: exampleJp.replace(surface, '___'),
    sentenceRomaji: romaji,
  }];
}

export function createWritingDeck({ items, strokes }: DatasetBundle) {
  const words = items.filter((item) =>
    item.jlpt && item.surface && [...item.surface].every((c) => strokes[c]?.paths.length),
  ).map(clarifyReading);
  const deck = {
    word: words.map((item): WritingPrompt => ({ item, kind: 'word' })),
    sentence: words.flatMap(blankSentence),
  };

  return (mode: WritingMode, previous?: WritingPrompt): WritingPrompt => {
    const kind = mode === 'mixed' ? (Math.random() < 0.5 ? 'word' : 'sentence') : mode;
    const pool = deck[kind];
    if (!pool.length) throw new Error(`No writable ${kind} prompts in dataset`);
    const choices = pool.length > 1 && previous
      ? pool.filter(({ item }) => item.surface !== previous.item.surface)
      : pool;
    return choices[Math.floor(Math.random() * choices.length)];
  };
}
