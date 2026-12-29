import React, { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import {
  BookOpen, Brush, Check, Flame, House, Languages, LibraryBig, Settings, Sparkles, X,
} from 'lucide-react-native';
import Svg, { Path } from 'react-native-svg';
import { localDay } from '../engine';
import { useApp } from '../state/AppContext';
import { FONTS, SCENERY as sky } from '../theme/tokens';
import { ShinkaiPressable } from './ShinkaiPressable';

const pages = [
  { route: 'index', href: '/', name: 'Today', Icon: House },
  { route: 'kana', href: '/kana', name: 'Kana', Icon: Languages },
  { route: 'words', href: '/words', name: 'Words', Icon: BookOpen },
  { route: 'write', href: '/write', name: 'Writing', Icon: Brush },
  { route: 'library', href: '/library', name: 'Library', Icon: LibraryBig },
  { route: 'extra', href: '/extra', name: 'Story quiz', Icon: Sparkles },
] as const;

export const NAV_WIDTH = 880;
export const pageFrame = {
  alignSelf: 'center', width: '100%', maxWidth: 1152, paddingHorizontal: 28,
} as const;

function Brand() {
  const router = useRouter();
  return (
    <ShinkaiPressable accessibilityLabel="Japun home" style={styles.brand} onPress={() => router.navigate('/')}>
      <Svg width={42} height={42} viewBox="0 0 44 44" fill={sky.white}>
        <Path d="M4 36Q9 18 26 14Q12 21 4 36M6 40Q15 23 28 20Q14 29 6 40" />
        <Path d="M31 1C32 10 34 12 42 14C34 15 32 18 31 27C29 18 27 16 19 14C27 12 29 10 31 1M17 3Q17 8 22 9Q17 10 17 15Q16 10 12 9Q16 8 17 3M24 26Q25 31 30 32Q25 33 24 39Q23 33 18 32Q23 31 24 26" />
      </Svg>
      <Text style={styles.wordmark}>Japun</Text>
    </ShinkaiPressable>
  );
}

function PageLink({ page, current, mobile, compact }: {
  page: typeof pages[number]; current: string; mobile: boolean; compact?: boolean;
}) {
  const { palette } = useApp();
  const router = useRouter();
  const active = current === page.route || (current === 'unlimited' && page.route === 'write')
    || (current === 'kana-table' && page.route === 'kana');
  const color = mobile ? (active ? palette.primary : palette.inkMuted) : sky.white;
  return (
    <ShinkaiPressable
      onPress={() => router.navigate(page.href)}
      accessibilityLabel={page.name}
      accessibilityState={{ selected: active }}
      style={[styles.link, mobile && styles.mobileLink]}
    >
      {!compact && <page.Icon color={color} size={mobile ? 21 : 18} strokeWidth={active ? 2.3 : 1.8} />}
      <Text style={[mobile ? styles.mobileLabel : styles.linkLabel, { color }]}>
        {mobile && page.route === 'extra' ? 'Quiz' : page.name}
      </Text>
      {active && <View style={[styles.underline, mobile && styles.overline, { backgroundColor: color }]} />}
    </ShinkaiPressable>
  );
}

function StudyWeek() {
  const { palette, events } = useApp();
  const studied = new Set(events.filter(e => !e.skippedKnown).map(e => localDay(new Date(e.reviewedAt))));
  return (
    <View style={styles.week}>
      {Array.from({ length: 7 }, (_, index) => {
        const date = new Date();
        date.setDate(date.getDate() - 6 + index);
        const done = studied.has(localDay(date));
        return (
          <View key={index} style={styles.day} accessibilityLabel={date.toDateString() + (done ? ', practiced' : ', no reviews')}>
            <Text style={{ color: palette.inkMuted, fontFamily: FONTS.sansBold }}>
              {date.toLocaleDateString('en', { weekday: 'narrow' })}
            </Text>
            <View style={[styles.date, { backgroundColor: done ? palette.primary : palette.bg }]}>
              {done ? <Check size={18} color={palette.primaryInk} /> :
                <Text style={{ color: palette.ink }}>{date.getDate()}</Text>}
            </View>
          </View>
        );
      })}
    </View>
  );
}

function StreakDetails({ close }: { close: () => void }) {
  const { palette, streak } = useApp();
  return (
    <Modal transparent animationType="fade" onRequestClose={close}>
      <View style={[styles.backdrop, { backgroundColor: palette.backdropScrim }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="Close streak" />
        <View style={[styles.panel, { backgroundColor: palette.surface }]}>
          <View style={styles.row}>
            <Text style={[styles.title, { color: palette.ink }]}>Your week</Text>
            <ShinkaiPressable accessibilityLabel="Close" onPress={close} style={styles.close}>
              <X size={22} color={palette.ink} />
            </ShinkaiPressable>
          </View>
          <StudyWeek />
          <Text style={[styles.copy, { color: palette.ink }]}>
            {streak.reviewedToday ? 'You practiced today!' : 'Rate a word or finish a writing card to count today.'}
          </Text>
          <Text style={[styles.copy, { color: palette.inkMuted }]}>
            Best streak · {streak.longest} {streak.longest === 1 ? 'day' : 'days'}
          </Text>
        </View>
      </View>
    </Modal>
  );
}

function Utilities({ current }: { current: string }) {
  const { streak } = useApp();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.utilities}>
      <ShinkaiPressable
        style={styles.streak}
        accessibilityLabel={`View activity, ${streak.current} day streak`}
        onPress={() => setOpen(true)}
      >
        <Flame size={20} color={sky.fire} fill={sky.fire} />
        <Text style={styles.streakText}>{streak.current} {streak.current === 1 ? 'day' : 'days'}</Text>
      </ShinkaiPressable>
      <ShinkaiPressable
        style={[styles.close, current === 'settings' && styles.active]}
        accessibilityLabel="Settings"
        onPress={() => router.navigate('/settings')}
      >
        <Settings size={23} color={sky.white} strokeWidth={1.9} />
      </ShinkaiPressable>
      {open && <StreakDetails close={() => setOpen(false)} />}
    </View>
  );
}

export function TopBar({ current }: { current: string }) {
  const { width } = useWindowDimensions();
  return (
    <View style={[pageFrame, styles.row, width < NAV_WIDTH && styles.compact]}>
      <Brand />
      {width >= NAV_WIDTH && (
        <View style={[styles.links, { gap: width < 1040 ? 14 : 28 }]}>
          {pages.map(page => (
            <PageLink key={page.route} page={page} current={current} mobile={false} compact={width < 950} />
          ))}
        </View>
      )}
      <Utilities current={current} />
    </View>
  );
}

export function BottomBar({ current, bottom }: { current: string; bottom: number }) {
  const { palette } = useApp();
  return (
    <View style={[styles.bottom, {
      backgroundColor: palette.surface, borderTopColor: palette.border, paddingBottom: Math.max(bottom, 6),
    }]}>
      {pages.map(page => <PageLink key={page.route} page={page} current={current} mobile />)}
    </View>
  );
}

export const skyText = {
  color: sky.white, textShadowColor: sky.textShadow, textShadowOffset: { width: 0, height: 1 },
  textShadowRadius: 8,
};

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 82 },
  compact: { paddingHorizontal: 16, minHeight: 70 },
  brand: { flexDirection: 'row', gap: 6, alignItems: 'center', marginLeft: -4, minHeight: 44 },
  wordmark: { ...skyText, fontFamily: FONTS.serifBold, fontSize: 30, letterSpacing: -0.8, lineHeight: 42 },
  links: { flexDirection: 'row', alignItems: 'center' },
  link: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, minHeight: 44 },
  linkLabel: { ...skyText, fontFamily: FONTS.sansBold, fontSize: 16, lineHeight: 24 },
  mobileLink: { flexDirection: 'column', flex: 1, gap: 2, minHeight: 56, paddingTop: 6 },
  mobileLabel: { fontSize: 12, lineHeight: 17, fontFamily: FONTS.sansBold },
  underline: { height: 3, position: 'absolute', bottom: -3, left: 0, right: 0, borderRadius: 4 },
  overline: { top: 0, bottom: undefined, left: '29%', right: '29%' },
  bottom: { flexDirection: 'row', borderTopWidth: 1 },
  utilities: { flexDirection: 'row', alignItems: 'center', gap: 10, marginRight: -8 },
  streak: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: sky.window,
    paddingHorizontal: 13, minHeight: 39, borderWidth: 1, borderColor: sky.rim, borderRadius: 30 },
  streakText: { ...skyText, fontFamily: FONTS.sansBold, fontSize: 15 },
  close: { alignItems: 'center', justifyContent: 'center', width: 44, height: 44, borderRadius: 24 },
  active: { backgroundColor: sky.window, borderWidth: 1, borderColor: sky.rim },
  backdrop: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 14 },
  panel: { paddingHorizontal: 20, paddingBottom: 26, borderRadius: 22, maxWidth: 384, width: '100%', gap: 8 },
  week: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 14 },
  day: { alignItems: 'center', gap: 6, flex: 1 },
  date: { alignItems: 'center', justifyContent: 'center', width: 32, height: 32, borderRadius: 16 },
  title: { fontFamily: FONTS.serifBold, fontSize: 25 },
  copy: { fontFamily: FONTS.sansMedium, fontSize: 16, lineHeight: 23 },
});
