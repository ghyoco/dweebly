import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import { ArrowRight, CheckCircle2, Flame, Sparkles } from 'lucide-react-native';
import { ProgressRing } from '../src/components/ProgressRing';
import { SyncBadge } from '../src/components/SyncBadge';
import { HankoStamp, SeigaihaBand, WaDivider } from '../src/components/WaMotifs';
import { useApp } from '../src/state/AppContext';
import { FONTS, PHASE_META, PHASE_ORDER } from '../src/theme/tokens';

export default function TodayScreen(): React.JSX.Element {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const {
    palette,
    streak,
    wordsQueue,
    writingQueue,
    todayStats,
    syncState,
    syncMessage,
    syncNow,
    markPhaseKnown,
  } = useApp();

  const [confirmSkip, setConfirmSkip] = useState(false);
  const [busySkip, setBusySkip] = useState(false);

  const activePhase = wordsQueue.activePhase;
  const activeMeta = PHASE_META[activePhase];
  const activeProgress = wordsQueue.phaseProgress.find((p) => p.phase === activePhase);
  const isWide = width >= 768;

  const handleSyncPress = () => {
    if (syncState === 'unconfigured') {
      router.push('/settings');
      return;
    }
    void syncNow();
  };

  const handleSkipPhase = async () => {
    if (!confirmSkip) {
      setConfirmSkip(true);
      return;
    }
    setBusySkip(true);
    try {
      await markPhaseKnown(activePhase);
      setConfirmSkip(false);
    } finally {
      setBusySkip(false);
    }
  };

  return (
    <ScrollView
      style={[styles.scroll, { backgroundColor: palette.bg }]}
      contentContainerStyle={styles.scrollContent}
    >
      <SeigaihaBand palette={palette} />

      <View style={styles.container}>
        <View style={styles.header}>
          <View style={styles.brandRow}>
            <HankoStamp char="書" color={palette.accent} size={44} />
            <View style={styles.brandText}>
              <Text style={[styles.title, { color: palette.ink }]}>Japun</Text>
              <Text style={[styles.subtitle, { color: palette.inkMuted }]}>
                日々の言葉と筆遣い · Daily reading &amp; brush practice
              </Text>
            </View>
          </View>

          <View style={styles.headerRight}>
            {isWide ? (
              <Text style={[styles.inscription, { color: palette.inkFaint }]}>
                一日一書
              </Text>
            ) : null}
            <View
              style={[
                styles.streakPill,
                {
                  backgroundColor: streak.reviewedToday ? palette.accentSoft : palette.surfaceAlt,
                  borderColor: streak.reviewedToday ? palette.accent : palette.border,
                },
              ]}
            >
              <Flame
                size={14}
                color={streak.reviewedToday ? palette.accent : palette.inkMuted}
              />
              <Text
                style={[
                  styles.streakText,
                  { color: streak.reviewedToday ? palette.accent : palette.ink },
                ]}
              >
                {streak.current}d
              </Text>
            </View>
            <SyncBadge
              state={syncState}
              label={syncMessage}
              palette={palette}
              onPress={handleSyncPress}
            />
          </View>
        </View>

        <View style={styles.sectionBlock}>
          <View style={styles.sectionHeader}>
            <Text style={[styles.sectionTitle, { color: palette.ink }]}>
              本日の稽古 · Today&apos;s Practice
            </Text>
            <Text style={[styles.sectionMeta, { color: palette.inkMuted }]}>
              Best streak {streak.longest}d
            </Text>
          </View>

          <View style={[styles.ringsRow, isWide && styles.ringsRowWide]}>
            <View
              style={[
                styles.sheet,
                {
                  backgroundColor: palette.surface,
                  borderColor: palette.borderStrong,
                  borderTopColor: palette.indigo,
                },
              ]}
            >
              <ProgressRing
                completed={todayStats.wordsDone}
                target={todayStats.wordsTarget}
                color={palette.indigo}
                palette={palette}
                label="言葉 · Daily Words"
                sublabel={`${wordsQueue.dueReviews.length} due, ${wordsQueue.newItems.length} new`}
              />
              <Pressable
                onPress={() => router.push('/words')}
                style={({ pressed }) => [
                  styles.ctaBtn,
                  { backgroundColor: palette.indigo, opacity: pressed ? 0.85 : 1 },
                ]}
              >
                <Text style={[styles.ctaText, { color: palette.indigoInk }]}>
                  {wordsQueue.queue.length > 0 ? 'Study Words' : 'Review Done'}
                </Text>
                <ArrowRight size={15} color={palette.indigoInk} />
              </Pressable>
            </View>

            <View
              style={[
                styles.sheet,
                {
                  backgroundColor: palette.surface,
                  borderColor: palette.borderStrong,
                  borderTopColor: palette.sage,
                },
              ]}
            >
              <ProgressRing
                completed={todayStats.writingDone}
                target={todayStats.writingTarget}
                color={palette.sage}
                palette={palette}
                label="書道 · Daily Writing"
                sublabel={`${writingQueue.dueReviews.length} due, ${writingQueue.newItems.length} new`}
              />
              <Pressable
                onPress={() => router.push('/write')}
                style={({ pressed }) => [
                  styles.ctaBtn,
                  { backgroundColor: palette.sage, opacity: pressed ? 0.85 : 1 },
                ]}
              >
                <Text style={[styles.ctaText, { color: palette.sageInk }]}>
                  {writingQueue.queue.length > 0 ? 'Write Strokes' : 'Writing Done'}
                </Text>
                <ArrowRight size={15} color={palette.sageInk} />
              </Pressable>
            </View>
          </View>
        </View>

        <WaDivider palette={palette} />

        <View
          style={[
            styles.phaseSheet,
            { backgroundColor: palette.surface, borderColor: palette.borderStrong },
          ]}
        >
          <View style={styles.phaseHeader}>
            <View style={styles.phaseIdentity}>
              <HankoStamp char={activeMeta.jpMark} color={palette.accent} size={48} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.phaseTitle, { color: palette.ink }]}>
                  学習段階 · {activeMeta.label}
                </Text>
                <Text style={[styles.phaseDesc, { color: palette.inkMuted }]}>
                  {activeMeta.description}
                </Text>
              </View>
            </View>

            {activeProgress && activeProgress.total > 0 ? (
              <View style={styles.phasePctBox}>
                <Text style={[styles.phasePct, { color: palette.ink }]}>
                  {Math.round(activeProgress.ratio * 100)}%
                </Text>
                <Text style={[styles.phaseCount, { color: palette.inkMuted }]}>
                  {activeProgress.progressed}/{activeProgress.total}
                </Text>
              </View>
            ) : null}
          </View>

          <View style={[styles.barTrack, { backgroundColor: palette.surfaceAlt }]}>
            <View
              style={[
                styles.barFill,
                {
                  backgroundColor: palette.indigo,
                  width: `${Math.round((activeProgress?.ratio ?? 0) * 100)}%`,
                },
              ]}
            />
          </View>

          <View style={styles.roadmap}>
            {PHASE_ORDER.map((phase) => {
              const p = wordsQueue.phaseProgress.find((entry) => entry.phase === phase);
              const isCurrent = phase === activePhase;
              const isDone = (p?.ratio ?? 0) >= 0.85 && (p?.total ?? 0) > 0;
              return (
                <View
                  key={phase}
                  style={[
                    styles.phaseChip,
                    {
                      backgroundColor: isCurrent
                        ? palette.indigoSoft
                        : isDone
                          ? palette.sageSoft
                          : palette.bg,
                      borderColor: isCurrent
                        ? palette.indigo
                        : isDone
                          ? palette.sage
                          : palette.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.phaseChipText,
                      {
                        color: isCurrent
                          ? palette.indigo
                          : isDone
                            ? palette.sage
                            : palette.inkMuted,
                      },
                    ]}
                  >
                    {PHASE_META[phase].shortLabel}
                  </Text>
                </View>
              );
            })}
          </View>

          <View style={styles.skipRow}>
            <View style={styles.skipInfo}>
              <Sparkles size={15} color={palette.inkMuted} />
              <Text style={[styles.skipHint, { color: palette.inkMuted }]}>
                Already know {activeMeta.label}? Unlock the next phase right away.
              </Text>
            </View>
            <View style={styles.skipActions}>
              {confirmSkip ? (
                <Pressable
                  onPress={() => setConfirmSkip(false)}
                  style={[styles.secondaryBtn, { borderColor: palette.borderStrong }]}
                >
                  <Text style={[styles.secondaryText, { color: palette.inkMuted }]}>Cancel</Text>
                </Pressable>
              ) : null}
              <Pressable
                disabled={busySkip}
                onPress={() => void handleSkipPhase()}
                style={({ pressed }) => [
                  styles.secondaryBtn,
                  {
                    borderColor: confirmSkip ? palette.accent : palette.borderStrong,
                    backgroundColor: confirmSkip ? palette.accentSoft : 'transparent',
                    opacity: pressed || busySkip ? 0.7 : 1,
                  },
                ]}
              >
                <CheckCircle2
                  size={14}
                  color={confirmSkip ? palette.accent : palette.ink}
                />
                <Text
                  style={[
                    styles.secondaryText,
                    { color: confirmSkip ? palette.accent : palette.ink },
                  ]}
                >
                  {confirmSkip ? `Confirm Skip ${activeMeta.shortLabel}` : 'Mark Phase Known'}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: 38,
  },
  container: {
    paddingHorizontal: 20,
    paddingTop: 18,
    gap: 20,
    maxWidth: 920,
    width: '100%',
    alignSelf: 'center',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 12,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    flex: 1,
    minWidth: 0,
  },
  brandText: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontFamily: FONTS.serifBold,
    fontSize: 26,
    letterSpacing: 0.4,
  },
  subtitle: {
    fontFamily: FONTS.serifRegular,
    fontSize: 13,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  inscription: {
    fontFamily: FONTS.brush,
    fontSize: 16,
    letterSpacing: 3,
    marginRight: 4,
  },
  streakPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 4,
    borderWidth: 1,
  },
  streakText: {
    fontFamily: FONTS.sansMedium,
    fontSize: 13,
    fontVariant: ['tabular-nums'],
  },
  sectionBlock: {
    gap: 12,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    fontFamily: FONTS.serifBold,
    fontSize: 17,
  },
  sectionMeta: {
    fontFamily: FONTS.sansRegular,
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
  ringsRow: {
    flexDirection: 'column',
    gap: 14,
  },
  ringsRowWide: {
    flexDirection: 'row',
  },
  sheet: {
    flex: 1,
    borderRadius: 5,
    borderWidth: 1,
    borderTopWidth: 2.5,
    padding: 20,
    alignItems: 'center',
    gap: 16,
  },
  ctaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    paddingHorizontal: 18,
    borderRadius: 4,
    width: '100%',
  },
  ctaText: {
    fontFamily: FONTS.sansMedium,
    fontSize: 14,
  },
  phaseSheet: {
    borderRadius: 5,
    borderWidth: 1,
    padding: 20,
    gap: 16,
  },
  phaseHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  phaseIdentity: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    flex: 1,
  },
  phaseTitle: {
    fontFamily: FONTS.serifBold,
    fontSize: 19,
  },
  phaseDesc: {
    fontFamily: FONTS.sansRegular,
    fontSize: 13,
    marginTop: 2,
  },
  phasePctBox: {
    alignItems: 'flex-end',
  },
  phasePct: {
    fontFamily: FONTS.serifBold,
    fontSize: 22,
    fontVariant: ['tabular-nums'],
  },
  phaseCount: {
    fontFamily: FONTS.sansRegular,
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
  barTrack: {
    height: 6,
    borderRadius: 2,
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
    borderRadius: 2,
  },
  roadmap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  phaseChip: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 4,
    borderWidth: 1,
  },
  phaseChipText: {
    fontFamily: FONTS.sansMedium,
    fontSize: 12,
  },
  skipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 10,
    paddingTop: 2,
  },
  skipInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
    minWidth: 200,
  },
  skipHint: {
    fontFamily: FONTS.sansRegular,
    fontSize: 12,
    flex: 1,
  },
  skipActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 4,
    borderWidth: 1,
  },
  secondaryText: {
    fontFamily: FONTS.sansMedium,
    fontSize: 13,
  },
});
