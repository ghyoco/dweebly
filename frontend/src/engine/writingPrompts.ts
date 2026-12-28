import type { DatasetBundle } from '../storage/types';
import {
  buildSentenceFurigana,
  buildWordFurigana,
  type FuriganaSegment,
  type SentenceFurigana,
} from './furigana';
import { sentenceRomaji } from './sentenceRomaji';
import type { CharacterStrokes, LearningItem } from './types';

export type WritingMode = 'mixed' | 'word' | 'sentence';
export type WritingScript = 'kanji' | 'hiragana';

export interface SentencePrompt {
  item: LearningItem;
  kind: 'sentence';
  sentence: string;
  sentenceRomaji: string;
  sentenceFurigana: SentenceFurigana;
  answerFurigana: FuriganaSegment[];
}

export interface WordPrompt {
  item: LearningItem;
  kind: 'word';
  answerFurigana: FuriganaSegment[];
}

export type WritingPrompt = SentencePrompt | WordPrompt;

const HIRAGANA_ONLY = /^[\u3041-\u3096][\u3041-\u3096ー]*$/;

// The bundled readings omit the apostrophe separating ん from a following vowel.
const readingHints: Readonly<Record<string, string>> = { げんいん: "gen'in", はんえい: "han'ei" };

function clarifyReading(item: LearningItem): LearningItem {
  const romaji = readingHints[item.reading];
  return romaji ? { ...item, romaji } : item;
}

export function canAnswerInHiragana(
  item: LearningItem,
  strokes: Readonly<Record<string, CharacterStrokes>>,
): boolean {
  const { reading, surface } = item;
  if (!reading) return false;
  if (reading === surface && !HIRAGANA_ONLY.test(reading)) return false;
  return [...reading].every((ch) => Boolean(strokes[ch]?.paths.length));
}

export function getAnswerChars(
  item: LearningItem,
  script: WritingScript,
  strokes: Readonly<Record<string, CharacterStrokes>>,
): string[] {
  if (script === 'hiragana' && canAnswerInHiragana(item, strokes)) {
    return [...item.reading];
  }
  return [...item.surface];
}

function blankSentence(item: LearningItem): SentencePrompt[] {
  const { surface, reading, exampleJp, exampleEn, exampleReading } = item;
  const romaji = sentenceRomaji[surface];
  // Inflected or repeated words can move the blank or give the answer away.
  if (!romaji || !exampleEn) return [];
  if (exampleJp?.split(surface).length !== 2 || exampleReading?.split(reading).length !== 2) return [];
  const sentenceFurigana = buildSentenceFurigana(exampleJp, exampleReading, surface, reading);
  return [{
    item,
    kind: 'sentence',
    sentence: exampleJp.replace(surface, '___'),
    sentenceRomaji: romaji,
    sentenceFurigana,
    answerFurigana: sentenceFurigana.answer,
  }];
}

export function createWritingDeck({ items, strokes }: DatasetBundle) {
  const words = items.filter((item) =>
    item.jlpt && item.surface && [...item.surface].every((c) => strokes[c]?.paths.length),
  ).map(clarifyReading);
  const deck = {
    word: words.map((item): WordPrompt => ({
      item,
      kind: 'word',
      answerFurigana: buildWordFurigana(item.surface, item.reading),
    })),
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
