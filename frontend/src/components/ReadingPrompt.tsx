import React, { useState } from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { buildWordFurigana, type LearningItem } from '../engine';
import { readingPrompt } from '../engine/readingPrompt';
import { useApp } from '../state/AppContext';
import { FONTS } from '../theme/tokens';
import { FuriganaText } from './FuriganaText';
import { ShinkaiPressable as Button } from './ShinkaiPressable';

const questions = {
  kana: 'Which reading matches the underlined kana?',
  sentence: 'What does this sentence mean?',
  word: 'What does this word mean?',
};

type Prompt = ReturnType<typeof readingPrompt>;
type Props = {
  item: LearningItem;
  items: LearningItem[];
  onSelect: (choice: LearningItem, label: string) => void;
};

function Passage({ item, prompt }: { item: LearningItem; prompt: Prompt }) {
  const { palette: p, settings } = useApp();
  const { text, kind } = prompt;
  const size = Math.min(60, Math.max(22, (Math.min(590, useWindowDimensions().width) - 110) / text.length));
  if (kind === 'sentence') return (
    <FuriganaText segments={buildWordFurigana(text, item.exampleReading ?? '')} showFurigana={settings.showFurigana}
      textStyle={{ fontFamily: FONTS.jpSemiBold, fontSize: 25, lineHeight: 38, color: p.ink }}
      furiganaSize={12} furiganaColor={p.inkMuted} />
  );
  const start = text.indexOf(item.surface);
  return (
    <Text lang="ja" style={[s.glyph, { color: p.ink, fontSize: size, lineHeight: size * 1.55 }]}
      accessibilityLabel={kind === 'kana' ? text + ' · ' + item.surface : text}>
      {text.slice(0, start)}
      <Text style={kind === 'kana' && { color: p.primary, textDecorationLine: 'underline' }}>{item.surface}</Text>
      {text.slice(start + item.surface.length)}
    </Text>
  );
}

export function ReadingPrompt({ item, items, onSelect }: Props) {
  const { palette: p } = useApp();
  const [prompt] = useState(() => readingPrompt(item, items));
  const compact = prompt.kind !== 'sentence';
  return (
    <View style={s.stack}>
      <Text style={[s.question, { color: p.ink }]}>{questions[prompt.kind]}</Text>
      <View style={[s.passage, { backgroundColor: p.surfaceAlt }]}>
        <Passage item={item} prompt={prompt} />
      </View>
      <View style={[s.stack, compact && s.grid]}>
        {prompt.choices.map(({ item: choice, label }) => (
          <Button key={choice.id} onPress={() => onSelect(choice, label)}
            style={[s.choice, compact && s.tile, { backgroundColor: p.bg, borderColor: p.borderStrong }]}>
            <Text style={[s.label, compact && s.center, { color: p.ink }]}>{label}</Text>
          </Button>
        ))}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  stack: { gap: 10 },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  question: { textAlign: 'center', fontFamily: FONTS.serifBold, fontSize: 19, lineHeight: 27 },
  passage: { padding: 14, borderRadius: 16, minHeight: 114, justifyContent: 'center' },
  glyph: { textAlign: 'center', fontFamily: FONTS.jpSemiBold },
  choice: { minHeight: 54, borderWidth: 1, borderRadius: 14, padding: 13, justifyContent: 'center' },
  tile: { flexBasis: '45%', flexGrow: 1, minHeight: 64 },
  label: { fontFamily: FONTS.sansMedium, fontSize: 16, lineHeight: 23 },
  center: { textAlign: 'center', fontFamily: FONTS.sansBold, fontSize: 18 },
});
