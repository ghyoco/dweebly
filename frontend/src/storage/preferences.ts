import { mergeWithDefaults, type UserSettings } from './types';

export function patchSettings(current: UserSettings, patch: Partial<UserSettings>, now = Date.now()) {
  const next = { ...current, ...patch };
  if ('dailyPlan' in patch || 'dailyNewLimit' in patch || 'dailyReviewLimit' in patch) {
    next.goalsChangedAt = Math.max(now, (current.goalsChangedAt ?? 0) + 1);
  }
  if (patch.savedItems) {
    const before = new Set(current.savedItems), after = new Set(patch.savedItems);
    const changes = { ...current.bookmarkChanges };
    for (const id of new Set([...before, ...after])) {
      if (before.has(id) === after.has(id)) continue;
      const time = Math.max(now, Math.abs(changes[id] ?? 0) + 1);
      changes[id] = after.has(id) ? time : -time;
    }
    next.bookmarkChanges = changes;
  }
  return next;
}

// Stable identifiers keep imported legacy pairs from multiplying on each sync.
export function sharedPreferences(settings: UserSettings) {
  const { dailyNewLimit, dailyReviewLimit, dailyPlan, goalsChangedAt = 0, savedItems = [], kanaMixups = [] } = settings;
  const bookmarkChanges = { ...settings.bookmarkChanges };
  for (const id of savedItems) bookmarkChanges[id] ??= 1;
  return {
    goalsChangedAt, dailyPlan: dailyPlan ?? null, dailyNewLimit, dailyReviewLimit, bookmarkChanges,
    kanaMixups: kanaMixups.map((entry, index) => typeof entry !== 'string' ? entry : {
      id: ['0000000000000', entry.charCodeAt(0), entry.charCodeAt(1), index].join('-'),
      pair: entry, mode: 'recognition' as const,
    }),
  };
}

export function applyPreferences(settings: UserSettings, value: unknown): UserSettings {
  if (!value || typeof value !== 'object') throw new Error('Invalid study preferences');
  const raw = value as Record<string, unknown>;
  const clean = mergeWithDefaults(raw);
  const { goalsChangedAt, dailyNewLimit, dailyReviewLimit, dailyPlan, bookmarkChanges = {}, kanaMixups = [] } = clean;
  if (raw.goalsChangedAt !== goalsChangedAt || raw.dailyNewLimit !== dailyNewLimit || raw.dailyReviewLimit !== dailyReviewLimit
    || (raw.dailyPlan !== null && !dailyPlan) || !raw.bookmarkChanges || typeof raw.bookmarkChanges !== 'object'
    || Array.isArray(raw.bookmarkChanges) || Object.keys(raw.bookmarkChanges).length !== Object.keys(bookmarkChanges).length
    || !Array.isArray(raw.kanaMixups) || raw.kanaMixups.length !== kanaMixups.length) {
    throw new Error('Invalid study preferences');
  }
  const savedItems = Object.keys(bookmarkChanges).filter(id => bookmarkChanges[id] > 0);
  return { ...settings, goalsChangedAt, dailyNewLimit, dailyReviewLimit, dailyPlan, bookmarkChanges, savedItems, kanaMixups };
}
