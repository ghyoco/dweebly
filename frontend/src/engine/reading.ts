import type { LearningItem } from './types';

type Word = Pick<LearningItem, 'surface' | 'reading' | 'romaji'>;

function normalize(text: string): string {
  return text.normalize('NFKC').toLowerCase().replace(/[\s'’]/g, '')
    .replace(/[ァ-ヶ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60));
}

function romanize(text: string): string {
  return text.replace(/shi/g, 'si').replace(/chi/g, 'ti').replace(/tsu/g, 'tu')
    .replace(/fu/g, 'hu').replace(/ji/g, 'zi');
}

function matchesRomaji(word: Word, answer: string): boolean {
  const expected = romanize(normalize(word.romaji));
  const input = romanize(answer).replace(/ū/g, 'uu').replace(/ā/g, 'aa')
    .replace(/ī/g, 'ii').replace(/ē/g, 'ee');
  if (expected === input) return true;
  if (input === 'o' && normalize(word.reading) === 'を') return true;
  if (input === 'di' && normalize(word.reading) === 'ぢ') return true;
  if (input === 'du' && normalize(word.reading) === 'づ') return true;
  // A macron can stand for either おう or おお. Keep unmarked short vowels distinct.
  return input.includes('ō') && input.replace(/o[ou]/g, 'ō') === expected.replace(/o[ou]/g, 'ō');
}

export function needsRomaji(word: Word): boolean {
  return normalize(word.surface) === normalize(word.reading);
}

export function matchesTypedReading(word: Word, value: string): boolean {
  const answer = normalize(value);
  return !!answer && (matchesRomaji(word, answer) || (!needsRomaji(word) && answer === normalize(word.reading)));
}

const spokenNumbers: Record<string, string> = {
  一: '1', 二: '2', 三: '3', 四: '4', 五: '5', 六: '6', 七: '7', 八: '8', 九: '9',
  十: '10', 百: '100', 千: '1000', 万: '10000',
};

// Dictation sometimes writes a standalone sound as a homophone. Never expand these inside words.
const isolatedKana: Readonly<Record<string, string>> = {
  湯: 'ゆ', 手: 'て', 木: 'き', 気: 'き', 目: 'め', 二: 'に', '2': 'に', 利: 'り', 地: 'ち',
};

function phonetic(s: string): string {
  return s.replace(/ぢ/g, 'じ').replace(/づ/g, 'ず').replace(/を/g, 'お');
}

export function matchesSpokenReading(word: Word, value: string): boolean {
  return matchesAnySpokenReading(word, [value]) !== null;
}

export function matchesAnySpokenReading(word: Word, values: readonly string[]): string | null {
  const surface = normalize(word.surface);
  const reading = normalize(word.reading);
  const singleKana = reading.length === 1 && surface === reading;
  let homophone: string | null = null;
  for (const value of values) {
    const text = normalize(value).replace(/[。、,.!?]+$/, '');
    // Dictation often appends a length mark or glottal stop to an isolated kana. Keep written vowels distinct.
    const answer = singleKana ? text.replace(/[ーっ]+$/, '') : text;
    if (!answer) continue;
    if (answer === surface || answer === spokenNumbers[word.surface]) return value;
    if (phonetic(answer) === phonetic(reading) || matchesRomaji(word, answer)) return value;
    // Prefer an explicit kana transcript over a less certain kanji interpretation.
    if (singleKana && isolatedKana[text] === reading) homophone ??= value;
  }
  return homophone;
}
