import React from 'react';
import { Image, Platform, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ArrowRight, BookOpen, Brush, Check, ChevronRight, Infinity as Unlimited, Moon, Route, Sparkles, Sun,
} from 'lucide-react-native';
import { Fade, Panorama, scenes } from '../src/components/Scenery';
import { TopBar, pageFrame, skyText } from '../src/components/Navigation';
import { ShinkaiPressable } from '../src/components/ShinkaiPressable';
import { SyncBadge } from '../src/components/SyncBadge';
import { useApp } from '../src/state/AppContext';
import { dailyStory } from '../src/engine/stories';
import type { PhaseProgress } from '../src/engine';
import { cardShadowStyle, FONTS, PHASE_META, SCENERY } from '../src/theme/tokens';

function Welcome() {
  const { width } = useWindowDimensions();
  const { palette, todayStats, events } = useApp();
  const compact = width < 620;
  const Icon = palette.mode === 'dark' ? Moon : Sun;
  const date = new Date().toLocaleDateString('en', {
    weekday: compact ? 'short' : 'long', month: compact ? 'short' : 'long', day: 'numeric',
  });
  const done = todayStats.wordsDone + todayStats.writingDone;
  const total = todayStats.wordsTarget + todayStats.writingTarget;
  const greeting = done >= total ? 'おつかれさま' : events.length ? 'おかえり' : 'ようこそ';
  const english = done >= total ? 'All done for today!' : events.length ? 'Welcome back!' : 'Welcome to Japun!';
  const size = compact ? Math.min(48, width * 0.52 / greeting.length) : Math.min(76, width / 13);
  return (
    <View style={[pageFrame, styles.welcome, compact && styles.tight]}>
      <View style={styles.row}>
        <Icon size={compact ? 17 : 20} color={SCENERY.white} />
        <Text style={[styles.date, compact && styles.dateSmall]}>{date.toUpperCase()}</Text>
      </View>
      <Text accessibilityRole="header" lang="ja" style={[styles.heading, { fontSize: size, lineHeight: size * 1.4 }]}>
        {greeting}
      </Text>
      <Text style={[styles.english, compact && styles.englishSmall]}>{english}</Text>
    </View>
  );
}

function Hero() {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const height = Math.max(width < 620 ? 302 : 360, Math.min(550, Math.round(width * 0.34))) + insets.top;
  return (
    <View style={{ minHeight: height, paddingTop: insets.top, overflow: 'hidden' }}>
      <Panorama height={height} />
      <TopBar current="index" />
      <Welcome />
    </View>
  );
}

type Activity = 'words' | 'writing';

function useActivity(kind: Activity) {
  const { palette, wordsQueue, writingQueue, todayStats } = useApp();
  const reading = kind === 'words';
  const queue = reading ? wordsQueue : writingQueue;
  const done = reading ? todayStats.wordsDone : todayStats.writingDone;
  const target = reading ? todayStats.wordsTarget : todayStats.writingTarget;
  const dark = palette.mode === 'dark';
  const colors = SCENERY[kind];
  return {
    done, target, reading, finished: queue.queue.length === 0,
    title: reading ? 'Daily words' : 'Daily writing',
    due: queue.dueReviews.length, fresh: queue.newItems.length,
    tint: dark ? palette.surface : colors.tint,
    action: dark ? colors.dark : colors.action,
    soft: dark ? palette.surfaceAlt : colors.soft,
    ink: dark ? palette.bg : SCENERY.white,
    Icon: reading ? BookOpen : Brush,
  };
}

type ActivityInfo = ReturnType<typeof useActivity>;

function StudyProgress({ info, compact }: { info: ActivityInfo; compact: boolean }) {
  const { palette } = useApp();
  const { width } = useWindowDimensions();
  const { action, soft, finished, done, target, fresh, due } = info;
  const progress = finished ? 1 : done / Math.max(target, 1);
  return (
    <View style={styles.meterBlock}>
      <View style={styles.row}>
        <View style={[styles.track, { backgroundColor: soft, width: width < 350 ? 91 : compact ? 112 : 164 }]}>
          <View style={{ height: '100%', width: `${progress * 100}%`, backgroundColor: action }} />
        </View>
        <Text style={[styles.count, { color: palette.ink }]}>{done} / {target}</Text>
      </View>
      <Text style={[styles.due, { color: palette.inkMuted }]}>
        {finished ? 'Completed for today' : `${fresh} new   ·   ${due} to review`}
      </Text>
    </View>
  );
}

function PracticeButton({ info, compact }: { info: ActivityInfo; compact: boolean }) {
  const { reading, done, finished, action, ink } = info;
  const label = finished ? 'View recap' : done ? 'Continue' : reading ? 'Study words' : 'Start writing';
  return (
    <View style={[styles.cta, compact && styles.ctaSmall, { backgroundColor: action }]}>
      <Text style={[styles.ctaLabel, { color: ink }]}>{label}</Text>
      <ArrowRight size={18} color={ink} strokeWidth={2} />
    </View>
  );
}

function PracticeCard({ kind }: { kind: Activity }) {
  const { width } = useWindowDimensions();
  const { palette } = useApp();
  const info = useActivity(kind);
  const { tint, action, soft, Icon, title, finished } = info;
  const router = useRouter();
  const compact = width < 495 || (width >= 760 && width < 995);
  return (
    <ShinkaiPressable
      onPress={() => router.navigate(kind === 'words' ? '/words' : '/write')}
      style={[styles.card, styles.practice, compact && styles.practiceSmall, width < 760 && styles.stacked,
        cardShadowStyle(palette), { backgroundColor: tint, borderColor: palette.rimHighlight }]}
    >
      <Image source={scenes[kind]} style={styles.illustration} resizeMode="cover" />
      <Fade color={tint} stops={compact ? [[0, 1], [42, 1], [57, 0.92], [78, 0]] : [[0, 1], [32, 1], [45, 0.88], [68, 0]]} />
      <View style={styles.row}>
        <View style={[styles.symbol, compact && styles.symbolSmall, { backgroundColor: soft }]}>
          {finished ? <Check size={21} color={action} /> : <Icon size={compact ? 19 : 23} color={action} />}
        </View>
        <Text style={[styles.name, compact && styles.nameSmall, { color: palette.ink }]}>{title}</Text>
      </View>
      <StudyProgress info={info} compact={compact} />
      <PracticeButton info={info} compact={compact} />
    </ShinkaiPressable>
  );
}

function Station({ entry }: { entry: PhaseProgress }) {
  const { palette, wordsQueue } = useApp();
  const { width } = useWindowDimensions();
  const router = useRouter();
  const active = entry.phase === wordsQueue.activePhase;
  const meta = PHASE_META[entry.phase];
  const compact = width < 590;
  const color = active ? palette.primary : palette.inkMuted;
  return (
    <ShinkaiPressable
      onPress={() => router.push({ pathname: '/library', params: { phase: entry.phase, visit: String(Date.now()) } })}
      accessibilityLabel={`Browse ${meta.label}, ${entry.progressed} of ${entry.total} studied`}
      style={styles.station}
    >
      <View style={[styles.stop, compact && styles.stopSmall, {
        backgroundColor: active ? palette.primary : palette.bg,
        borderColor: active ? palette.primary : palette.border,
      }]}>
        <Text lang="ja" style={[styles.mark, compact && styles.markSmall, { color: active ? palette.primaryInk : color }]}>
          {entry.ratio === 1 ? '✓' : meta.jpMark}
        </Text>
      </View>
      <Text style={[styles.stationLabel, { color, fontSize: compact ? 11 : 13 }]}>
        {compact || meta.id.startsWith('n') ? meta.shortLabel : meta.label}
      </Text>
    </ShinkaiPressable>
  );
}

function LearningPath() {
  const { palette, wordsQueue } = useApp();
  const { width } = useWindowDimensions();
  const router = useRouter();
  const active = wordsQueue.phaseProgress.find(entry => entry.phase === wordsQueue.activePhase)!;
  const meta = PHASE_META[active.phase];
  return (
    <View style={[styles.card, styles.path, width < 940 && styles.stacked, width < 590 && styles.pathSmall,
      { backgroundColor: palette.surface }, cardShadowStyle(palette)]}>
      <View style={styles.row}>
        <Route size={22} color={palette.primary} />
        <Text accessibilityRole="header" style={[styles.title, { color: palette.ink }]}>Learning path</Text>
      </View>
      <View style={styles.stations}>
        <View style={[styles.rail, { top: width < 590 ? 16 : 22, backgroundColor: palette.border }]} />
        {wordsQueue.phaseProgress.map(entry => <Station key={entry.phase} entry={entry} />)}
      </View>
      <View style={[styles.pathFooter, { borderColor: palette.border }]}>
        <Text style={[styles.due, { color: palette.inkMuted }]}>{meta.label} · {active.progressed}/{active.total} studied</Text>
        <ShinkaiPressable style={styles.more} onPress={() => router.push({ pathname: '/library', params: { phase: active.phase, visit: String(Date.now()) } })}>
          <Text style={[styles.link, { color: palette.primary }]}>View level</Text>
          <ChevronRight color={palette.primary} size={16} />
        </ShinkaiPressable>
      </View>
    </View>
  );
}

function StoryCard() {
  const { wordsQueue, palette, dataset, settings } = useApp();
  const { width } = useWindowDimensions();
  const story = dailyStory(dataset.items, wordsQueue.activePhase);
  const best = settings.storyScores?.[story.title];
  const router = useRouter();
  return (
    <ShinkaiPressable onPress={() => router.navigate({ pathname: '/extra', params: { daily: String(Date.now()) } })}
      style={[styles.card, styles.story, width < 940 && styles.stacked, cardShadowStyle(palette)]}>
      <Image source={scenes.story} style={styles.storyArt} resizeMode="cover" />
      <Fade color={SCENERY.nightShade} stops={[[0, 0.78], [47, 0.54], [100, 0.04]]} />
      <View style={styles.row}>
        <Sparkles size={19} color={SCENERY.white} />
        <Text style={styles.storyLabel}>Story quiz</Text>
      </View>
      <View>
        <Text style={[styles.storyName, width < 390 && styles.storySmall]}>{story.title}</Text>
        <Text style={styles.storyCopy}>{story.lines.length} questions · {PHASE_META[story.phase].label}</Text>
      </View>
      <View style={styles.more}>
        <Text style={styles.storyCopy}>
          {best === undefined ? 'Play quiz' : `Play again · Best ${best}/${story.lines.length}`}
        </Text>
        <ArrowRight size={17} color={SCENERY.white} />
      </View>
    </ShinkaiPressable>
  );
}

function UnlimitedWritingCard() {
  const { palette: p } = useApp();
  const router = useRouter();
  return (
    <ShinkaiPressable onPress={() => router.navigate('/unlimited')}
      style={[styles.row, styles.unlimited, cardShadowStyle(p), { backgroundColor: p.surface }]}>
      <View style={[styles.symbol, { backgroundColor: p.primarySoft }]}>
        <Unlimited size={24} color={p.primary} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[styles.title, { color: p.ink }]}>Unlimited writing</Text>
        <Text style={[styles.due, { color: p.inkMuted }]}>Write random words or fill in the blanks.</Text>
      </View>
      <ArrowRight size={21} color={p.primary} />
    </ShinkaiPressable>
  );
}

function SyncStatus() {
  const { palette, syncState, syncMessage, syncNow } = useApp();
  const router = useRouter();
  const configure = syncState === 'unconfigured' || syncState === 'error';
  return (
    <View style={styles.status}>
      <SyncBadge palette={palette} state={syncState} message={syncMessage}
        onPress={() => configure ? router.navigate('/settings') : void syncNow()} />
    </View>
  );
}

export default function TodayScreen() {
  const { width } = useWindowDimensions();
  const compact = width < 760;
  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.page}
      role={Platform.OS === 'web' ? 'main' : undefined}>
      <Hero />
      <View style={[pageFrame, styles.body, compact && styles.compactBody]}>
        <View style={compact ? styles.stack : styles.columns}>
          <PracticeCard kind="words" />
          <PracticeCard kind="writing" />
        </View>
        <View style={width < 940 ? styles.stack : styles.columns}>
          <LearningPath />
          <StoryCard />
        </View>
        <UnlimitedWritingCard />
        <SyncStatus />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  page: { paddingBottom: 32 },
  welcome: { flex: 1, justifyContent: 'center', paddingBottom: 104, gap: 7 },
  tight: { paddingHorizontal: 22, paddingBottom: 88, gap: 5 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  date: { ...skyText, fontFamily: FONTS.sansBold, fontSize: 15, letterSpacing: 2.1 },
  dateSmall: { fontSize: 13, letterSpacing: 1.4 },
  heading: { ...skyText, fontFamily: FONTS.serifSemiBold, letterSpacing: 4, marginLeft: -4 },
  english: { ...skyText, fontFamily: FONTS.sansMedium, fontSize: 24, lineHeight: 34 },
  englishSmall: { fontSize: 18, lineHeight: 26 },
  body: { marginTop: -52, gap: 24 },
  compactBody: { marginTop: -32, gap: 16, paddingHorizontal: 16 },
  stack: { gap: 16 },
  stacked: { flexBasis: 'auto' },
  columns: { flexDirection: 'row', gap: 24 },
  card: { borderRadius: 22, overflow: 'hidden' },
  practice: { flexGrow: 1, flexBasis: 0, alignItems: 'flex-start', gap: 20, padding: 28, minHeight: 230 },
  practiceSmall: { gap: 12, padding: 18, minHeight: 188 },
  illustration: { position: 'absolute', top: 0, right: 0, width: '72%', height: '100%' },
  symbol: { width: 42, height: 42, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  symbolSmall: { width: 35, height: 35 },
  name: { fontFamily: FONTS.serifBold, fontSize: 27, lineHeight: 36, letterSpacing: -0.6 },
  nameSmall: { fontSize: 21, lineHeight: 30 },
  meterBlock: { gap: 3 },
  track: { height: 7, borderRadius: 5, overflow: 'hidden' },
  count: { fontFamily: FONTS.sansBold, fontSize: 15, lineHeight: 21, fontVariant: ['tabular-nums'] },
  due: { fontFamily: FONTS.sansMedium, fontSize: 15, lineHeight: 22 },
  cta: { flexDirection: 'row', gap: 16, alignItems: 'center', borderRadius: 26, minHeight: 47, paddingHorizontal: 23 },
  ctaSmall: { gap: 10, minHeight: 43, paddingHorizontal: 17 },
  ctaLabel: { fontFamily: FONTS.sansBold, fontSize: 16, lineHeight: 22 },
  path: { flexGrow: 1.86, flexBasis: 0, paddingHorizontal: 26, paddingTop: 22, paddingBottom: 6, gap: 19 },
  pathSmall: { paddingHorizontal: 14, paddingTop: 16, gap: 13 },
  title: { fontFamily: FONTS.serifBold, fontSize: 22, lineHeight: 30 },
  stations: { flexDirection: 'row', alignItems: 'center', marginHorizontal: -8 },
  station: { flex: 1, alignItems: 'center', gap: 5 },
  rail: { height: 3, position: 'absolute', left: '7%', right: '7%' },
  stop: { alignItems: 'center', justifyContent: 'center', height: 46, width: 46, borderRadius: 26, borderWidth: 1.5 },
  stopSmall: { width: 33, height: 33 },
  mark: { fontFamily: FONTS.jpSemiBold, fontSize: 24, lineHeight: 34 },
  markSmall: { fontSize: 19, lineHeight: 27 },
  stationLabel: { fontFamily: FONTS.sansBold, lineHeight: 18 },
  pathFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', borderTopWidth: 1 },
  more: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 },
  link: { fontFamily: FONTS.sansBold, fontSize: 14 },
  story: { flexGrow: 1, flexBasis: 0, padding: 24, paddingBottom: 12, minHeight: 208, gap: 12, justifyContent: 'space-between' },
  storyArt: { position: 'absolute', width: '100%', height: '100%', left: 0, top: 0 },
  storyLabel: { ...skyText, fontFamily: FONTS.sansBold, fontSize: 17, lineHeight: 25 },
  storyName: { ...skyText, maxWidth: '80%', fontFamily: FONTS.serifBold, fontSize: 25, lineHeight: 34 },
  storySmall: { fontSize: 21, lineHeight: 28 },
  storyCopy: { ...skyText, fontFamily: FONTS.sansBold, fontSize: 15, lineHeight: 24 },
  status: { alignItems: 'center' },
  unlimited: { padding: 18, borderRadius: 22, gap: 14 },
});
