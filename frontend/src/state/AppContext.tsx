import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Platform, useColorScheme } from 'react-native';
import {
  buildDailyQueue,
  cardKey,
  computeStreak,
  localDay,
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

function useStudyClock(): [number, React.Dispatch<React.SetStateAction<number>>] {
  const [clockMs, setClockMs] = useState(() => Date.now());

  useEffect(() => {
    const midnight = new Date();
    midnight.setHours(24, 0, 0, 0);
    const timer = setTimeout(() => setClockMs(Date.now()), midnight.getTime() - Date.now());
    const listener = AppState.addEventListener('change', (state) => {
      if (state === 'active') setClockMs(Date.now());
    });
    return () => {
      clearTimeout(timer);
      listener.remove();
    };
  }, [clockMs]);

  return [clockMs, setClockMs];
}

function countReviewsToday(events: readonly ReviewEvent[], mode: ReviewMode, now: Date): number {
  const today = localDay(now);
  const seen = new Set<string>();
  for (const ev of events) {
    if (ev.mode !== mode || ev.skippedKnown) continue;
    const ms = Date.parse(ev.reviewedAt);
    if (Number.isFinite(ms) && localDay(new Date(ms)) === today) {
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

function syncWebTheme(palette: ThemePalette): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.style.backgroundColor = palette.bg;
  if (document.body) {
    document.body.style.backgroundColor = palette.bg;
  }
  root.style.colorScheme = palette.mode;
  root.style.setProperty('--focus-ring', palette.borderFocus);

  const metas = document.querySelectorAll('meta[name="theme-color"]');
  if (metas.length === 0 && document.head) {
    const meta = document.createElement('meta');
    meta.setAttribute('name', 'theme-color');
    meta.setAttribute('content', palette.bg);
    document.head.appendChild(meta);
    return;
  }
  metas.forEach((meta) => meta.setAttribute('content', palette.bg));
}

export function AppProvider({ children }: { children: React.ReactNode }): React.JSX.Element {
  const systemScheme = useColorScheme();
  const dataset = useMemo(() => getBundledDataset(), []);
  const [ready, setReady] = useState(false);
  const [settings, setSettings] = useState<UserSettings>(() => buildDefaultSettings());
  const settingsRef = useRef<UserSettings>(settings);
  const [events, setEvents] = useState<ReviewEvent[]>([]);
  const [clockMs, setClockMs] = useStudyClock();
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
          setSyncMessage(loadedSettings.lastSyncedAt ? 'Synced' : 'Sync now');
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
    () => resolvePalette(settings.theme, systemScheme, settings.lightScene, settings.darkScene),
    [settings.darkScene, settings.lightScene, settings.theme, systemScheme],
  );

  const prevPaletteIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const root = document.documentElement;
    const isSwitch = prevPaletteIdRef.current !== null && prevPaletteIdRef.current !== palette.id;
    prevPaletteIdRef.current = palette.id;
    let raf1 = 0;
    let raf2 = 0;

    if (isSwitch) root.classList.add('shinkai-theme-switching');
    syncWebTheme(palette);
    if (isSwitch && typeof window !== 'undefined') {
      raf1 = window.requestAnimationFrame(() => {
        raf2 = window.requestAnimationFrame(() => {
          root.classList.remove('shinkai-theme-switching');
        });
      });
    }
    return () => {
      if (raf1 && typeof window !== 'undefined') window.cancelAnimationFrame(raf1);
      if (raf2 && typeof window !== 'undefined') window.cancelAnimationFrame(raf2);
      root.classList.remove('shinkai-theme-switching');
    };
  }, [palette]);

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
    [settings.deviceId, setClockMs],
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
    [settings.deviceId, setClockMs],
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
    [cardStates, dataset.items, settings.deviceId, setClockMs],
  );

  const updateSettings = useCallback(async (patch: Partial<UserSettings>): Promise<UserSettings> => {
    const next: UserSettings = { ...settingsRef.current, ...patch };
    settingsRef.current = next;
    await storageAdapter.saveSettings(next);
    setSettings(next);
    if ('syncUrl' in patch) {
      if (next.syncUrl.trim()) {
        setSyncState('idle');
        setSyncMessage('Sync now');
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
      setSyncMessage('Syncing…');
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
    [setClockMs],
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
    [setClockMs],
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
