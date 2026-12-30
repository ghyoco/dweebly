import { useMemo } from 'react';
import { dailyMissions, dailyRetries, legacyMission } from '../engine/daily';
import { practiceItems, unlockedWords } from '../engine/practice';
import { useApp } from '../state/AppContext';

export function useDaily() {
  const { settings, dataset, events, cardStates, wordsQueue, writingQueue, studyDate } = useApp();
  const plan = settings.dailyPlan;
  const items = useMemo(() => practiceItems(dataset.items), [dataset.items]);
  const missions = useMemo(() => plan
    ? dailyMissions({ plan, items, events, states: cardStates, strokes: dataset.strokes, now: studyDate })
    : [legacyMission('recognition', wordsQueue, cardStates), legacyMission('writing', writingQueue, cardStates)],
  [plan, items, events, cardStates, dataset.strokes, studyDate, wordsQueue, writingQueue]);
  const total = missions.reduce((sum, m) => sum + m.total, 0);
  const done = missions.reduce((sum, m) => sum + m.done, 0);
  const retryKeys = dailyRetries(missions, cardStates, studyDate);
  const familiar = plan ? unlockedWords(items, plan.script, cardStates).length : 0;
  return { missions, plan, total, done, retries: retryKeys.size, retryKeys, familiar };
}
