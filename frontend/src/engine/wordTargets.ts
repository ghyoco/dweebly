import type { LearningItem } from './types';

export function getWritingTargets(
  item: LearningItem,
  masteredChars: ReadonlySet<string>,
  writeFullWord: boolean,
): string[] {
  if (item.phase === 'hiragana' || item.phase === 'katakana') {
    return item.targetChars.length > 0 ? [...item.targetChars] : [...item.allChars];
  }
  if (writeFullWord) {
    return item.allChars.length > 0 ? [...item.allChars] : [...item.targetChars];
  }
  if (item.targetChars.length > 0) {
    return [...item.targetChars];
  }
  const unmastered = item.allChars.filter((char) => !masteredChars.has(char));
  return unmastered.length > 0 ? unmastered : [...item.allChars];
}
