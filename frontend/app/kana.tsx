import React, { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import {
  ArrowRight, BookOpen, ChevronRight, Columns2, Grid2X2, RotateCcw, Timer, Volume2, type LucideIcon,
} from 'lucide-react-native';
import { speakJapanese, stopSpeech } from '../src/audio/speech';
import { KanaCue } from '../src/components/KanaCue';
import { KanaScriptTabs } from '../src/components/KanaScriptTabs';
import { PracticeSession } from '../src/components/PracticeSession';
import { practiceItems } from '../src/engine/practice';
import { ShinkaiPressable as Button } from '../src/components/ShinkaiPressable';
import { KumihimoCordBar } from '../src/components/ShinkaiMotifs';
import { mnemonicFor, type KanaScript } from '../src/engine/kana';
import { kanaPlan, kanaRound, type KanaMode, type KanaPlan, type KanaRound } from '../src/engine/kanaPractice';
import type { LearningItem } from '../src/engine';
import { useApp } from '../src/state/AppContext';
import { cardShadowStyle, FONTS } from '../src/theme/tokens';

type Launch = (mode: KanaMode) => void;

function Header({ script }: { script: KanaScript }) {
  const { palette: p } = useApp();
  const router = useRouter();
  const { width } = useWindowDimensions();
  return (
    <>
      <View style={[s.row, s.wrap]}>
        <Text accessibilityRole="header" style={[s.title, { color: p.ink }, width < 360 && { fontSize: 22 }]}>Kana practice</Text>
        <Button style={s.row} onPress={() => router.navigate({ pathname: '/kana-table', params: { script } })}>
          <Grid2X2 color={p.primary} size={17} />
          <Text style={[s.label, { color: p.primary }]}>Kana table</Text>
        </Button>
      </View>
      <KanaScriptTabs script={script} />
    </>
  );
}

function MemoryRow({ item }: { item: LearningItem }) {
  const { palette: p } = useApp();
  const [failed, setFailed] = useState(false);
  const narrow = useWindowDimensions().width < 430;
  const { surface, romaji } = item;
  const listen = async () => setFailed(!(await speakJapanese(surface)).ok);
  return (
    <Button onPress={listen} style={[s.row, s.memoryRow, { borderColor: p.border }]}
      accessibilityLabel={`Listen to ${surface}, ${romaji}. ${mnemonicFor(surface)}`}>
      <View style={s.stack}>
        <Text lang="ja" style={[s.glyph, { color: p.ink }]}>{surface}</Text>
        {narrow && <Text style={[s.sound, { color: p.primary }]}>{romaji}</Text>}
      </View>
      <View style={s.flex}>
        {!narrow && <Text style={[s.sound, { color: p.primary }]}>{romaji}</Text>}
        <Text style={[s.copy, { color: p.inkMuted }]}>{mnemonicFor(surface)}</Text>
        {failed && <Text accessibilityRole="alert" style={[s.copy, { color: p.danger }]}>Audio unavailable</Text>}
      </View>
      <View style={narrow ? s.stack : s.row}>
        <KanaCue glyph={surface} size={narrow ? 33 : 42} color={p.primary} />
        <Volume2 color={p.inkMuted} size={18} />
      </View>
    </Button>
  );
}

function Lesson({ plan, start, comparing }: { plan: KanaPlan; start: Launch; comparing: boolean }) {
  const { palette: p } = useApp();
  const items = comparing ? plan.pairs : plan.fresh;
  const complete = !items.length;
  const heading = comparing ? 'Compare the shapes' : complete ? 'All kana studied' : 'Next lesson';
  return (
    <View style={[s.panel, { backgroundColor: p.surface }, cardShadowStyle(p)]}>
      <Text accessibilityRole="header" style={[s.heading, { color: p.ink }]}>{heading}</Text>
      <Text style={[s.copy, { color: p.inkMuted }]}>
        {complete ? 'Keep practicing with a shuffled review.' : 'Tap a kana to listen. Then match it to its reading.'}
      </Text>
      {items.map(item => <MemoryRow key={item.id} item={item} />)}
      <Button style={[s.cta, { backgroundColor: p.primary }]}
        onPress={() => start(complete ? 'review' : comparing ? 'pairs' : 'lesson')}>
        <Text style={[s.label, { color: p.primaryInk }]}>{complete ? 'Start review' : 'Start quiz'}</Text>
        <ArrowRight size={18} color={p.primaryInk} />
      </Button>
    </View>
  );
}

function Progress({ plan }: { plan: KanaPlan }) {
  const { palette: p } = useApp();
  const { studied, progress, basicCount } = plan;
  const marked = basicCount === 46;
  const count = marked ? studied.length - basicCount : basicCount;
  const total = marked ? plan.symbols.length - 46 : 46;
  return (
    <>
      <View style={[s.row, s.wrap]}>
        <Text accessibilityRole="header" style={[s.heading, { color: p.ink }]}>Progress</Text>
        <Text style={[s.label, { color: p.primary }]}>
          {count} / {total} {marked ? 'marked' : 'basic'} kana studied
        </Text>
      </View>
      <KumihimoCordBar progress={count / total} palette={p} height={7} accessibilityLabel="Kana studied" />
      {!!progress.count && <Text style={[s.label, { color: p.ink }]}>
        {progress.accuracy}% recalled  ·  {(progress.averageMs / 1000).toFixed(1)}s per answer
      </Text>}
      <Text style={[s.copy, { color: p.inkMuted }]}>Matching answers count toward daily missions.</Text>
    </>
  );
}

function Drill({ title, note, Icon, press, disabled }: {
  title: string; note: string; Icon: LucideIcon; press: () => void; disabled?: boolean;
}) {
  const { palette: p } = useApp();
  const color = disabled ? p.inkSubtle : p.primary;
  return (
    <Button disabled={disabled} onPress={press} style={[s.row, s.drill, { borderColor: p.border }]}>
      <View style={[s.icon, { backgroundColor: disabled ? p.bg : p.primarySoft }]}>
        <Icon size={21} color={color} />
      </View>
      <View style={s.flex}>
        <Text style={[s.label, { color: disabled ? p.inkMuted : p.ink }]}>{title}</Text>
        <Text style={[s.copy, { color: p.inkMuted }]}>{note}</Text>
      </View>
      {!disabled && <ChevronRight size={18} color={p.primary} />}
    </Button>
  );
}

function Drills({ plan, start, compare, comparing }: {
  plan: KanaPlan; start: Launch; compare: () => void; comparing: boolean;
}) {
  const { palette: p } = useApp();
  const { studied, due, topPair, words, goalMs } = plan;
  const locked = !studied.length;
  const review = due.length ? `${due.length} due now` : 'Practice missed and slow kana first';
  const compareNote = topPair ? `${topPair[0]} mixed up ${topPair[1]}×` : 'Spot differences between similar kana';
  return (
    <View style={[s.panel, { backgroundColor: p.surface }, cardShadowStyle(p)]}>
      <Progress plan={plan} />
      <Drill title="Review" Icon={RotateCcw} disabled={locked} press={() => start('review')}
        note={locked ? 'Take a quiz to schedule reviews' : review} />
      <Drill title={comparing ? 'Back to lesson' : 'Lookalikes'} Icon={Columns2} press={compare}
        note={comparing ? 'Continue learning new kana' : compareNote} />
      <Drill title="Speed round" Icon={Timer} disabled={locked} press={() => start('speed')}
        note={locked ? 'Practice with kana you’ve studied' : `Aim for ${goalMs / 1000}s per answer`} />
      <Drill title="Read words" Icon={BookOpen} disabled={!words.length} press={() => start('words')}
        note={words.length ? `${words.length} available` : 'Unlock words by recalling their kana'} />
    </View>
  );
}

function LessonRound({ round, close }: { round: KanaRound; close: () => void }) {
  const { dataset } = useApp();
  const titles = { lesson: 'Recall quiz', review: 'Review', pairs: 'Lookalikes', speed: 'Speed round', words: 'Read words' };
  const items = practiceItems(dataset.items);
  const cards = round.cards.map(card => ({
    item: 'id' in card ? card : items.find(i => i.id === 'word:' + card.surface)!,
    mode: 'recognition' as const,
  }));
  return <PracticeSession cards={cards} title={titles[round.mode]} goalMs={round.goalMs}
    onClose={close} />;
}

function KanaPractice({ script }: { script: KanaScript }) {
  const { dataset, cardStates, events, settings } = useApp();
  const [round, setRound] = useState<KanaRound>();
  const [comparing, setComparing] = useState(false);
  const { width } = useWindowDimensions();
  const [now, setNow] = useState(Date.now);
  useFocusEffect(useCallback(() => { setNow(Date.now()); return stopSpeech; }, []));
  if (round) return <LessonRound round={round} close={() => { setNow(Date.now()); setRound(undefined); }} />;
  const plan = kanaPlan(dataset.items, script, cardStates, events, settings.kanaMixups, now);
  const start = (mode: KanaMode) => {
    stopSpeech();
    setRound(kanaRound(plan, mode));
  };
  return (
    <ScrollView key={String(comparing)} contentContainerStyle={[s.page, width < 600 && { padding: 14 }]}>
      <Header script={script} />
      <View style={[s.columns, width < 850 && { flexDirection: 'column' }]}>
        <View style={width >= 850 && { flex: 1.25 }}>
          <Lesson plan={plan} start={start} comparing={comparing} />
        </View>
        <View style={width >= 850 && s.flex}>
          <Drills plan={plan} start={start} compare={() => setComparing(!comparing)} comparing={comparing} />
        </View>
      </View>
    </ScrollView>
  );
}

export default function KanaScreen() {
  const { script } = useLocalSearchParams();
  const active = script === 'katakana' ? 'katakana' : 'hiragana';
  return <KanaPractice key={active} script={active} />;
}

const s = StyleSheet.create({
  page: { width: '100%', maxWidth: 1060, alignSelf: 'center', padding: 26, gap: 16 },
  title: { fontSize: 26, fontFamily: FONTS.serifBold },
  heading: { fontSize: 21, fontFamily: FONTS.serifBold },
  row: { flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 44 },
  stack: { alignItems: 'center', gap: 3 },
  wrap: { flexWrap: 'wrap', justifyContent: 'space-between', gap: 2 },
  label: { fontFamily: FONTS.sansBold, fontSize: 16 },
  copy: { fontFamily: FONTS.sansMedium, fontSize: 14, lineHeight: 20 },
  columns: { flexDirection: 'row', gap: 18 },
  panel: { gap: 9, borderRadius: 24, padding: 19 },
  flex: { flex: 1, minWidth: 0 },
  memoryRow: { paddingTop: 7, borderTopWidth: 1, minHeight: 66 },
  glyph: { fontFamily: FONTS.jpSemiBold, fontSize: 42, minWidth: 48, textAlign: 'center' },
  sound: { fontFamily: FONTS.sansBold, fontSize: 18 },
  cta: { minHeight: 50, borderRadius: 15, flexDirection: 'row', gap: 9, justifyContent: 'center',
    alignItems: 'center', marginTop: 5 },
  drill: { paddingTop: 10, borderTopWidth: 1, minHeight: 77, gap: 13 },
  icon: { height: 43, width: 43, borderRadius: 15, justifyContent: 'center', alignItems: 'center' },
});
