import type { CharacterStrokes, LearningItem, ReviewEvent } from '../engine';

export type ThemePreference = 'system' | 'light' | 'dark';
export type LightSceneId = 'tenki' | 'kotonoha';
export type DarkSceneId = 'kataware' | 'tokoyo';
export type ShinkaiSceneId = LightSceneId | DarkSceneId;

export interface UserSettings {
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
  storyScores?: Record<string, number>;
  syncUrl: string;
  syncToken: string;
  deviceId: string;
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

export function createDeviceId(): string {
  const rand = Math.random().toString(36).slice(2, 10);
  const ts = Date.now().toString(36);
  return `dev-${ts}-${rand}`;
}

export function createEventId(deviceId: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${deviceId}-${Date.now()}-${rand}`;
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

export function buildDefaultSettings(): UserSettings {
  return {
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
    syncUrl: '',
    syncToken: '',
    deviceId: createDeviceId(),
    lastSyncedSeq: 0,
    lastSyncedAt: null,
  };
}

export function mergeWithDefaults(partial: Partial<UserSettings> | null): UserSettings {
  const defaults = buildDefaultSettings();
  if (!partial) return defaults;
  const rawReps = partial.writingRepsPerItem ?? defaults.writingRepsPerItem;
  const writingRepsPerItem = Math.max(
    1,
    Math.min(10, Number.isFinite(rawReps) ? Math.round(rawReps) : defaults.writingRepsPerItem),
  );
  return {
    ...defaults,
    ...partial,
    theme: isThemePreference(partial.theme) ? partial.theme : defaults.theme,
    lightScene: isLightScene(partial.lightScene) ? partial.lightScene : defaults.lightScene,
    darkScene: isDarkScene(partial.darkScene) ? partial.darkScene : defaults.darkScene,
    writingRepsPerItem,
    deviceId: partial.deviceId || defaults.deviceId,
  };
}
