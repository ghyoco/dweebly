import React, { useState } from 'react';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useReadingOptions } from '../src/components/PracticeReading';
import { PracticeSession } from '../src/components/PracticeSession';
import { ShinkaiPressable as Button } from '../src/components/ShinkaiPressable';
import { useWritingOptions, type WritingOptions } from '../src/components/WritingSession';
import { localDay } from '../src/engine';
import { dailyBlock, missionLabels, promptKey, resumeCursor, type DailyCursor, type Mission } from '../src/engine/daily';
import { shuffled } from '../src/engine/kanaPractice';
import { useDaily } from '../src/hooks/useDaily';
import { useApp } from '../src/state/AppContext';
import { cardShadowStyle, FONTS } from '../src/theme/tokens';

function RetryPrompt({ count, caption, retry, close }: {
  count: number; caption: string; retry: () => void; close: () => void;
}) {
  const { palette: p } = useApp();
  return (
    <ScrollView contentContainerStyle={s.page}>
      <View style={[s.card, { backgroundColor: p.surface }, cardShadowStyle(p)]}>
        <Text style={[s.label, { color: p.primary }]}>{caption}</Text>
        <Text accessibilityRole="header" style={[s.heading, { color: p.ink }]}>
          {count} {count === 1 ? 'item' : 'items'} to retry
        </Text>
        <Text style={[s.copy, { color: p.inkMuted }]}>Review today’s misses now or resume later from Daily.</Text>
        <Button style={[s.button, { backgroundColor: p.primary }]} onPress={retry}>
          <Text style={[s.label, { color: p.primaryInk }]}>Retry missed items</Text>
        </Button>
        <Button style={s.button} onPress={close}>
          <Text style={[s.label, { color: p.primary }]}>Back to Daily</Text>
        </Button>
      </View>
    </ScrollView>
  );
}

type BlockProps = {
  missions: Mission[]; caption: string; cursor: DailyCursor; advance: (cursor: DailyCursor) => void;
  readingOptions: ReturnType<typeof useReadingOptions>; writingOptions: WritingOptions;
};

function GuidedBlock({ missions, caption, cursor, advance, readingOptions, writingOptions }: BlockProps) {
  const router = useRouter();
  // Snapshot only this block. The next block reads the latest saved reviews, including its predecessor's final rating.
  const [block] = useState(() => {
    const next = dailyBlock(missions, cursor);
    return next.cards ? { id: next.id, cards: shuffled(next.cards) } : next;
  });
  const close = () => router.navigate('/');
  if (!block.cards) {
    if (!block.retries) return <Redirect href="/" />;
    return <RetryPrompt count={block.retries} caption={caption} close={close}
      retry={() => advance({ ...cursor, attempted: new Set() })} />;
  }
  const complete = (skipAudio = false) => advance({
    attempted: new Set([...cursor.attempted, ...block.cards.map(promptKey)]),
    skipAudio: skipAudio || cursor.skipAudio,
  });
  return <PracticeSession readingOptions={readingOptions} title={missionLabels[block.id]} cards={block.cards} writingOptions={writingOptions}
    daily={caption} onClose={close} onComplete={complete} />;
}

function GuidedSession({ selected }: { selected?: string }) {
  const readingOptions = useReadingOptions();
  const writingOptions = useWritingOptions();
  const { missions, done, total, retryKeys } = useDaily();
  const choices = missions.filter(m => !selected || m.id === selected);
  const [cursor, setCursor] = useState(() => resumeCursor(choices, retryKeys));
  return <GuidedBlock readingOptions={readingOptions} key={cursor.attempted.size} missions={choices} cursor={cursor}
    caption={`Today · ${done} of ${total} complete`} writingOptions={writingOptions} advance={setCursor} />;
}

export default function DailySession() {
  const { mission, visit } = useLocalSearchParams<{ mission?: string; visit?: string }>();
  const { studyDate } = useApp();
  return <GuidedSession key={[mission, visit, localDay(studyDate)].join('/')} selected={mission} />;
}

const s = StyleSheet.create({
  page: { flexGrow: 1, justifyContent: 'center', padding: 16, maxWidth: 520, width: '100%', alignSelf: 'center' },
  card: { padding: 22, gap: 14, borderRadius: 20 },
  heading: { fontFamily: FONTS.serifBold, fontSize: 24, textAlign: 'center' },
  label: { fontFamily: FONTS.sansBold, fontSize: 16, textAlign: 'center' },
  copy: { fontFamily: FONTS.sansMedium, fontSize: 16, lineHeight: 23, textAlign: 'center' },
  button: { minHeight: 48, borderRadius: 14, justifyContent: 'center' },
});
