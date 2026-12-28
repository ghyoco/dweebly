import { replayEvents } from '../engine/fsrs';
import type { ReviewEvent } from '../engine/types';
import {
  mergeWithDefaults,
  validateReviewEvent,
  type ExportBackup,
  type UserSettings,
} from './types';

export const MAX_BACKUP_BYTES = 10 * 1024 * 1024;
export const MAX_BACKUP_EVENTS = 100_000;

function byteLengthUtf8(text: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text).byteLength;
  }
  return text.length * 2;
}

export function serializeBackup(settings: UserSettings, events: ReviewEvent[]): string {
  const redactedSettings: UserSettings = {
    ...settings,
    syncUrl: '',
    syncToken: '',
  };
  const payload: ExportBackup = {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    settings: redactedSettings,
    events,
  };
  return JSON.stringify(payload, null, 2);
}

function validateBackupEvents(rawEvents: unknown[]): ReviewEvent[] {
  if (rawEvents.length > MAX_BACKUP_EVENTS) {
    throw new Error(`Backup exceeds maximum of ${MAX_BACKUP_EVENTS} events`);
  }
  const validated: ReviewEvent[] = [];
  for (let i = 0; i < rawEvents.length; i += 1) {
    const ev = validateReviewEvent(rawEvents[i]);
    if (!ev) throw new Error(`Invalid review event at index ${i}`);
    validated.push(ev);
  }
  // Dry-run FSRS replay before storage mutation so corrupt history can never brick startup.
  replayEvents(validated);
  return validated;
}

export function parseAndValidateBackup(
  raw: string,
  currentSettings: UserSettings,
): { events: ReviewEvent[]; settings: UserSettings } {
  if (raw.length > MAX_BACKUP_BYTES || byteLengthUtf8(raw) > MAX_BACKUP_BYTES) {
    throw new Error('Backup JSON exceeds maximum size of 10 MiB');
  }
  const parsed: unknown = JSON.parse(raw);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Backup JSON must be an object');
  }
  const record = parsed as Record<string, unknown>;
  if (record.schemaVersion !== 1) {
    throw new Error('Unsupported backup schemaVersion');
  }
  if (!Array.isArray(record.events)) {
    throw new Error('Backup JSON must contain an events array');
  }
  const events = validateBackupEvents(record.events);
  const partialSettings =
    record.settings && typeof record.settings === 'object' && !Array.isArray(record.settings)
      ? (record.settings as Partial<UserSettings>)
      : null;
  const merged = mergeWithDefaults(partialSettings);
  const settings: UserSettings = {
    ...merged,
    syncUrl: currentSettings.syncUrl,
    syncToken: currentSettings.syncToken,
  };
  return { events, settings };
}
