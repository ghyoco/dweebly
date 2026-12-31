export type ScriptType = 'hiragana' | 'katakana' | 'kanji' | 'vocab';
export type PhaseId = 'hiragana' | 'katakana' | 'n5' | 'n4' | 'n3' | 'n2' | 'n1';
export type ReviewMode = 'recognition' | 'speaking' | 'listening' | 'writing';
export type Rating = 1 | 2 | 3 | 4; // 1=Again, 2=Hard, 3=Good, 4=Easy

export type Mixup = { pair: string; mode: 'recognition' | 'listening'; id: string };
export type StoredMixup = string | Mixup;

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

export interface Point2D {
  x: number;
  y: number;
}

export interface InkPoint extends Point2D {
  pressure: number;
  timestamp: number;
}
