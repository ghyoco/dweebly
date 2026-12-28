export type {
  ScriptType,
  PhaseId,
  ReviewMode,
  Rating,
  LearningItem,
  CharacterStrokes,
  ReviewEvent,
  Point2D,
  InkPoint,
} from './types';

export type { BoundingBox, ParsedStroke } from './svgPath';
export {
  parseSvgPath,
  resamplePolyline,
  polylineLength,
  computeBounds,
  samplePathAtProgress,
  slicePathByProgress,
} from './svgPath';

export type { StrokeMatchReason, StrokeMatchResult, PriorStrokePair, MatchOptions } from './strokeMatcher';
export { evaluateStroke, shouldShowProgressiveHint } from './strokeMatcher';

export type { BrushOptions } from './brushInk';
export { buildBrushOutline, outlineToSvgPath } from './brushInk';

export type {
  CardStatus,
  CardState,
  DailyConfig,
  PhaseProgress,
  DailyQueue,
  StreakStats,
} from './fsrs';
export {
  PHASE_ORDER,
  FSRS5_DEFAULT_WEIGHTS,
  cardKey,
  createInitialCardState,
  scheduleCard,
  reviewIntervalHours,
  replayEvents,
  computePhaseProgress,
  buildDailyQueue,
  buildQuizDistractors,
  computeStreak,
  localDay,
} from './fsrs';

export { getWritingTargets } from './wordTargets';

export type { FuriganaSegment, SentenceFurigana } from './furigana';
export { buildWordFurigana, buildSentenceFurigana } from './furigana';

export type {
  WritingMode,
  WritingScript,
  SentencePrompt,
  WordPrompt,
  WritingPrompt,
} from './writingPrompts';
export { createWritingDeck, canAnswerInHiragana, getAnswerChars } from './writingPrompts';
