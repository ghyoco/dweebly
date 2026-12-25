import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import { ArrowRight, CheckCircle2, Flame, Sparkles } from 'lucide-react-native';
import { ProgressRing } from '../src/components/ProgressRing';
import { SyncBadge } from '../src/components/SyncBadge';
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
      contentContainerStyle={styles.container}
    >
      <View style={styles.header}>
        <View style={styles.brandRow}>
          <View style={[styles.hanko, { borderColor: palette.accent }]}>
            <Text style={[styles.hankoText, { color: palette.accent }]}>書</Text>
          </View>
          <View>
            <Text style={[styles.title, { color: palette.ink }]}>Japun</Text>
            <Text style={[styles.subtitle, { color: palette.inkMuted }]}>
              Daily reading &amp; brush practice
            </Text>
          </View>
        </View>

        <View style={styles.headerRight}>
          <View
            style={[
              styles.streakPill,
              {
                backgroundColor: streak.reviewedToday ? palette.accentSoft : palette.surfaceAlt,
                borderColor: palette.border,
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

      <View
        style={[
          styles.card,
          { backgroundColor: palette.surface, borderColor: palette.border },
        ]}
      >
        <View style={styles.cardHeader}>
          <Text style={[styles.sectionTitle, { color: palette.ink }]}>Today&apos;s Practice</Text>
          <Text style={[styles.sectionMeta, { color: palette.inkMuted }]}>
            Best streak: {streak.longest}d
          </Text>
        </View>

        <View style={[styles.ringsRow, isWide && styles.ringsRowWide]}>
          <View style={[styles.ringCard, { backgroundColor: palette.bg, borderColor: palette.border }]}>
            <ProgressRing
              completed={todayStats.wordsDone}
              target={todayStats.wordsTarget}
              color={palette.accent}
              palette={palette}
              label="Daily Words"
              sublabel={`${wordsQueue.dueReviews.length} due · ${wordsQueue.newItems.length} new`}
            />
            <Pressable
              onPress={() => router.push('/words')}
              style={({ pressed }) => [
                styles.ctaBtn,
                { backgroundColor: palette.accent, opacity: pressed ? 0.84 : 1 },
              ]}
            >
              <Text style={[styles.ctaText, { color: palette.accentInk }]}>
                {wordsQueue.queue.length > 0 ? 'Study Words' : 'Review Done'}
              </Text>
              <ArrowRight size={15} color={palette.accentInk} />
            </Pressable>
          </View>

          <View style={[styles.ringCard, { backgroundColor: palette.bg, borderColor: palette.border }]}>
            <ProgressRing
              completed={todayStats.writingDone}
              target={todayStats.writingTarget}
              color={palette.sage}
              palette={palette}
              label="Daily Writing"
              sublabel={`${writingQueue.dueReviews.length} due · ${writingQueue.newItems.length} new`}
            />
            <Pressable
              onPress={() => router.push('/write')}
              style={({ pressed }) => [
                styles.ctaBtn,
                { backgroundColor: palette.sage, opacity: pressed ? 0.84 : 1 },
              ]}
            >
              <Text style={[styles.ctaText, { color: palette.accentInk }]}>
                {writingQueue.queue.length > 0 ? 'Write Strokes' : 'Writing Done'}
              </Text>
              <ArrowRight size={15} color={palette.accentInk} />
            </Pressable>
          </View>
        </View>
      </View>

      <View
        style={[
          styles.card,
          { backgroundColor: palette.surface, borderColor: palette.border },
        ]}
      >
        <View style={styles.phaseHeader}>
          <View style={styles.phaseIdentity}>
            <View style={[styles.phaseStamp, { backgroundColor: palette.accentSoft }]}>
              <Text style={[styles.phaseStampText, { color: palette.accent }]}>
                {activeMeta.jpMark}
              </Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.phaseOverline, { color: palette.inkMuted }]}>
                CURRENT CURRICULUM PHASE
              </Text>
              <Text style={[styles.phaseTitle, { color: palette.ink }]}>
                {activeMeta.label}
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
                backgroundColor: palette.accent,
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
                      ? palette.accentSoft
                      : isDone
                        ? palette.sageSoft
                        : palette.bg,
                    borderColor: isCurrent
                      ? palette.accent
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
                        ? palette.accent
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
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
  },
  container: {
    paddingHorizontal: 20,
    paddingTop: 22,
    paddingBottom: 36,
    gap: 18,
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
    gap: 12,
  },
  hanko: {
    width: 40,
    height: 40,
    borderRadius: 8,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hankoText: {
    fontFamily: FONTS.jpSemiBold,
    fontSize: 22,
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  subtitle: {
    fontSize: 13,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  streakPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  streakText: {
    fontSize: 13,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  card: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 18,
    gap: 16,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  sectionMeta: {
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
  ringsRow: {
    flexDirection: 'column',
    gap: 12,
  },
  ringsRowWide: {
    flexDirection: 'row',
  },
  ringCard: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    padding: 16,
    alignItems: 'center',
    gap: 14,
  },
  ctaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 18,
    borderRadius: 9,
    width: '100%',
  },
  ctaText: {
    fontSize: 14,
    fontWeight: '600',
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
    gap: 12,
    flex: 1,
  },
  phaseStamp: {
    width: 46,
    height: 46,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  phaseStampText: {
    fontFamily: FONTS.jpSemiBold,
    fontSize: 24,
  },
  phaseOverline: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  phaseTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  phaseDesc: {
    fontSize: 13,
  },
  phasePctBox: {
    alignItems: 'flex-end',
  },
  phasePct: {
    fontSize: 20,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  phaseCount: {
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
  barTrack: {
    height: 7,
    borderRadius: 999,
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
    borderRadius: 999,
  },
  roadmap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  phaseChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
  },
  phaseChipText: {
    fontSize: 12,
    fontWeight: '600',
  },
  skipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 10,
    paddingTop: 4,
  },
  skipInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
    minWidth: 200,
  },
  skipHint: {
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
    borderRadius: 8,
    borderWidth: 1,
  },
  secondaryText: {
    fontSize: 13,
    fontWeight: '600',
  },
});
