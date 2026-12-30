import React from 'react';
import { Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { ArrowRight, Infinity as Unlimited, Sparkles } from 'lucide-react-native';
import { useApp } from '../state/AppContext';
import { cardShadowStyle, FONTS } from '../theme/tokens';
import { scenes } from './Scenery';
import { ShinkaiPressable } from './ShinkaiPressable';

function NextSteps({ words }: { words: boolean }) {
  const { palette, wordsQueue, writingQueue } = useApp();
  const remaining = words ? writingQueue.queue.length : wordsQueue.queue.length;
  const router = useRouter();
  return (
    <View style={styles.actions}>
      {!words && (
        <ShinkaiPressable onPress={() => router.navigate('/unlimited')}
          style={[styles.action, { backgroundColor: palette.primarySoft }]}>
          <Unlimited size={20} color={palette.primary} />
          <Text style={[styles.label, { color: palette.primary }]}>Unlimited writing</Text>
        </ShinkaiPressable>
      )}
      <ShinkaiPressable onPress={() => router.navigate('/extra')}
        style={[styles.action, { backgroundColor: palette.primary }]}>
        <Sparkles size={18} color={palette.primaryInk} />
        <Text style={[styles.label, { color: palette.primaryInk }]}>Play a story quiz</Text>
      </ShinkaiPressable>
      {remaining > 0 && (
        <ShinkaiPressable onPress={() => router.navigate(words ? '/write' : '/words')}
          style={[styles.action, { backgroundColor: palette.primarySoft }]}>
          <Text style={[styles.label, { color: palette.primary }]}>
            {words ? 'Practice writing' : 'Study words'} ({remaining})
          </Text>
          <ArrowRight size={17} color={palette.primary} />
        </ShinkaiPressable>
      )}
      <ShinkaiPressable onPress={() => router.navigate('/library')} style={styles.action}>
        <Text style={[styles.label, { color: palette.inkMuted }]}>Browse library</Text>
      </ShinkaiPressable>
    </View>
  );
}

type Round = { count: number; onClose: () => void; closeLabel?: string; onRepeat?: () => void };

function RoundActions({ round }: { round: Round }) {
  const { palette } = useApp();
  return (
    <View style={styles.actions}>
      {round.onRepeat && <ShinkaiPressable onPress={round.onRepeat}
        style={[styles.action, { backgroundColor: palette.primary }]}>
        <Text style={[styles.label, { color: palette.primaryInk }]}>Another round</Text>
      </ShinkaiPressable>}
      <ShinkaiPressable onPress={round.onClose} style={styles.action}>
        <Text style={[styles.label, { color: palette.primary }]}>{round.closeLabel ?? 'Back to practice'}</Text>
      </ShinkaiPressable>
    </View>
  );
}

export function PracticeRecap({ activity, round }: { activity: 'words' | 'writing'; round?: Round }) {
  const { palette, todayStats, streak } = useApp();
  const words = activity === 'words';
  const count = round?.count ?? (words ? todayStats.wordsDone : todayStats.writingDone);
  return (
    <ScrollView role="main" contentContainerStyle={styles.page}>
      <View style={[styles.postcard, { backgroundColor: palette.surface }, cardShadowStyle(palette)]}>
        <Image source={scenes[activity]} style={styles.art} />
        <View style={styles.copy}>
          <Text lang="ja" style={[styles.greeting, { color: palette.primary }]}>おつかれさま</Text>
          <Text accessibilityRole="header" style={[styles.title, { color: palette.ink }]}>
            {round ? 'Writing round complete' : `Today’s ${activity} complete`}
          </Text>
          <Text style={[styles.text, { color: palette.inkMuted }]}>
            {count} {count === 1 ? 'card' : 'cards'} practiced · {streak.current} day streak
          </Text>
          {round ? <RoundActions round={round} /> : <NextSteps words={words} />}
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', padding: 20 },
  postcard: { width: '100%', maxWidth: 510, borderRadius: 22, overflow: 'hidden' },
  art: { width: '100%', height: 170 },
  copy: { alignItems: 'center', padding: 22, gap: 5 },
  greeting: { fontFamily: FONTS.serifSemiBold, fontSize: 20 },
  title: { fontFamily: FONTS.serifBold, fontSize: 24, textAlign: 'center' },
  text: { fontFamily: FONTS.sansMedium, fontSize: 16, textAlign: 'center' },
  actions: { gap: 8, marginTop: 14, width: '100%' },
  action: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 47, borderRadius: 24 },
  label: { fontFamily: FONTS.sansBold, fontSize: 16 },
});
