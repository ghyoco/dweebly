import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useColorScheme } from 'react-native';
import {
  buildDailyQueue,
  cardKey,
  computeStreak,
  replayEvents,
  type CardState,
  type DailyQueue,
  type PhaseId,
  type Rating,
  type ReviewEvent,
  type ReviewMode,
  type StreakStats,
} from '../engine';
import { getBundledDataset } from '../storage/dataset';
import { storageAdapter } from '../storage/storage';
import { syncWithServer, type SyncSummary } from '../storage/syncClient';
import {
  buildDefaultSettings,
  createEventId,
  mergeWithDefaults,
  type DatasetBundle,
  type ExportBackup,
  type UserSettings,
} from '../storage/types';
import type { SyncBannerState } from '../components/SyncBadge';
import { resolvePalette, type ThemePalette } from '../theme/tokens';

export interface TodayStats {
  wordsDone: number;
  wordsTarget: number;
  writingDone: number;
  writingTarget: number;
}

export interface AppContextValue {
  ready: boolean;
  palette: ThemePalette;
  dataset: DatasetBundle;
  settings: UserSettings;
  events: ReviewEvent[];
  cardStates: Map<string, CardState>;
  streak: StreakStats;
  wordsQueue: DailyQueue;
  writingQueue: DailyQueue;
  todayStats: TodayStats;
  masteredChars: Set<string>;
  syncState: SyncBannerState;
  syncMessage: string;
  recordReview: (
    itemId: string,
    mode: ReviewMode,
    rating: Rating,
    durationMs: number,
    skippedKnown?: boolean,
  ) => Promise<void>;
  markItemKnown: (itemId: string) => Promise<void>;
  markPhaseKnown: (phase: PhaseId) => Promise<void>;
  updateSettings: (patch: Partial<UserSettings>) => Promise<UserSettings>;
  syncNow: (
    override?: Partial<Pick<UserSettings, 'syncUrl' | 'syncToken'>>,
  ) => Promise<SyncSummary | null>;
  exportBackupJson: () => string;
  importBackupJson: (raw: string) => Promise<{ count: number; settings: UserSettings }>;
}

const AppContext = createContext<AppContextValue | null>(null);

function utcDayKey(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function countReviewsToday(events: readonly ReviewEvent[], mode: ReviewMode, now: Date): number {
  const today = utcDayKey(now);
  const seen = new Set<string>();
  for (const ev of events) {
    if (ev.mode !== mode || ev.skippedKnown) continue;
    const ms = Date.parse(ev.reviewedAt);
    if (Number.isFinite(ms) && utcDayKey(new Date(ms)) === today) {
      seen.add(ev.itemId);
    }
  }
  return seen.size;
}

function deriveMasteredChars(
  dataset: DatasetBundle,
  states: ReadonlyMap<string, CardState>,
): Set<string> {
  const mastered = new Set<string>();
  for (const item of dataset.items) {
    const st = states.get(cardKey(item.id, 'writing'));
    if (st && (st.knownSkipped || st.state === 'review')) {
      for (const ch of item.targetChars) mastered.add(ch);
    }
  }
  return mastered;
}

export function AppProvider({ children }: { children: React.ReactNode }): React.JSX.Element {
  const systemScheme = useColorScheme();
  const dataset = useMemo(() => getBundledDataset(), []);
  const [ready, setReady] = useState(false);
  const [settings, setSettings] = useState<UserSettings>(() => buildDefaultSettings());
  const settingsRef = useRef<UserSettings>(settings);
  const [events, setEvents] = useState<ReviewEvent[]>([]);
  const [clockMs, setClockMs] = useState<number>(() => Date.now());
  const [syncState, setSyncState] = useState<SyncBannerState>('unconfigured');
  const [syncMessage, setSyncMessage] = useState('Local only');

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        await storageAdapter.init();
        const [loadedSettings, loadedEvents] = await Promise.all([
          storageAdapter.getSettings(),
          storageAdapter.getAllEvents(),
        ]);
        if (!active) return;
        settingsRef.current = loadedSettings;
        setSettings(loadedSettings);
        setEvents(loadedEvents);
        if (loadedSettings.syncUrl.trim()) {
          setSyncState('idle');
          setSyncMessage(loadedSettings.lastSyncedAt ? 'Synced' : 'Tap to sync');
        } else {
          setSyncState('unconfigured');
          setSyncMessage('Local only');
        }
      } catch (err) {
        console.error('[AppContext] Storage init failed:', err);
      } finally {
        if (active) setReady(true);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const palette = useMemo(
    () => resolvePalette(settings.theme, systemScheme),
    [settings.theme, systemScheme],
  );

  const cardStates = useMemo(() => replayEvents(events), [events]);

  const now = useMemo(() => new Date(clockMs), [clockMs]);

  const streak = useMemo(() => computeStreak(events, now), [events, now]);

  const dailyConfig = useMemo(
    () => ({
      dailyNewLimit: settings.dailyNewLimit,
      dailyReviewLimit: settings.dailyReviewLimit,
    }),
    [settings.dailyNewLimit, settings.dailyReviewLimit],
  );

  const wordsQueue = useMemo(
    () => buildDailyQueue(dataset.items, cardStates, 'recognition', dailyConfig, now),
    [cardStates, dailyConfig, dataset.items, now],
  );

  const writingQueue = useMemo(
    () => buildDailyQueue(dataset.items, cardStates, 'writing', dailyConfig, now),
    [cardStates, dailyConfig, dataset.items, now],
  );

  const todayStats = useMemo<TodayStats>(() => {
    const wordsDone = countReviewsToday(events, 'recognition', now);
    const writingDone = countReviewsToday(events, 'writing', now);
    return {
      wordsDone,
      wordsTarget: wordsDone + wordsQueue.queue.length,
      writingDone,
      writingTarget: writingDone + writingQueue.queue.length,
    };
  }, [events, now, wordsQueue.queue.length, writingQueue.queue.length]);

  const masteredChars = useMemo(
    () => deriveMasteredChars(dataset, cardStates),
    [cardStates, dataset],
  );

  const recordReview = useCallback(
    async (
      itemId: string,
      mode: ReviewMode,
      rating: Rating,
      durationMs: number,
      skippedKnown = false,
    ) => {
      const event: ReviewEvent = {
        eventId: createEventId(settings.deviceId),
        itemId,
        mode,
        rating,
        durationMs: Math.max(0, Math.round(durationMs)),
        reviewedAt: new Date().toISOString(),
        deviceId: settings.deviceId,
        skippedKnown,
      };
      await storageAdapter.appendEvent(event);
      setEvents((prev) => [...prev, event]);
      setClockMs(Date.now());
    },
    [settings.deviceId],
  );

  const markItemKnown = useCallback(
    async (itemId: string) => {
      const ts = new Date().toISOString();
      const pair: ReviewEvent[] = (['recognition', 'writing'] as const).map((mode) => ({
        eventId: createEventId(settings.deviceId),
        itemId,
        mode,
        rating: 4,
        durationMs: 0,
        reviewedAt: ts,
        deviceId: settings.deviceId,
        skippedKnown: true,
      }));
      for (const ev of pair) {
        await storageAdapter.appendEvent(ev);
      }
      setEvents((prev) => [...prev, ...pair]);
      setClockMs(Date.now());
    },
    [settings.deviceId],
  );

  const markPhaseKnown = useCallback(
    async (phase: PhaseId) => {
      const ts = new Date().toISOString();
      const batch: ReviewEvent[] = [];
      for (const item of dataset.items) {
        if (item.phase !== phase) continue;
        for (const mode of ['recognition', 'writing'] as const) {
          const st = cardStates.get(cardKey(item.id, mode));
          if (!st || (!st.knownSkipped && st.reps === 0)) {
            batch.push({
              eventId: createEventId(settings.deviceId),
              itemId: item.id,
              mode,
              rating: 4,
              durationMs: 0,
              reviewedAt: ts,
              deviceId: settings.deviceId,
              skippedKnown: true,
            });
          }
        }
      }
      for (const ev of batch) {
        await storageAdapter.appendEvent(ev);
      }
      if (batch.length > 0) {
        setEvents((prev) => [...prev, ...batch]);
        setClockMs(Date.now());
      }
    },
    [cardStates, dataset.items, settings.deviceId],
  );

  const updateSettings = useCallback(async (patch: Partial<UserSettings>): Promise<UserSettings> => {
    const next: UserSettings = { ...settingsRef.current, ...patch };
    settingsRef.current = next;
    await storageAdapter.saveSettings(next);
    setSettings(next);
    if ('syncUrl' in patch) {
      if (next.syncUrl.trim()) {
        setSyncState('idle');
        setSyncMessage('Tap to sync');
      } else {
        setSyncState('unconfigured');
        setSyncMessage('Local only');
      }
    }
    return next;
  }, []);

  const syncNow = useCallback(
    async (
      override?: Partial<Pick<UserSettings, 'syncUrl' | 'syncToken'>>,
    ): Promise<SyncSummary | null> => {
      const current: UserSettings = override
        ? { ...settingsRef.current, ...override }
        : settingsRef.current;
      if (!current.syncUrl.trim()) {
        setSyncState('unconfigured');
        setSyncMessage('Local only');
        return null;
      }
      setSyncState('syncing');
      setSyncMessage('Syncing...');
      try {
        const res = await syncWithServer(storageAdapter, current);
        settingsRef.current = res.updatedSettings;
        setSettings(res.updatedSettings);
        setEvents(res.allEvents);
        setClockMs(Date.now());
        setSyncState('ok');
        setSyncMessage(`+${res.summary.pulled} / ↑${res.summary.pushed}`);
        return res.summary;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Sync failed';
        setSyncState('error');
        setSyncMessage(msg);
        return null;
      }
    },
    [],
  );

  const exportBackupJson = useCallback((): string => {
    const payload: ExportBackup = {
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      settings,
      events,
    };
    return JSON.stringify(payload, null, 2);
  }, [events, settings]);

  const importBackupJson = useCallback(
    async (raw: string): Promise<{ count: number; settings: UserSettings }> => {
      const parsed = JSON.parse(raw) as Partial<ExportBackup>;
      if (!Array.isArray(parsed.events)) {
        throw new Error('Backup JSON must contain an events array');
      }
      const nextSettings = mergeWithDefaults(parsed.settings ?? null);
      settingsRef.current = nextSettings;
      await storageAdapter.replaceAll(parsed.events, nextSettings);
      setSettings(nextSettings);
      setEvents(parsed.events);
      setClockMs(Date.now());
      return { count: parsed.events.length, settings: nextSettings };
    },
    [],
  );

  const value = useMemo<AppContextValue>(
    () => ({
      ready,
      palette,
      dataset,
      settings,
      events,
      cardStates,
      streak,
      wordsQueue,
      writingQueue,
      todayStats,
      masteredChars,
      syncState,
      syncMessage,
      recordReview,
      markItemKnown,
      markPhaseKnown,
      updateSettings,
      syncNow,
      exportBackupJson,
      importBackupJson,
    }),
    [
      cardStates,
      dataset,
      events,
      exportBackupJson,
      importBackupJson,
      markItemKnown,
      markPhaseKnown,
      masteredChars,
      palette,
      ready,
      recordReview,
      settings,
      streak,
      syncMessage,
      syncNow,
      syncState,
      todayStats,
      updateSettings,
      wordsQueue,
      writingQueue,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
