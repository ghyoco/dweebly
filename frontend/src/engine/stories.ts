import { buildQuizDistractors, localDay } from './fsrs';
import type { LearningItem, PhaseId } from './types';

export interface Story {
  title: string;
  phase: PhaseId;
  lines: LearningItem[];
}

export function collectStories(items: readonly LearningItem[]): Story[] {
  const stories = new Map<string, Story>();
  for (const item of items) {
    if (!item.story) continue;
    const story = stories.get(item.story) ?? { title: item.story, phase: item.phase, lines: [] };
    story.lines.push(item);
    stories.set(item.story, story);
  }
  return [...stories.values()];
}

export function dailyStory(
  items: readonly LearningItem[],
  phase: PhaseId,
  date = new Date(),
): Story {
  const level = phase === 'hiragana' || phase === 'katakana' ? 'n5' : phase;
  const stories = collectStories(items).filter((story) => story.phase === level);
  if (!stories.length) throw new Error(`Missing stories for ${level}`);
  return stories[localDay(date) % stories.length];
}

export function storyChoices(target: LearningItem, items: readonly LearningItem[]): LearningItem[] {
  const pool = items.filter((item) => item.phase === target.phase && item.story);
  const choices = buildQuizDistractors(target, pool, 3);
  choices.splice(Math.floor(Math.random() * (choices.length + 1)), 0, target);
  return choices;
}
