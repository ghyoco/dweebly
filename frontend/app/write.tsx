import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  ArrowLeftRight,
  ArrowRight,
  CheckCircle2,
  Eye,
  PenTool,
  Play,
  RotateCcw,
  Volume2,
} from 'lucide-react-native';
import { getWritingTargets, type Rating } from '../src/engine';
import { speakJapanese } from '../src/audio/speech';
import { PencilCanvas } from '../src/components/PencilCanvas';
import { RatingBar } from '../src/components/RatingBar';
import { useApp } from '../src/state/AppContext';
import { FONTS, PHASE_META } from '../src/theme/tokens';

export default function WriteScreen(): React.JSX.Element {
  const router = useRouter();
  const params = useLocalSearchParams<{ itemId?: string }>();
  const { width, height } = useWindowDimensions();
  const {
    palette,
    dataset,
    settings,
    writingQueue,
    masteredChars,
    recordReview,
    updateSettings,
  } = useApp();

  const freeItem = useMemo(
    () => (params.itemId ? dataset.items.find((it) => it.id === params.itemId) : undefined),
    [dataset.items, params.itemId],
  );
  const currentItem = freeItem ?? writingQueue.queue[0];
  const isFreePractice = Boolean(freeItem);

  const targets = useMemo(() => {
    if (!currentItem) return [];
    return getWritingTargets(currentItem, masteredChars, settings.writeFullWord);
  }, [currentItem, masteredChars, settings.writeFullWord]);

  const [session, setSession] = useState<{
    key: string;
    charIdx: number;
    completedChars: boolean[];
    showOverlay: boolean;
    ghostTrigger: number;
    canvasResetKey: number;
  }>({
    key: '',
    charIdx: 0,
    completedChars: [],
    showOverlay: false,
    ghostTrigger: 0,
    canvasResetKey: 0,
  });
  const [submitting, setSubmitting] = useState(false);
  const itemStartedAt = useRef<number>(0);

  const sessionKey = `${currentItem?.id ?? ''}:${settings.writeFullWord}:${targets.join('')}`;
  const isCurrentSession = session.key === sessionKey;
  const charIdx = isCurrentSession ? session.charIdx : 0;
  const completedChars = isCurrentSession
    ? session.completedChars
    : targets.map(() => false);
  const showOverlay = isCurrentSession ? session.showOverlay : false;
  const ghostTrigger = isCurrentSession ? session.ghostTrigger : 0;
  const canvasResetKey = isCurrentSession ? session.canvasResetKey : 0;

  useEffect(() => {
    itemStartedAt.current = Date.now();
  }, [sessionKey]);

  const patchSession = (
    updater: (prev: {
      charIdx: number;
      completedChars: boolean[];
      showOverlay: boolean;
      ghostTrigger: number;
      canvasResetKey: number;
    }) => Partial<{
      charIdx: number;
      completedChars: boolean[];
      showOverlay: boolean;
      ghostTrigger: number;
      canvasResetKey: number;
    }>,
  ) => {
    setSession((prev) => {
      const base =
        prev.key === sessionKey
          ? prev
          : {
              key: sessionKey,
              charIdx: 0,
              completedChars: targets.map(() => false),
              showOverlay: false,
              ghostTrigger: 0,
              canvasResetKey: 0,
            };
      return { ...base, ...updater(base), key: sessionKey };
    });
  };

  const isSplit = width >= 768;
  const canvasSize = isSplit
    ? Math.max(280, Math.min(440, Math.floor(height - 190), Math.floor(width * 0.46)))
    : Math.max(250, Math.min(340, Math.floor(width - 40)));

  if (!currentItem) {
    return (
      <View style={[styles.emptyWrap, { backgroundColor: palette.bg }]}>
        <View
          style={[
            styles.emptyCard,
            { backgroundColor: palette.surface, borderColor: palette.border },
          ]}
        >
          <CheckCircle2 size={36} color={palette.sage} />
          <Text style={[styles.emptyTitle, { color: palette.ink }]}>
            Daily writing complete
          </Text>
          <Text style={[styles.emptyBody, { color: palette.inkMuted }]}>
            Your stroke practice for today is finished. Pick any word in the Library for
            free writing practice.
          </Text>
          <Pressable
            onPress={() => router.push('/library')}
            style={[styles.primaryBtn, { backgroundColor: palette.accent }]}
          >
            <Text style={[styles.primaryBtnText, { color: palette.accentInk }]}>
              Browse Library
            </Text>
          </Pressable>
        </View>
      </View>
    );
  }

  const activeChar = targets[charIdx] ?? targets[0] ?? currentItem.surface[0] ?? '';
  const activeStrokes = dataset.strokes[activeChar];
  const isCurrentCharDone = Boolean(completedChars[charIdx]);
  const allTargetsDone = targets.length > 0 && completedChars.every(Boolean);

  const handleCharacterComplete = () => {
    patchSession((prev) => ({
      completedChars: prev.completedChars.map((done, idx) =>
        idx === prev.charIdx ? true : done,
      ),
    }));
  };

  const handleNextChar = () => {
    if (charIdx + 1 < targets.length) {
      patchSession((prev) => ({
        charIdx: prev.charIdx + 1,
        showOverlay: false,
        ghostTrigger: 0,
      }));
    }
  };

  const handleRate = async (rating: Rating) => {
    if (submitting) return;
    setSubmitting(true);
    try {
      await recordReview(
        currentItem.id,
        'writing',
        rating,
        Date.now() - itemStartedAt.current,
      );
      if (isFreePractice) {
        router.replace('/write');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const infoPanel = (
    <View style={[styles.infoColumn, isSplit && styles.infoColumnSplit]}>
      <View
        style={[
          styles.card,
          { backgroundColor: palette.surface, borderColor: palette.border },
        ]}
      >
        <View style={styles.metaRow}>
          <View style={[styles.phaseTag, { backgroundColor: palette.accentSoft }]}>
            <Text style={[styles.phaseTagText, { color: palette.accent }]}>
              {isFreePractice ? 'Free Practice' : PHASE_META[currentItem.phase].label}
            </Text>
          </View>
          {!isFreePractice ? (
            <Text style={[styles.queueText, { color: palette.inkMuted }]}>
              {writingQueue.queue.length} left
            </Text>
          ) : (
            <Pressable onPress={() => router.replace('/write')}>
              <Text style={[styles.backLink, { color: palette.accent }]}>
                Back to Daily Queue
              </Text>
            </Pressable>
          )}
        </View>

        <Text style={[styles.meaning, { color: palette.ink }]}>{currentItem.meaning}</Text>
        <View style={styles.readingRow}>
          <Text style={[styles.reading, { color: palette.inkMuted }]}>
            {currentItem.reading} · {currentItem.romaji}
          </Text>
          <Pressable
            onPress={() => void speakJapanese(currentItem.reading || currentItem.surface)}
            style={[styles.iconBtn, { borderColor: palette.borderStrong }]}
          >
            <Volume2 size={15} color={palette.ink} />
          </Pressable>
        </View>

        <View style={styles.stepperRow}>
          {targets.map((ch, idx) => {
            const isActive = idx === charIdx;
            const isDone = Boolean(completedChars[idx]);
            return (
              <React.Fragment key={`${ch}-${idx}`}>
                <Pressable
                  onPress={() =>
                    patchSession(() => ({
                      charIdx: idx,
                      showOverlay: false,
                    }))
                  }
                  style={[
                    styles.stepBox,
                    {
                      backgroundColor: isDone
                        ? palette.sageSoft
                        : isActive
                          ? palette.accentSoft
                          : palette.bg,
                      borderColor: isDone
                        ? palette.sage
                        : isActive
                          ? palette.accent
                          : palette.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.stepChar,
                      {
                        color: isDone
                          ? palette.sage
                          : isActive
                            ? palette.accent
                            : palette.inkMuted,
                      },
                    ]}
                  >
                    {isDone || isActive ? ch : '□'}
                  </Text>
                </Pressable>
                {idx < targets.length - 1 ? (
                  <Text style={{ color: palette.inkFaint }}>→</Text>
                ) : null}
              </React.Fragment>
            );
          })}
        </View>

        <View style={styles.controlsGrid}>
          <Pressable
            onPress={() => patchSession((prev) => ({ ghostTrigger: prev.ghostTrigger + 1 }))}
            style={[styles.ctrlBtn, { borderColor: palette.borderStrong }]}
          >
            <Play size={14} color={palette.accent} />
            <Text style={[styles.ctrlText, { color: palette.ink }]}>Ghost Demo</Text>
          </Pressable>

          <Pressable
            onPress={() =>
              patchSession((prev) => ({
                completedChars: prev.completedChars.map((done, idx) =>
                  idx === prev.charIdx ? false : done,
                ),
                showOverlay: false,
                canvasResetKey: prev.canvasResetKey + 1,
              }))
            }
            style={[styles.ctrlBtn, { borderColor: palette.borderStrong }]}
          >
            <RotateCcw size={14} color={palette.ink} />
            <Text style={[styles.ctrlText, { color: palette.ink }]}>Clear</Text>
          </Pressable>

          <Pressable
            onPress={() => void updateSettings({ pencilOnly: !settings.pencilOnly })}
            style={[
              styles.ctrlBtn,
              {
                borderColor: settings.pencilOnly ? palette.accent : palette.borderStrong,
                backgroundColor: settings.pencilOnly ? palette.accentSoft : 'transparent',
              },
            ]}
          >
            <PenTool size={14} color={settings.pencilOnly ? palette.accent : palette.ink} />
            <Text
              style={[
                styles.ctrlText,
                { color: settings.pencilOnly ? palette.accent : palette.ink },
              ]}
            >
              Pencil Only
            </Text>
          </Pressable>

          {currentItem.phase !== 'hiragana' && currentItem.phase !== 'katakana' ? (
            <Pressable
              onPress={() => void updateSettings({ writeFullWord: !settings.writeFullWord })}
              style={[
                styles.ctrlBtn,
                {
                  borderColor: settings.writeFullWord ? palette.sage : palette.borderStrong,
                  backgroundColor: settings.writeFullWord ? palette.sageSoft : 'transparent',
                },
              ]}
            >
              <Text
                style={[
                  styles.ctrlText,
                  { color: settings.writeFullWord ? palette.sage : palette.ink },
                ]}
              >
                Full Word
              </Text>
            </Pressable>
          ) : null}

          {isSplit ? (
            <Pressable
              onPress={() => void updateSettings({ leftHanded: !settings.leftHanded })}
              style={[
                styles.ctrlBtn,
                {
                  borderColor: settings.leftHanded ? palette.accent : palette.borderStrong,
                  backgroundColor: settings.leftHanded ? palette.accentSoft : 'transparent',
                },
              ]}
            >
              <ArrowLeftRight
                size={14}
                color={settings.leftHanded ? palette.accent : palette.ink}
              />
              <Text
                style={[
                  styles.ctrlText,
                  { color: settings.leftHanded ? palette.accent : palette.ink },
                ]}
              >
                {settings.leftHanded ? 'Left-Handed' : 'Flip Side'}
              </Text>
            </Pressable>
          ) : null}
        </View>

        {isCurrentCharDone ? (
          <View style={[styles.doneBanner, { borderTopColor: palette.border }]}>
            <View style={styles.doneHeader}>
              <Text style={[styles.doneTitle, { color: palette.sage }]}>
                Character <Text style={{ fontFamily: FONTS.jpSemiBold }}>{activeChar}</Text>{' '}
                complete
              </Text>
              <Pressable
                onPress={() => patchSession((prev) => ({ showOverlay: !prev.showOverlay }))}
                style={[
                  styles.ctrlBtn,
                  {
                    borderColor: showOverlay ? palette.accent : palette.borderStrong,
                    backgroundColor: showOverlay ? palette.accentSoft : 'transparent',
                  },
                ]}
              >
                <Eye size={14} color={showOverlay ? palette.accent : palette.ink} />
                <Text
                  style={[
                    styles.ctrlText,
                    { color: showOverlay ? palette.accent : palette.ink },
                  ]}
                >
                  {showOverlay ? 'Hide Guide' : 'Reference Overlay'}
                </Text>
              </Pressable>
            </View>

            {!allTargetsDone && charIdx + 1 < targets.length ? (
              <Pressable
                onPress={handleNextChar}
                style={[styles.primaryBtn, { backgroundColor: palette.indigo }]}
              >
                <Text style={[styles.primaryBtnText, { color: palette.indigoInk }]}>
                  Next Character (
                  <Text style={{ fontFamily: FONTS.jpSemiBold }}>{targets[charIdx + 1]}</Text>)
                </Text>
                <ArrowRight size={15} color={palette.indigoInk} />
              </Pressable>
            ) : null}

            {allTargetsDone ? (
              <View style={styles.rateSection}>
                <Text style={[styles.ratePrompt, { color: palette.inkMuted }]}>
                  Rate how easily you recalled{' '}
                  <Text style={{ fontFamily: FONTS.jpRegular }}>{currentItem.surface}</Text>:
                </Text>
                <RatingBar palette={palette} onRate={handleRate} disabled={submitting} />
              </View>
            ) : null}
          </View>
        ) : null}
      </View>
    </View>
  );

  const canvasPanel = (
    <View style={styles.canvasColumn}>
      <PencilCanvas
        key={`${currentItem.id}-${charIdx}-${canvasResetKey}`}
        char={activeChar}
        strokes={activeStrokes}
        palette={palette}
        pencilOnly={settings.pencilOnly}
        size={canvasSize}
        showReferenceOverlay={showOverlay}
        ghostTrigger={ghostTrigger}
        onCharacterComplete={handleCharacterComplete}
      />
    </View>
  );

  return (
    <ScrollView
      style={[styles.scroll, { backgroundColor: palette.bg }]}
      contentContainerStyle={styles.container}
    >
      <View
        style={[
          styles.layout,
          isSplit && {
            flexDirection: settings.leftHanded ? 'row-reverse' : 'row',
            alignItems: 'flex-start',
          },
        ]}
      >
        {infoPanel}
        {canvasPanel}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
  },
  container: {
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 34,
    maxWidth: 1080,
    width: '100%',
    alignSelf: 'center',
  },
  layout: {
    flexDirection: 'column',
    gap: 18,
    alignItems: 'center',
  },
  infoColumn: {
    width: '100%',
    maxWidth: 480,
  },
  infoColumnSplit: {
    flex: 1,
    maxWidth: 460,
  },
  canvasColumn: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: {
    borderRadius: 5,
    borderWidth: 1,
    padding: 18,
    gap: 14,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  phaseTag: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 4,
  },
  phaseTagText: {
    fontFamily: FONTS.sansMedium,
    fontSize: 12,
  },
  queueText: {
    fontFamily: FONTS.sansMedium,
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
  backLink: {
    fontFamily: FONTS.sansMedium,
    fontSize: 12,
  },
  meaning: {
    fontFamily: FONTS.serifBold,
    fontSize: 24,
  },
  readingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  reading: {
    fontFamily: FONTS.jpRegular,
    fontSize: 17,
    flex: 1,
  },
  iconBtn: {
    width: 34,
    height: 34,
    borderRadius: 4,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    paddingVertical: 4,
  },
  stepBox: {
    width: 44,
    height: 44,
    borderRadius: 4,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepChar: {
    fontFamily: FONTS.jpSemiBold,
    fontSize: 22,
  },
  controlsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  ctrlBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 4,
    borderWidth: 1,
  },
  ctrlText: {
    fontFamily: FONTS.sansMedium,
    fontSize: 12,
  },
  doneBanner: {
    borderTopWidth: 1,
    paddingTop: 14,
    gap: 12,
  },
  doneHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  doneTitle: {
    fontFamily: FONTS.sansMedium,
    fontSize: 14,
  },
  rateSection: {
    gap: 8,
  },
  ratePrompt: {
    fontFamily: FONTS.sansRegular,
    fontSize: 12,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    paddingHorizontal: 16,
    borderRadius: 4,
  },
  primaryBtnText: {
    fontFamily: FONTS.sansMedium,
    fontSize: 14,
  },
  emptyWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  emptyCard: {
    maxWidth: 420,
    width: '100%',
    borderRadius: 5,
    borderWidth: 1,
    padding: 28,
    alignItems: 'center',
    gap: 12,
  },
  emptyTitle: {
    fontFamily: FONTS.serifBold,
    fontSize: 21,
  },
  emptyBody: {
    fontFamily: FONTS.sansRegular,
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
});
