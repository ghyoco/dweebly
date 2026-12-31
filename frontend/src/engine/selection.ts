import type { ReviewMode } from './types';
import type { PracticeMode, PracticeSet, ScriptFilter } from './practice';

export type KanaOptions = {
  script: ScriptFilter; group: PracticeSet; mode: PracticeMode; custom: string[]; mixed: ReviewMode[];
};
export type PracticeSelection = KanaOptions & {
  section: 'kana' | 'words';
  level: 'n5' | 'n4' | 'n3' | 'n2' | 'n1';
};

export const defaultSelection: PracticeSelection = {
  section: 'kana', level: 'n5', script: 'hiragana', group: 'basic', mode: 'learn',
  mixed: ['recognition', 'listening', 'writing'], custom: [],
};

export function readSelection(raw: unknown): PracticeSelection | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const value = raw as PracticeSelection;
  if (!['kana', 'words'].includes(value.section) || !['n5', 'n4', 'n3', 'n2', 'n1'].includes(value.level)
    || !['hiragana', 'katakana', 'mixed'].includes(value.script)
    || !['basic', 'marked', 'combinations', 'custom', 'weak'].includes(value.group)
    || !['learn', 'recognition', 'speaking', 'writing', 'listening', 'pairs', 'speed', 'mixed'].includes(value.mode)
    || !Array.isArray(value.custom) || !Array.isArray(value.mixed)) return undefined;
  const custom = value.custom.filter(id => typeof id === 'string' && id.length <= 128).slice(0, 208);
  const mixed = value.mixed.filter(id => ['recognition', 'speaking', 'listening', 'writing'].includes(id));
  const { section, level, script, group, mode } = value;
  return { section, level, script, group, mode, custom: [...new Set(custom)], mixed: [...new Set(mixed)] };
}
