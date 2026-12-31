import React from 'react';
import { Image, Platform, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ArrowRight, BookOpen, Brush, Check, ChevronRight, Headphones, Languages, Mic, Moon, RotateCcw, Route, SlidersHorizontal, Sparkles, Sun,
} from 'lucide-react-native';
import { Fade, Panorama, scenes } from '../src/components/Scenery';
import { TopBar, pageFrame, skyText } from '../src/components/Navigation';
import { ShinkaiPressable } from '../src/components/ShinkaiPressable';
import { SyncBadge } from '../src/components/SyncBadge';
import { useApp } from '../src/state/AppContext';
import { useDaily } from '../src/hooks/useDaily';
import { focusNames, missionLabels, scripts, type Mission, type MissionId } from '../src/engine/daily';
import { dailyStory } from '../src/engine/stories';
import type { PhaseProgress } from '../src/engine';
import { cardShadowStyle, FONTS, PHASE_META, SCENERY } from '../src/theme/tokens';

function Welcome({ finished }: { finished: boolean }) {
  const { width } = useWindowDimensions();
  const { palette, events } = useApp();
  const compact = width < 620;
  const Icon = palette.mode === 'dark' ? Moon : Sun;
  const date = new Date().toLocaleDateString('en', {
    weekday: compact ? 'short' : 'long', month: compact ? 'short' : 'long', day: 'numeric',
  });
  const greeting = finished ? 'おつかれさま' : events.length ? 'おかえり' : 'ようこそ';
  const english = finished ? 'All done for today!' : events.length ? 'Welcome back!' : 'Welcome to Japun!';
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

function Hero({ finished }: { finished: boolean }) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const height = Math.max(width < 620 ? 275 : 340, Math.min(436, Math.round(width * 0.31))) + insets.top;
  return (
    <View style={{ minHeight: height, paddingTop: insets.top, overflow: 'hidden' }}>
      <Panorama height={height} />
      <TopBar current="index" />
      <Welcome finished={finished} />
    </View>
  );
}

type Day = ReturnType<typeof useDaily>;
const icons = { recognition: Languages, speaking: Mic, listening: Headphones, writing: Brush, mistakes: RotateCcw, vocabulary: BookOpen };

function useStart() {
  const router = useRouter();
  return (mission?: MissionId) => router.navigate({
    pathname: '/daily-session', params: { mission: mission ?? '', visit: String(Date.now()) },
  });
}

function MissionRow({ mission }: { mission: Mission }) {
  const { palette: p } = useApp();
  const { id, done, total } = mission;
  const Icon = icons[id];
  const start = useStart();
  const complete = done === total;
  const tint = complete ? p.success : p.primary;
  return (
    <ShinkaiPressable disabled={complete} onPress={() => start(id)}
      accessibilityLabel={`${missionLabels[id]}, ${done} of ${total} complete`}
      style={[styles.row, styles.mission, { borderColor: p.border }]}>
      <View style={[styles.symbol, { backgroundColor: complete ? p.successSoft : p.primarySoft }]}>
        <Icon size={20} color={tint} />
      </View>
      <Text style={[styles.ctaLabel, { flex: 1, color: p.ink }]}>{missionLabels[id]}</Text>
      <Text style={[styles.count, { color: tint }]}>{done} / {total}</Text>
      {complete ? <Check size={18} color={tint} /> : <ChevronRight size={18} color={tint} />}
    </ShinkaiPressable>
  );
}

function SessionSummary({ day }: { day: Day }) {
  const { palette: p, wordsQueue } = useApp();
  const { width } = useWindowDimensions();
  const { plan, done, total } = day;
  const start = useStart();
  const router = useRouter();
  const title = plan ? scripts[plan.script] : PHASE_META[wordsQueue.activePhase].label;
  const mode = plan ? focusNames[plan.focus] : 'Original goals';
  const caption = total ? `${mode}  ·  ${done} / ${total} complete` : 'No prompts due today';
  const action = done < total ? (done || day.retries ? 'Resume' : 'Start daily session') : 'Open practice';
  return (
    <View style={[styles.card, styles.summary, width < 790 && styles.stacked, { backgroundColor: p.surface }, cardShadowStyle(p)]}>
      <Image source={scenes.words} style={styles.illustration} resizeMode="cover" />
      <Fade color={p.surface} stops={[[0, 1], [44, 1], [70, 0.92], [97, 0]]} />
      <View style={{ gap: 6 }}>
        <Text accessibilityRole="header" style={[styles.name, { color: p.ink }]}>{title}</Text>
        <Text style={[styles.due, { color: p.ink }]}>{caption}</Text>
        {!!day.retries && <Text style={[styles.link, { color: p.accent }]}>{day.retries} to retry</Text>}
        <View style={[styles.track, { backgroundColor: p.surfaceAlt }]}>
          <View style={{ height: '100%', width: `${100 * done / (total || 1)}%`, backgroundColor: p.primary }} />
        </View>
      </View>
      <ShinkaiPressable style={[styles.cta, { backgroundColor: p.primary }]}
        onPress={() => done < total ? start() : router.navigate('/practice')}>
        <Text style={[styles.ctaLabel, { color: p.primaryInk }]}>{action}</Text>
        <ArrowRight size={18} color={p.primaryInk} />
      </ShinkaiPressable>
    </View>
  );
}

function MissionList({ day }: { day: Day }) {
  const { palette: p } = useApp();
  const { width } = useWindowDimensions();
  const router = useRouter();
  const { plan, missions } = day;
  const words = missions.find(m => m.id === 'vocabulary')?.total ?? 0;
  const hint = !plan ? 'Your previous goals are active. Choose a focus to add listening.'
    : plan.vocabulary > words ? 'Newly learned kana unlock words for tomorrow’s missions.'
    : !missions.length ? 'Adjust your goals or practice freely.' : '';
  return (
    <View style={[styles.card, styles.list, width < 790 && styles.stacked, cardShadowStyle(p), { backgroundColor: p.surface }]}>
      <View style={[styles.row, { justifyContent: 'space-between', flexWrap: 'wrap' }]}>
        <Text accessibilityRole="header" style={[styles.title, { color: p.ink, fontSize: width < 370 ? 18 : 22 }]}>Daily missions</Text>
        <ShinkaiPressable onPress={() => router.navigate('/settings')} style={styles.more}>
          <SlidersHorizontal size={16} color={p.primary} />
          <Text style={[styles.link, { color: p.primary }]}>{plan ? 'Edit goals' : 'Choose focus'}</Text>
        </ShinkaiPressable>
      </View>
      {missions.map(m => <MissionRow key={m.id} mission={m} />)}
      {!!hint && <Text style={[styles.note, { color: p.inkMuted }]}>{hint}</Text>}
      {!!plan && day.familiar > words && <ShinkaiPressable style={styles.more} onPress={() => router.navigate({
        pathname: '/practice', params: { section: 'familiar', script: plan.script, visit: String(Date.now()) },
      })}>
        <Text style={[styles.link, { color: p.primary }]}>Practice familiar words now</Text>
        <ArrowRight size={16} color={p.primary} />
      </ShinkaiPressable>}
    </View>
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
        <Text accessibilityRole="header" style={[styles.title, { color: palette.ink }]}>Reading path</Text>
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
  const compact = width < 790;
  const day = useDaily();
  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.page}
      role={Platform.OS === 'web' ? 'main' : undefined}>
      <Hero finished={day.total > 0 && day.done === day.total} />
      <View style={[pageFrame, styles.body, compact && styles.compactBody]}>
        <View style={compact ? styles.stack : styles.columns}>
          <SessionSummary day={day} />
          <MissionList day={day} />
        </View>
        <View style={width < 940 ? styles.stack : styles.columns}>
          <LearningPath />
          <StoryCard />
        </View>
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
  summary: { flexGrow: 1, flexBasis: 0, alignItems: 'flex-start', justifyContent: 'center', gap: 20, padding: 22, minHeight: 218 },
  list: { flexGrow: 1, flexBasis: 0, paddingHorizontal: 16, paddingVertical: 10 },
  mission: { borderTopWidth: 1, minHeight: 58, paddingVertical: 6 },
  note: { fontFamily: FONTS.sansMedium, fontSize: 14, lineHeight: 20, marginVertical: 6 },
  illustration: { position: 'absolute', top: 0, right: 0, width: '72%', height: '100%' },
  symbol: { width: 38, height: 38, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  name: { fontFamily: FONTS.serifBold, fontSize: 27, lineHeight: 36 },
  track: { height: 7, width: '100%', marginTop: 6, borderRadius: 5, overflow: 'hidden' },
  count: { fontFamily: FONTS.sansBold, fontSize: 15, lineHeight: 21, fontVariant: ['tabular-nums'] },
  due: { fontFamily: FONTS.sansMedium, fontSize: 15, lineHeight: 22 },
  cta: { flexDirection: 'row', gap: 16, alignItems: 'center', borderRadius: 26, minHeight: 47, paddingHorizontal: 23 },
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
});
