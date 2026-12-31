import { shuffled } from './kanaPractice';
import { isKana } from './practice';
import { matchesTypedReading } from './reading';
import type { LearningItem } from './types';

// Keep the highlighted sound intact. In シャツ, for example, シ is part of シャ.
const examples: Record<string, string> = {
  び: 'えび', シ: 'シール', ニ: 'テニス', フ: 'ナイフ', ジ: 'ラジオ',
  きゃ: 'きゃく', きゅ: 'きゅうり', きょ: 'きょう', しゃ: 'でんしゃ', しゅ: 'しゅみ', しょ: 'じしょ',
  ちゃ: 'おちゃ', ちゅ: 'ちゅうい', ちょ: 'ちょきん', にゃ: 'にゃんこ', にゅ: 'にゅうがく', にょ: 'にょきにょき',
  ひゃ: 'ひゃく', ひゅ: 'ひゅうひゅう', ひょ: 'ひょう', みゃ: 'みゃく', みゅ: 'みゅうみゅう', みょ: 'みょうじ',
  りゃ: 'りゃく', りゅ: 'りゅう', りょ: 'りょこう', ぎゃ: 'ぎゃく', ぎゅ: 'ぎゅうにく', ぎょ: 'きんぎょ',
  じゃ: 'じゃがいも', じゅ: 'じゅぎょう', じょ: 'じょうず', びゃ: 'さんびゃく', びゅ: 'びゅうびゅう', びょ: 'びょういん',
  ぴゃ: 'ろっぴゃく', ぴゅ: 'ぴゅうぴゅう', ぴょ: 'ぴょんぴょん',
  キャ: 'キャンプ', キュ: 'キューブ', キョ: 'キョロキョロ', シャ: 'シャツ', シュ: 'シューズ', ショ: 'ショップ',
  チャ: 'チャンス', チュ: 'チューブ', チョ: 'チョコ', ニャ: 'ニャー', ニュ: 'ニュース', ニョ: 'ニョッキ',
  ヒャ: 'ヒャクニチソウ', ヒュ: 'ヒューマン', ヒョ: 'ヒョウ', ミャ: 'ミャー', ミュ: 'ミュージック', ミョ: 'ミョウガ',
  リャ: 'リャマ', リュ: 'リュック', リョ: 'リョウリ', ギャ: 'ギャラリー', ギュ: 'フィギュア', ギョ: 'ギョーザ',
  ジャ: 'ジャム', ジュ: 'ジュース', ジョ: 'ジョギング', ビャ: 'ビャクダン', ビュ: 'ビュー', ビョ: 'ビョウイン',
  ピャ: 'ピャーピャー', ピュ: 'ピュア', ピョ: 'ピョンピョン',
};

function readingContext(item: LearningItem) {
  if (isKana(item)) {
    const text = examples[item.surface] ?? item.exampleJp ?? item.surface;
    return { kind: 'kana', text, label: item.romaji } as const;
  }
  if (item.exampleJp && item.exampleEn) return { kind: 'sentence', text: item.exampleJp, label: item.exampleEn } as const;
  return { kind: 'word', text: item.surface, label: item.meaning } as const;
}

export function readingPrompt(item: LearningItem, items: LearningItem[]) {
  const { kind, text, label } = readingContext(item);
  const pool = items.filter(other => other.phase === item.phase && other.surface !== item.surface);
  const choices = [{ item, label }];
  const used = new Set([label.toLowerCase()]);
  for (const other of shuffled(pool)) {
    const alternative = readingContext(other);
    if (alternative.kind !== kind || alternative.text === text) continue;
    if (kind === 'kana' && (other.script !== item.script || other.surface.length !== item.surface.length
      || matchesTypedReading(item, other.romaji) || matchesTypedReading(other, item.romaji))) continue;
    const key = alternative.label.toLowerCase();
    if (used.has(key)) continue;
    used.add(key);
    choices.push({ item: other, label: alternative.label });
    if (choices.length === 4) break;
  }
  return { kind, text, choices: shuffled(choices) };
}
