export type ScriptType = 'hiragana' | 'katakana' | 'kanji' | 'vocab';
export type PhaseId = 'hiragana' | 'katakana' | 'n5' | 'n4' | 'n3' | 'n2' | 'n1';
export type ReviewMode = 'recognition' | 'speaking' | 'listening' | 'writing';
export type Rating = 1 | 2 | 3 | 4;

export interface LearningItem {
  id: string;
  script: ScriptType;
  phase: PhaseId;
  orderIndex: number;
  surface: string;
  reading: string;
  romaji: string;
  meaning: string;
  jlpt?: 5 | 4 | 3 | 2 | 1;
  exampleJp?: string;
  exampleReading?: string;
  exampleEn?: string;
  story?: string;
  targetChars: string[];
  allChars: string[];
}

export interface CharacterStrokes {
  char: string;
  unicodeHex: string;
  strokeCount: number;
  viewBox: number;
  paths: string[];
}

export interface WebDatasetBundle {
  version: string;
  generatedAt: string;
  items: LearningItem[];
  strokes: Record<string, CharacterStrokes>;
}

export interface ReviewEvent {
  eventId: string;
  itemId: string;
  mode: ReviewMode;
  rating: Rating;
  durationMs: number;
  reviewedAt: string;
  deviceId: string;
  skippedKnown?: boolean;
}

export interface StoredReviewEvent extends ReviewEvent {
  seq: number;
}
