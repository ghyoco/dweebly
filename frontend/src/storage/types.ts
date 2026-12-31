import type { Mixup, StoredMixup } from '../engine/types';
import { readSelection, type PracticeSelection } from '../engine/selection';
import { firstPlan, focusNames, scripts, type DailyPlan } from '../engine/daily';
import type { CharacterStrokes, LearningItem, Rating, ReviewEvent, ReviewMode } from '../engine';

export type ThemePreference = 'system' | 'light' | 'dark';
export type LightSceneId = 'tenki' | 'kotonoha';
export type DarkSceneId = 'kataware' | 'tokoyo';
export type ShinkaiSceneId = LightSceneId | DarkSceneId;

export interface UserSettings {
  dailyPlan?: DailyPlan;
  savedItems?: string[];
  dailyNewLimit: number;
  dailyReviewLimit: number;
  theme: ThemePreference;
  lightScene: LightSceneId;
  darkScene: DarkSceneId;
  leftHanded: boolean;
  pencilOnly: boolean;
  writeFullWord: boolean;
  writingRepsPerItem: number;
  quizModeDefault: boolean;
  showFurigana: boolean;
  storyScores?: Record<string, number>;
  kanaMixups?: StoredMixup[];
  practiceSelection?: PracticeSelection;
  goalsChangedAt?: number;
  bookmarkChanges?: Record<string, number>;
  syncUrl: string;
  syncToken: string;
  deviceId: string;
  syncVersion?: 3;
  lastSyncedSeq: number;
  lastSyncedAt: string | null;
}

export interface DatasetBundle {
  version: string;
  generatedAt: string;
  items: LearningItem[];
  strokes: Record<string, CharacterStrokes>;
}

export interface ExportBackup {
  schemaVersion: 1;
  exportedAt: string;
  settings: UserSettings;
  events: ReviewEvent[];
}

export interface StorageAdapter {
  init(): Promise<void>;
  getAllEvents(): Promise<ReviewEvent[]>;
  appendEvent(event: ReviewEvent): Promise<void>;
  saveEvents(events: ReviewEvent[]): Promise<number>;
  getUnsyncedEvents(): Promise<ReviewEvent[]>;
  markEventsSynced(eventIds: string[]): Promise<void>;
  getSettings(): Promise<UserSettings>;
  saveSettings(settings: UserSettings): Promise<void>;
  replaceAll(events: ReviewEvent[], settings: UserSettings): Promise<void>;
}

export const MAX_KANA_MIXUPS = 64;
const MAX_EVENT_STR_LEN = 128;
const MAX_DURATION_MS = 86_400_000;
const MIN_REVIEW_MS = 0;
const MAX_REVIEW_MS = 4_102_444_800_000; // 2100-01-01 UTC; avoids FSRS Date overflow
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const EVENT_KEYS = new Set([
  'eventId',
  'itemId',
  'mode',
  'rating',
  'durationMs',
  'reviewedAt',
  'deviceId',
  'skippedKnown',
]);
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

function randomToken(): string {
  const uuid = globalThis.crypto?.randomUUID?.();
  return uuid ? uuid.replace(/-/g, '').slice(0, 12) : Math.random().toString(36).slice(2, 10);
}

export function createDeviceId(): string {
  const ts = Date.now().toString(36);
  return `dev-${ts}-${randomToken()}`;
}

export function createEventId(deviceId: string): string {
  return `${deviceId}-${Date.now()}-${randomToken()}`;
}

export function validateSyncUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) throw new Error('Sync server URL is empty');
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Sync server URL is not a valid URL');
  }
  const isHttps = parsed.protocol === 'https:';
  const isLoopbackHttp = parsed.protocol === 'http:' && LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase());
  if (!isHttps && !isLoopbackHttp) {
    throw new Error('Sync server URL must use https:// (or http:// only for localhost)');
  }
  if (!parsed.hostname) throw new Error('Sync server URL must include a host');
  if (parsed.username || parsed.password) {
    throw new Error('Sync server URL must not contain credentials');
  }
  if (parsed.search || parsed.hash) {
    throw new Error('Sync server URL must not contain query parameters or fragments');
  }
  const cleanPath = parsed.pathname.replace(/\/+$/, '');
  return `${parsed.origin}${cleanPath}`;
}

export function tryValidateSyncUrl(raw: unknown): string {
  if (typeof raw !== 'string' || !raw.trim()) return '';
  try {
    return validateSyncUrl(raw);
  } catch {
    return '';
  }
}

function isBoundedNonEmptyString(value: unknown, maxLen = MAX_EVENT_STR_LEN): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= maxLen;
}

function isValidMode(value: unknown): value is ReviewMode {
  return value === 'recognition' || value === 'speaking' || value === 'listening' || value === 'writing';
}

function isValidRating(value: unknown): value is Rating {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 4;
}

export function validateReviewEvent(raw: unknown): ReviewEvent | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const rec = raw as Record<string, unknown>;
  for (const key of Object.keys(rec)) {
    if (!EVENT_KEYS.has(key)) return null;
  }
  const { eventId, itemId, mode, rating, durationMs, reviewedAt, deviceId, skippedKnown } = rec;
  if (!isBoundedNonEmptyString(eventId) || !isBoundedNonEmptyString(itemId)) return null;
  if (!isBoundedNonEmptyString(deviceId) || !isValidMode(mode) || !isValidRating(rating)) return null;
  if (typeof durationMs !== 'number' || !Number.isFinite(durationMs) || durationMs < 0 || durationMs > MAX_DURATION_MS) {
    return null;
  }
  if (typeof reviewedAt !== 'string' || reviewedAt.length > 64) return null;
  const parsedMs = Date.parse(reviewedAt);
  if (!Number.isFinite(parsedMs) || parsedMs < MIN_REVIEW_MS || parsedMs > MAX_REVIEW_MS) return null;
  if (skippedKnown !== undefined && typeof skippedKnown !== 'boolean') return null;

  return {
    eventId: eventId.trim(),
    itemId: itemId.trim(),
    mode,
    rating,
    durationMs: Math.round(durationMs),
    reviewedAt,
    deviceId: deviceId.trim(),
    skippedKnown: Boolean(skippedKnown),
  };
}

function isThemePreference(value: unknown): value is ThemePreference {
  return value === 'system' || value === 'light' || value === 'dark';
}

function isLightScene(value: unknown): value is LightSceneId {
  return value === 'tenki' || value === 'kotonoha';
}

function isDarkScene(value: unknown): value is DarkSceneId {
  return value === 'kataware' || value === 'tokoyo';
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.round(value)));
}

function sanitizeStoryScores(raw: unknown): Record<string, number> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const clean: Record<string, number> = {};
  let count = 0;
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    if (count >= 500) break;
    if (FORBIDDEN_KEYS.has(key) || key.length === 0 || key.length > MAX_EVENT_STR_LEN) continue;
    if (typeof val === 'number' && Number.isInteger(val) && val >= 0 && val <= 5) {
      clean[key] = val;
      count += 1;
    }
  }
  return count > 0 ? clean : undefined;
}

function readPlan(value: unknown): DailyPlan | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const plan = value as DailyPlan;
  if (typeof plan.focus !== 'string' || !Object.prototype.hasOwnProperty.call(focusNames, plan.focus)) return undefined;
  if (typeof plan.script !== 'string' || !Object.prototype.hasOwnProperty.call(scripts, plan.script)) return undefined;
  return {
    script: plan.script,
    focus: plan.focus,
    recognition: clampInt(plan.recognition, 0, 100, 0),
    speaking: clampInt(plan.speaking, 0, 100, 0),
    listening: clampInt(plan.listening, 0, 100, 0),
    writing: clampInt(plan.writing, 0, 100, 0),
    mistakes: clampInt(plan.mistakes, 0, 100, 0),
    vocabulary: clampInt(plan.vocabulary, 0, 100, 0),
  };
}

export function buildDefaultSettings(): UserSettings {
  return {
    dailyPlan: firstPlan,
    dailyNewLimit: 8,
    dailyReviewLimit: 25,
    theme: 'system',
    lightScene: 'tenki',
    darkScene: 'kataware',
    leftHanded: false,
    pencilOnly: false,
    writeFullWord: false,
    writingRepsPerItem: 5,
    quizModeDefault: false,
    showFurigana: true,
    syncUrl: '',
    syncToken: '',
    deviceId: createDeviceId(),
    syncVersion: 3,
    lastSyncedSeq: 0,
    lastSyncedAt: null,
  };
}

export function mergeWithDefaults(partial: Partial<UserSettings> | null): UserSettings {
  const defaults = buildDefaultSettings();
  if (!partial || typeof partial !== 'object' || Array.isArray(partial)) return defaults;
  const raw = partial as Record<string, unknown>;
  const storyScores = sanitizeStoryScores(raw.storyScores);
  const kanaMixups = readMixups(raw.kanaMixups);
  const lastSyncedSeq =
    typeof raw.lastSyncedSeq === 'number' && Number.isSafeInteger(raw.lastSyncedSeq) && raw.lastSyncedSeq >= 0
      ? raw.lastSyncedSeq
      : defaults.lastSyncedSeq;
  const lastSyncedAt =
    typeof raw.lastSyncedAt === 'string' && raw.lastSyncedAt.length <= 64 && Number.isFinite(Date.parse(raw.lastSyncedAt))
      ? raw.lastSyncedAt
      : null;

  return {
    dailyPlan: readPlan(raw.dailyPlan),
    practiceSelection: readSelection(raw.practiceSelection),
    goalsChangedAt: clampInt(raw.goalsChangedAt, 0, MAX_REVIEW_MS, 0),
    bookmarkChanges: readBookmarks(raw.bookmarkChanges),
    savedItems: Array.isArray(raw.savedItems)
      ? [...new Set(raw.savedItems.filter((id): id is string => isBoundedNonEmptyString(id)))].slice(0, 2000)
      : [],
    dailyNewLimit: clampInt(raw.dailyNewLimit, 1, 40, defaults.dailyNewLimit),
    dailyReviewLimit: clampInt(raw.dailyReviewLimit, 5, 150, defaults.dailyReviewLimit),
    theme: isThemePreference(raw.theme) ? raw.theme : defaults.theme,
    lightScene: isLightScene(raw.lightScene) ? raw.lightScene : defaults.lightScene,
    darkScene: isDarkScene(raw.darkScene) ? raw.darkScene : defaults.darkScene,
    leftHanded: typeof raw.leftHanded === 'boolean' ? raw.leftHanded : defaults.leftHanded,
    pencilOnly: typeof raw.pencilOnly === 'boolean' ? raw.pencilOnly : defaults.pencilOnly,
    writeFullWord: typeof raw.writeFullWord === 'boolean' ? raw.writeFullWord : defaults.writeFullWord,
    writingRepsPerItem: clampInt(raw.writingRepsPerItem, 1, 10, defaults.writingRepsPerItem),
    quizModeDefault: typeof raw.quizModeDefault === 'boolean' ? raw.quizModeDefault : defaults.quizModeDefault,
    showFurigana: typeof raw.showFurigana === 'boolean' ? raw.showFurigana : defaults.showFurigana,
    ...(storyScores ? { storyScores } : {}),
    ...(kanaMixups.length ? { kanaMixups } : {}),
    syncUrl: tryValidateSyncUrl(raw.syncUrl),
    syncToken: typeof raw.syncToken === 'string' && raw.syncToken.length <= 512 ? raw.syncToken.trim() : '',
    deviceId: isBoundedNonEmptyString(raw.deviceId) ? raw.deviceId.trim() : defaults.deviceId,
    // Legacy sync cursors may have passed listening or speaking events hidden from older clients.
    syncVersion: 3,
    lastSyncedSeq: raw.syncVersion === 3 ? lastSyncedSeq : 0,
    lastSyncedAt,
  };
}

export function addMixup(settings: UserSettings, pair: string, skill: ReviewMode) {
  const mode = skill === 'listening' ? 'listening' : 'recognition';
  const entry: Mixup = { pair, mode, id: Date.now() + '-' + randomToken() };
  return { kanaMixups: [...(settings.kanaMixups ?? []), entry].slice(-MAX_KANA_MIXUPS) };
}

function validPair(value: unknown): value is string {
  return typeof value === 'string' && /^(?:[ぁ-ん]{2}|[ァ-ン]{2})$/.test(value) && value[0] !== value[1];
}

function readMixups(raw: unknown): StoredMixup[] {
  if (!Array.isArray(raw)) return [];
  const entries: StoredMixup[] = [];
  for (const value of raw.slice(-MAX_KANA_MIXUPS)) {
    if (validPair(value)) entries.push(value);
    else if (value && typeof value === 'object') {
      const { pair, mode, id } = value;
      if (validPair(pair) && (mode === 'listening' || mode === 'recognition') &&
        typeof id === 'string' && /^[0-9]{13}-[a-zA-Z0-9-]{1,60}$/.test(id)) entries.push({ pair, mode, id });
    }
  }
  return entries;
}

function readBookmarks(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const entries = Object.entries(value).filter(([id, at]) => !FORBIDDEN_KEYS.has(id) &&
    /^[a-zA-Z0-9_-]{1,128}$/.test(id) && Number.isSafeInteger(at) && at !== 0 && Math.abs(at) <= MAX_REVIEW_MS);
  return Object.fromEntries(entries.slice(0, 2000)) as Record<string, number>;
}
