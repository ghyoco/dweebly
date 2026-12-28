import type { LearningItem, PhaseId } from '../src/types.ts';
import { STORIES } from './story-data.ts';
import { JLPT_N5_ROWS } from './jlpt-n5.ts';
import { JLPT_N4_ROWS } from './jlpt-n4.ts';
import { JLPT_N3_ROWS, JLPT_N2_ROWS, JLPT_N1_ROWS } from './jlpt-n3-n1.ts';

export type JlptRow = readonly [
  surface: string,
  reading: string,
  romaji: string,
  meaning: string,
  exampleJp: string,
  exampleReading: string,
  exampleEn: string,
];

const KANJI_CHAR_RE = /^[\u4e00-\u9fff\u3005]$/;
const DRAWABLE_CHAR_RE = /^[\u3041-\u3096\u30a1-\u30fa\u30fc\u3005\u4e00-\u9fff]$/;

function extractChars(surface: string): { targetChars: string[]; allChars: string[] } {
  const allChars = [...surface].filter((ch) => DRAWABLE_CHAR_RE.test(ch));
  const kanjiChars = allChars.filter((ch) => KANJI_CHAR_RE.test(ch));
  const targetChars = kanjiChars.length > 0 ? kanjiChars : allChars;
  return { targetChars, allChars };
}

function toLearningItems(
  rows: readonly JlptRow[],
  level: 5 | 4 | 3 | 2 | 1,
): LearningItem[] {
  const phase = `n${level}` as PhaseId;
  const core = rows.map((row) => ({ row, story: undefined }));
  const bonus = STORIES[level].flatMap(({ title, lines }) => lines.map((row) => ({ row, story: title })));
  return [...core, ...bonus].map(({ row, story }, i) => {
    const [surface, reading, romaji, meaning, exampleJp, exampleReading, exampleEn] = row;
    const { targetChars, allChars } = extractChars(surface);
    const isSingleKanji = allChars.length === 1 && targetChars.length === 1;
    return {
      id: `${phase}-${String(i + 1).padStart(3, '0')}`,
      script: isSingleKanji ? 'kanji' : 'vocab',
      phase,
      orderIndex: i + 1,
      surface,
      reading,
      romaji,
      meaning,
      jlpt: level,
      exampleJp,
      exampleReading,
      exampleEn,
      story,
      targetChars,
      allChars,
    };
  });
}

export function buildJlptItems(): LearningItem[] {
  return [
    ...toLearningItems(JLPT_N5_ROWS, 5),
    ...toLearningItems(JLPT_N4_ROWS, 4),
    ...toLearningItems(JLPT_N3_ROWS, 3),
    ...toLearningItems(JLPT_N2_ROWS, 2),
    ...toLearningItems(JLPT_N1_ROWS, 1),
  ];
}
