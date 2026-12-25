import type { Rating, ReviewEvent, ReviewMode } from './types.ts';

const VALID_MODES = new Set<ReviewMode>(['recognition', 'writing']);
const VALID_RATINGS = new Set<Rating>([1, 2, 3, 4]);

function readStringField(
  obj: Record<string, unknown>,
  primary: string,
  alias: string,
): string | null {
  const value = obj[primary] ?? obj[alias];
  if (typeof value !== 'string' || value.trim().length === 0) return null;
  return value.trim();
}

function readBooleanField(
  obj: Record<string, unknown>,
  primary: string,
  alias: string,
): boolean {
  const value = obj[primary] ?? obj[alias];
  if (typeof value === 'boolean') return value;
  if (value === 1) return true;
  return false;
}

function validateMetaFields(obj: Record<string, unknown>, index: number): {
  mode: ReviewMode;
  rating: Rating;
  durationMs: number;
} {
  const mode = obj.mode as ReviewMode;
  const rating = obj.rating as Rating;
  const durationMs = obj.durationMs ?? obj.duration_ms;
  if (!VALID_MODES.has(mode)) {
    throw new Error(`events[${index}].mode must be "recognition" or "writing"`);
  }
  if (!VALID_RATINGS.has(rating)) {
    throw new Error(`events[${index}].rating must be 1, 2, 3, or 4`);
  }
  if (typeof durationMs !== 'number' || !Number.isFinite(durationMs) || durationMs < 0) {
    throw new Error(`events[${index}].durationMs must be a non-negative finite number`);
  }
  return { mode, rating, durationMs: Math.round(durationMs) };
}

export function parseReviewEvent(input: unknown, index: number): ReviewEvent {
  if (!input || typeof input !== 'object') {
    throw new Error(`events[${index}] must be an object`);
  }
  const obj = input as Record<string, unknown>;
  const eventId = readStringField(obj, 'eventId', 'event_id');
  const itemId = readStringField(obj, 'itemId', 'item_id');
  const reviewedAt = readStringField(obj, 'reviewedAt', 'reviewed_at');
  const deviceId = readStringField(obj, 'deviceId', 'device_id');
  if (!eventId || !itemId || !reviewedAt || !deviceId) {
    throw new Error(`events[${index}] missing required string fields`);
  }
  const { mode, rating, durationMs } = validateMetaFields(obj, index);
  const skippedKnown = readBooleanField(obj, 'skippedKnown', 'skipped_known');
  return { eventId, itemId, mode, rating, durationMs, reviewedAt, deviceId, skippedKnown };
}

export function parsePushPayload(body: unknown): ReviewEvent[] {
  if (!body || typeof body !== 'object') {
    throw new Error('Request body must be a JSON object');
  }
  const events = (body as Record<string, unknown>).events;
  if (!Array.isArray(events)) {
    throw new Error('Request body must contain an "events" array');
  }
  return events.map((entry, idx) => parseReviewEvent(entry, idx));
}

export function parseSinceSeq(raw: string | null): number {
  if (raw === null || raw === '') return 0;
  if (!/^\d+$/.test(raw)) {
    throw new Error('since_seq must be a non-negative integer');
  }
  const value = Number(raw);
  if (!Number.isSafeInteger(value)) {
    throw new Error('since_seq is out of range');
  }
  return value;
}
