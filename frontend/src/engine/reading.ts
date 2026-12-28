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

export function matchesSpokenReading(word: Word, value: string): boolean {
  let answer = normalize(value).replace(/[。、,.!?]+$/, '');
  // Dictation/ASR often adds a length mark or glottal stop when a learner says one isolated kana.
  if (word.reading.length === 1 && needsRomaji(word)) answer = answer.replace(/[ーっ]+$/, '');
  if (!answer) return false;
  if (answer === normalize(word.surface) || answer === spokenNumbers[word.surface]) return true;
  const phonetic = (s: string) => s.replace(/ぢ/g, 'じ').replace(/づ/g, 'ず').replace(/を/g, 'お');
  return phonetic(answer) === phonetic(normalize(word.reading)) || matchesRomaji(word, answer);
}

export function matchesAnySpokenReading(word: Word, values: readonly string[]): string | null {
  for (const value of values) {
    if (matchesSpokenReading(word, value)) return value;
  }
  return null;
}
