import rawBundle from '../../assets/data/japun-web.json';
import type { CharacterStrokes, LearningItem } from '../engine';
import type { DatasetBundle } from './types';

let cachedBundle: DatasetBundle | null = null;
let cachedItemMap: Map<string, LearningItem> | null = null;

export function getBundledDataset(): DatasetBundle {
  if (!cachedBundle) {
    cachedBundle = rawBundle as unknown as DatasetBundle;
  }
  return cachedBundle;
}

export function getItemById(id: string): LearningItem | undefined {
  if (!cachedItemMap) {
    cachedItemMap = new Map(getBundledDataset().items.map((item) => [item.id, item]));
  }
  return cachedItemMap.get(id);
}

export function getCharacterStrokes(char: string): CharacterStrokes | undefined {
  return getBundledDataset().strokes[char];
}
