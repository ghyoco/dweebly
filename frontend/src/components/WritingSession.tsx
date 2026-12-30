import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Image,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type TextProps,
  type ViewProps,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import {
  ArrowLeftRight,
  ArrowRight,
  Check,
  Eye,
  Infinity as Unlimited,
  PenTool,
  Play,
  RotateCcw,
  SkipForward,
  Volume2,
  X,
} from 'lucide-react-native';
import {
  buildWordFurigana,
  canAnswerInHiragana,
  cardKey,
  getAnswerChars,
  getWritingTargets,
  type LearningItem,
  type Rating,
} from '../engine';
import { speakJapanese, stopSpeech } from '../audio/speech';
import { FuriganaText } from './FuriganaText';
import { PencilCanvas } from './PencilCanvas';
import { RatingBar } from './RatingBar';
import { PracticeRecap } from './PracticeRecap';
import { scenes } from './Scenery';
import { ShinkaiAmbientWash } from './ShinkaiMotifs';
import { ShinkaiPressable } from './ShinkaiPressable';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { useApp } from '../state/AppContext';
import { cardShadowStyle, FONTS, PHASE_META, type ThemePalette } from '../theme/tokens';

const WEB_MAIN_PROPS: Partial<ViewProps> =
  Platform.OS === 'web' ? ({ role: 'main' } as Partial<ViewProps>) : {};

const JA_TEXT_PROPS: Partial<TextProps> =
  Platform.OS === 'web' ? ({ lang: 'ja' } as Partial<TextProps>) : {};

function webHeadingProps(level: 1 | 2): Partial<TextProps> {
  return Platform.OS === 'web'
    ? ({ accessibilityRole: 'header', 'aria-level': level } as Partial<TextProps>)
    : { accessibilityRole: 'header' };
}

function speakSafe(text: string): void {
  speakJapanese(text).catch((err) => {
    console.warn('[Write] Speech playback failed:', err);
  });
}

function useWritingSound(key: string, reading?: string) {
  const played = useRef<string | null>(null);
  useFocusEffect(useCallback(() => {
    if (!reading) return;
    if (played.current !== key) {
      played.current = key;
      speakSafe(reading);
    }
    return stopSpeech;
  }, [key, reading]));
}

interface WriteSessionState {
  key: string;
  roundIdx: number;
  completedRounds: number;
  charIdx: number;
  completedChars: boolean[];
  autoAdvancePaused: boolean;
  showOverlay: boolean;
  ghostTrigger: number;
  canvasResetKey: number;
}

function createSessionBase(key: string, targetCount: number): WriteSessionState {
  return {
    key,
    roundIdx: 0,
    completedRounds: 0,
    charIdx: 0,
    completedChars: Array.from({ length: targetCount }, () => false),
    autoAdvancePaused: false,
    showOverlay: false,
    ghostTrigger: 0,
    canvasResetKey: 0,
  };
}

function advanceSessionStep(
  prev: WriteSessionState,
  targets: readonly string[],
  repsTarget: number,
): Partial<WriteSessionState> {
  if (prev.charIdx + 1 < targets.length) {
    return {
      charIdx: prev.charIdx + 1,
      showOverlay: false,
      ghostTrigger: 0,
      canvasResetKey: 0,
      autoAdvancePaused: false,
    };
  }
  if (prev.roundIdx + 1 < repsTarget) {
    return {
      roundIdx: prev.roundIdx + 1,
      charIdx: 0,
      completedChars: targets.map(() => false),
      showOverlay: false,
      ghostTrigger: 0,
      canvasResetKey: 0,
      autoAdvancePaused: false,
    };
  }
  return {};
}

function completionLabel(reps: number): string {
  return reps === 1 ? 'Writing complete' : `All ${reps} reps complete`;
}

function RepTrackerRow({
  repsTarget,
  roundIdx,
  completedRounds,
  allRepsDone,
  palette,
  compact,
}: {
  repsTarget: number;
  roundIdx: number;
  completedRounds: number;
  allRepsDone: boolean;
  palette: ThemePalette;
  compact: boolean;
}): React.JSX.Element {
  return (
    <View style={styles.repRow}>
      <Text style={[styles.repLabel, { color: allRepsDone ? palette.success : palette.ink }]}>
        {allRepsDone ? completionLabel(repsTarget) : `Rep ${roundIdx + 1} of ${repsTarget}`}
      </Text>
      <View style={styles.repPips}>
        {Array.from({ length: repsTarget }, (_, idx) => {
          const isDone = idx < completedRounds;
          const isActive = !allRepsDone && idx === roundIdx;
          const bg = isDone ? palette.successSoft : isActive ? palette.primarySoft : palette.bg;
          const border = isDone ? palette.success : isActive ? palette.primary : palette.border;
          return (
            <View
              key={idx}
              accessibilityLabel={`Rep ${idx + 1}: ${isDone ? 'complete' : isActive ? 'current' : 'upcoming'}`}
              style={[
                compact ? styles.repPipCompact : styles.repPip,
                { backgroundColor: bg, borderColor: border },
              ]}
            >
              {isDone ? (
                <Check size={12} color={palette.success} strokeWidth={2.5} />
              ) : (
                <Text
                  style={[
                    styles.repPipText,
                    { color: isActive ? palette.primary : palette.inkMuted },
                  ]}
                >
                  {idx + 1}
                </Text>
              )}
            </View>
          );
        })}
      </View>
    </View>
  );
}

function CharStepperRow({
  targets,
  charIdx,
  completedChars,
  palette,
  compact,
  onSelectChar,
}: {
  targets: readonly string[];
  charIdx: number;
  completedChars: readonly boolean[];
  palette: ThemePalette;
  compact: boolean;
  onSelectChar: (idx: number) => void;
}): React.JSX.Element {
  return (
    <View style={[styles.stepperRow, compact && styles.stepperRowCompact]}>
      {targets.map((ch, idx) => {
        const isActive = idx === charIdx;
        const isDone = Boolean(completedChars[idx]);
        const bg = isDone ? palette.successSoft : isActive ? palette.primarySoft : palette.bg;
        const border = isDone ? palette.success : isActive ? palette.primary : palette.border;
        const fg = isDone ? palette.success : isActive ? palette.primary : palette.inkSubtle;
        return (
          <React.Fragment key={`${ch}-${idx}`}>
            <ShinkaiPressable
              onPress={() => onSelectChar(idx)}
              accessibilityState={{ selected: isActive }}
              accessibilityLabel={`Character ${idx + 1}: ${isDone ? `${ch}, complete` : isActive ? `${ch}, active` : 'upcoming'}`}
              style={[
                compact ? styles.stepBoxCompact : styles.stepBox,
                { backgroundColor: bg, borderColor: border },
              ]}
            >
              <Text
                style={[compact ? styles.stepCharCompact : styles.stepChar, { color: fg }]}
                {...JA_TEXT_PROPS}
              >
                {isDone || isActive ? ch : '□'}
              </Text>
              {isDone ? (
                <View style={styles.stepCheckBadge} pointerEvents="none">
                  <Check size={10} color={palette.success} strokeWidth={2.75} />
                </View>
              ) : null}
            </ShinkaiPressable>
            {idx < targets.length - 1 ? (
              <Text style={[styles.stepArrow, { color: palette.inkSubtle }]}>→</Text>
            ) : null}
          </React.Fragment>
        );
      })}
    </View>
  );
}

function WriteControlBar({
  itemPhase,
  isSplit,
  pencilOnly,
  writeFullWord,
  canUseHiragana,
  useHiragana,
  leftHanded,
  autoAdvanceEnabled,
  palette,
  onPlayStroke,
  onGuide,
  guide,
  onClear,
  onToggleAutoNext,
  onTogglePencilOnly,
  onToggleFullWord,
  onToggleHiragana,
  onToggleLeftHanded,
}: {
  itemPhase: LearningItem['phase'];
  isSplit: boolean;
  pencilOnly: boolean;
  writeFullWord: boolean;
  canUseHiragana: boolean;
  useHiragana: boolean;
  leftHanded: boolean;
  autoAdvanceEnabled: boolean;
  palette: ThemePalette;
  onPlayStroke: () => void;
  onGuide: () => void;
  guide: boolean;
  onClear: () => void;
  onToggleAutoNext: () => void;
  onTogglePencilOnly: () => void;
  onToggleFullWord: () => void;
  onToggleHiragana: () => void;
  onToggleLeftHanded: () => void;
}): React.JSX.Element {
  const showFullWord = itemPhase !== 'hiragana' && itemPhase !== 'katakana' && !useHiragana;
  return (
    <View style={styles.controlsGrid}>
      <ShinkaiPressable
        onPress={onPlayStroke}
        style={[
          styles.ctrlBtn,
          { backgroundColor: palette.surfaceAlt, borderColor: palette.borderStrong },
        ]}
      >
        <Play size={14} color={palette.primary} strokeWidth={1.75} />
        <Text style={[styles.ctrlText, { color: palette.ink }]}>Play stroke</Text>
      </ShinkaiPressable>
      <ShinkaiPressable
        onPress={onGuide}
        accessibilityState={{ selected: guide }}
        style={[styles.ctrlBtn, {
          borderColor: guide ? palette.primary : palette.borderStrong,
          backgroundColor: guide ? palette.primarySoft : palette.surface,
        }]}
      >
        <Eye size={15} color={guide ? palette.primary : palette.ink} />
        <Text style={[styles.ctrlText, { color: guide ? palette.primary : palette.ink }]}>Trace</Text>
      </ShinkaiPressable>
      <ShinkaiPressable
        onPress={onClear}
        style={[
          styles.ctrlBtn,
          { backgroundColor: palette.surface, borderColor: palette.borderStrong },
        ]}
      >
        <RotateCcw size={14} color={palette.ink} strokeWidth={1.75} />
        <Text style={[styles.ctrlText, { color: palette.ink }]}>Clear</Text>
      </ShinkaiPressable>
      <ShinkaiPressable
        onPress={onToggleAutoNext}
        accessibilityState={{ selected: autoAdvanceEnabled }}
        style={[
          styles.ctrlBtn,
          {
            borderColor: autoAdvanceEnabled ? palette.primary : palette.borderStrong,
            backgroundColor: autoAdvanceEnabled ? palette.primarySoft : palette.surface,
          },
        ]}
      >
        <SkipForward
          size={14}
          color={autoAdvanceEnabled ? palette.primary : palette.ink}
          strokeWidth={1.75}
        />
        <Text style={[styles.ctrlText, { color: autoAdvanceEnabled ? palette.primary : palette.ink }]}>
          Auto-next
        </Text>
      </ShinkaiPressable>
      <ShinkaiPressable
        onPress={onTogglePencilOnly}
        accessibilityState={{ selected: pencilOnly }}
        style={[
          styles.ctrlBtn,
          {
            borderColor: pencilOnly ? palette.primary : palette.borderStrong,
            backgroundColor: pencilOnly ? palette.primarySoft : palette.surface,
          },
        ]}
      >
        <PenTool size={14} color={pencilOnly ? palette.primary : palette.ink} strokeWidth={1.75} />
        <Text style={[styles.ctrlText, { color: pencilOnly ? palette.primary : palette.ink }]}>
          Pencil only
        </Text>
      </ShinkaiPressable>
      {showFullWord ? (
        <ShinkaiPressable
          onPress={onToggleFullWord}
          accessibilityState={{ selected: writeFullWord }}
          style={[
            styles.ctrlBtn,
            {
              borderColor: writeFullWord ? palette.primary : palette.borderStrong,
              backgroundColor: writeFullWord ? palette.primarySoft : palette.surface,
            },
          ]}
        >
          <Text style={[styles.ctrlText, { color: writeFullWord ? palette.primary : palette.ink }]}>
            Full word
          </Text>
        </ShinkaiPressable>
      ) : null}
      {canUseHiragana ? (
        <ShinkaiPressable
          onPress={onToggleHiragana}
          accessibilityState={{ selected: useHiragana }}
          accessibilityHint="Practice writing this word in hiragana instead of kanji"
          style={[
            styles.ctrlBtn,
            {
              borderColor: useHiragana ? palette.primary : palette.borderStrong,
              backgroundColor: useHiragana ? palette.primarySoft : palette.surface,
            },
          ]}
        >
          <Text style={[styles.ctrlText, { color: useHiragana ? palette.primary : palette.ink }]}>
            Hiragana
          </Text>
        </ShinkaiPressable>
      ) : null}
      {isSplit ? (
        <ShinkaiPressable
          onPress={onToggleLeftHanded}
          accessibilityState={{ selected: leftHanded }}
          accessibilityHint="Swap the writing canvas between left and right columns"
          style={[
            styles.ctrlBtn,
            {
              borderColor: leftHanded ? palette.primary : palette.borderStrong,
              backgroundColor: leftHanded ? palette.primarySoft : palette.surface,
            },
          ]}
        >
          <ArrowLeftRight
            size={14}
            color={leftHanded ? palette.primary : palette.ink}
            strokeWidth={1.75}
          />
          <Text style={[styles.ctrlText, { color: leftHanded ? palette.primary : palette.ink }]}>
            Switch side
          </Text>
        </ShinkaiPressable>
      ) : null}
    </View>
  );
}

function CompletionBanner({
  item,
  useHiragana,
  showFurigana,
  activeChar,
  nextChar,
  repsTarget,
  roundIdx,
  allRepsDone,
  hasNextChar,
  hasNextRep,
  showOverlay,
  submitting,
  reviewError,
  palette,
  position,
  onToggleOverlay,
  onAdvanceNow,
  onRate,
}: {
  item: LearningItem;
  useHiragana: boolean;
  showFurigana: boolean;
  activeChar: string;
  nextChar: string | undefined;
  repsTarget: number;
  roundIdx: number;
  allRepsDone: boolean;
  hasNextChar: boolean;
  hasNextRep: boolean;
  showOverlay: boolean;
  submitting: boolean;
  reviewError: string | null;
  palette: ThemePalette;
  position: 'top' | 'bottom';
  onToggleOverlay: () => void;
  onAdvanceNow: () => void;
  onRate: (rating: Rating) => void;
}): React.JSX.Element {
  return (
    <View
      style={[
        styles.doneBanner,
        position === 'top'
          ? [styles.doneBannerTop, { borderBottomColor: palette.border }]
          : [styles.doneBannerBottom, { borderTopColor: palette.border }],
      ]}
    >
      <View style={styles.doneHeader}>
        <View style={styles.doneTitleRow} accessibilityLiveRegion="polite">
          <Check size={15} color={palette.success} strokeWidth={2.5} />
          <Text style={[styles.doneTitle, { color: palette.success }]}>
            {allRepsDone ? (
              completionLabel(repsTarget)
            ) : hasNextChar ? (
              <>
                Character{' '}
                <Text style={styles.jpSemiBoldInline} {...JA_TEXT_PROPS}>
                  {activeChar}
                </Text>{' '}
                complete
              </>
            ) : (
              `Rep ${roundIdx + 1} of ${repsTarget} complete`
            )}
          </Text>
        </View>
        <ShinkaiPressable
          onPress={onToggleOverlay}
          accessibilityState={{ selected: showOverlay }}
          style={[
            styles.ctrlBtn,
            {
              borderColor: showOverlay ? palette.primary : palette.borderStrong,
              backgroundColor: showOverlay ? palette.primarySoft : palette.surface,
            },
          ]}
        >
          <Eye size={14} color={showOverlay ? palette.primary : palette.ink} strokeWidth={1.75} />
          <Text style={[styles.ctrlText, { color: showOverlay ? palette.primary : palette.ink }]}>
            {showOverlay ? 'Hide guide' : 'Show guide'}
          </Text>
        </ShinkaiPressable>
      </View>
      {!allRepsDone && (hasNextChar || hasNextRep) ? (
        <ShinkaiPressable
          onPress={onAdvanceNow}
          style={[styles.primaryBtn, { backgroundColor: palette.primary }]}
        >
          <Text style={[styles.primaryBtnText, { color: palette.primaryInk }]}>
            {hasNextChar && nextChar ? (
              <>
                Next character (
                <Text style={styles.jpSemiBoldInline} {...JA_TEXT_PROPS}>
                  {nextChar}
                </Text>
                )
              </>
            ) : (
              `Next rep (${roundIdx + 2} of ${repsTarget})`
            )}
          </Text>
          <ArrowRight size={15} color={palette.primaryInk} strokeWidth={1.75} />
        </ShinkaiPressable>
      ) : null}
      {allRepsDone ? (
        <View style={styles.rateSection}>
          <View style={styles.ratePromptRow}>
            <Text style={[styles.ratePrompt, { color: palette.inkMuted }]}>
              Rate how easily you recalled
            </Text>
            {useHiragana ? (
              <Text
                style={[styles.ratePrompt, styles.jpRegularInline, { color: palette.inkMuted }]}
                {...JA_TEXT_PROPS}
              >
                {item.reading}
              </Text>
            ) : (
              <FuriganaText
                segments={buildWordFurigana(item.surface, item.reading)}
                showFurigana={showFurigana}
                align="left"
                textStyle={[styles.ratePrompt, styles.jpRegularInline, { color: palette.inkMuted }]}
                furiganaColor={palette.inkSubtle}
                furiganaSize={10}
              />
            )}
          </View>
          <RatingBar itemId={item.id} mode="writing" palette={palette} onRate={onRate} disabled={submitting} />
          {reviewError ? (
            <Text
              accessibilityLiveRegion="polite"
              style={[styles.errorText, { color: palette.danger }]}
            >
              {reviewError}
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

export function useWritingOptions() {
  const { events } = useApp();
  const [trace, setTrace] = useState(() => !events.some(event => event.mode === 'writing' && !event.skippedKnown));
  const [autoAdvancePref, setAutoAdvancePref] = useState<boolean | null>(null);
  const [writeHiragana, setWriteHiragana] = useState(false);
  return { trace, setTrace, autoAdvancePref, setAutoAdvancePref, writeHiragana, setWriteHiragana };
}

export type WritingOptions = ReturnType<typeof useWritingOptions>;

type WritingStep = {
  item: LearningItem;
  caption: string;
  onClose: () => void;
  onRated: (rating: Rating, ms: number) => void;
};

function PromptHeaderBlock({
  item,
  useHiragana,
  isFreePractice,
  remaining,
  palette,
  compact,
  onBackToQueue,
  step,
}: {
  item: LearningItem;
  useHiragana: boolean;
  isFreePractice: boolean;
  remaining: number;
  palette: ThemePalette;
  compact: boolean;
  onBackToQueue: () => void;
  step?: WritingStep;
}): React.JSX.Element {
  const router = useRouter();
  return (
    <View style={compact ? styles.promptBlockCompact : styles.promptBlock}>
      <View style={styles.metaRow}>
        <View
          style={[
            styles.phaseTag,
            { backgroundColor: palette.primarySoft, borderColor: palette.border },
          ]}
        >
          <Text style={[styles.phaseTagText, { color: palette.primary }]}>
            {isFreePractice ? 'Free practice' : PHASE_META[item.phase].label}
          </Text>
        </View>
        {useHiragana ? (
          <View
            style={[
              styles.phaseTag,
              { backgroundColor: palette.accentSoft, borderColor: palette.border },
            ]}
          >
            <Text style={[styles.phaseTagText, { color: palette.accent }]}>Hiragana</Text>
          </View>
        ) : null}
        {!isFreePractice && (
          <Text style={[styles.queueText, { color: palette.inkMuted, flexShrink: 1 }]}>{step?.caption ?? remaining + ' left'}</Text>
        )}
        {step ? (
          <ShinkaiPressable onPress={step.onClose} accessibilityLabel="End practice" style={styles.close}>
            <X size={19} color={palette.ink} />
          </ShinkaiPressable>
        ) : !isFreePractice ? (
          <ShinkaiPressable onPress={() => router.navigate('/unlimited')}
            accessibilityLabel="Unlimited writing" style={styles.unlimited}>
            <Unlimited size={16} color={palette.primary} />
            <Text style={[styles.backLink, { color: palette.primary }]}>Unlimited</Text>
          </ShinkaiPressable>
        ) : (
          <ShinkaiPressable
            onPress={onBackToQueue}
            style={[styles.backLinkBtn, { borderColor: palette.borderStrong }]}
          >
            <Text style={[styles.backLink, { color: palette.primary }]}>Back to daily queue</Text>
          </ShinkaiPressable>
        )}
      </View>
      <View style={styles.readingRow}>
        <View style={styles.promptTextCol}>
          <Text
            style={[compact ? styles.meaningCompact : styles.meaning, { color: palette.ink }]}
            selectable
            numberOfLines={compact ? 1 : undefined}
            {...webHeadingProps(1)}
          >
            {item.meaning}
          </Text>
          <Text
            style={[compact ? styles.readingCompact : styles.reading, { color: palette.inkMuted }]}
            selectable
            numberOfLines={compact ? 1 : undefined}
          >
            <Text {...JA_TEXT_PROPS}>{item.reading}</Text> · {item.romaji}
          </Text>
        </View>
        <ShinkaiPressable
          onPress={() => speakSafe(item.reading || item.surface)}
          accessibilityLabel={`Pronounce ${item.reading || item.surface}`}
          style={[
            styles.audioIconBtn,
            { backgroundColor: palette.surfaceAlt, borderColor: palette.borderStrong },
          ]}
        >
          <Volume2 size={17} color={palette.ink} strokeWidth={1.75} />
        </ShinkaiPressable>
      </View>
    </View>
  );
}

export function WritingSession({ itemId, step, options }: {
  itemId?: string; step?: WritingStep; options: WritingOptions;
}): React.JSX.Element {
  const router = useRouter();
  const { width, height } = useWindowDimensions();
  const reducedMotion = useReducedMotion();
  const {
    palette,
    cardStates,
    dataset,
    settings,
    writingQueue,
    masteredChars,
    recordReview,
    updateSettings,
  } = useApp();

  const freeItem = useMemo(
    () => (itemId ? dataset.items.find((it) => it.id === itemId) : undefined),
    [dataset.items, itemId],
  );
  const currentItem = step?.item ?? freeItem ?? writingQueue.queue[0];
  const isFreePractice = Boolean(freeItem);
  const repsTarget = Math.max(1, settings.writingRepsPerItem);

  const { trace, setTrace, autoAdvancePref, setAutoAdvancePref, writeHiragana, setWriteHiragana } = options;
  const canUseHiragana = Boolean(
    currentItem &&
    currentItem.phase !== 'hiragana' &&
    currentItem.phase !== 'katakana' &&
    currentItem.surface !== currentItem.reading &&
    canAnswerInHiragana(currentItem, dataset.strokes),
  );
  const useHiragana = writeHiragana && canUseHiragana;

  const targets = useMemo(() => {
    if (!currentItem) return [];
    if (useHiragana) return getAnswerChars(currentItem, 'hiragana', dataset.strokes);
    return getWritingTargets(currentItem, masteredChars, settings.writeFullWord);
  }, [currentItem, dataset.strokes, masteredChars, settings.writeFullWord, useHiragana]);

  // A successful free practice rating is saved before the router returns to the daily queue.
  const [freeAttempt, setFreeAttempt] = useState(0);
  const dailyAttempt = currentItem ? cardStates.get(cardKey(currentItem.id, 'writing'))?.reps ?? 0 : 0;
  const promptKey = `${currentItem?.id ?? ''}:${isFreePractice ? 'free-' + freeAttempt : dailyAttempt}`;
  const sessionKey = `${promptKey}:${settings.writeFullWord}:${useHiragana}:${repsTarget}:${targets.join('')}`;
  useWritingSound(promptKey, currentItem?.reading);
  const [session, setSession] = useState<WriteSessionState>(() =>
    createSessionBase(sessionKey, targets.length),
  );
  const [submitting, setSubmitting] = useState(false);
  const [reviewErrorState, setReviewErrorState] = useState<{
    key: string;
    message: string;
  } | null>(null);
  const itemStartedAt = useRef<number>(0);

  const autoAdvanceEnabled = autoAdvancePref ?? !reducedMotion;
  const reviewError = reviewErrorState?.key === sessionKey ? reviewErrorState.message : null;
  const activeSession =
    session.key === sessionKey ? session : createSessionBase(sessionKey, targets.length);
  const {
    roundIdx,
    completedRounds,
    charIdx,
    completedChars,
    autoAdvancePaused,
    showOverlay,
    ghostTrigger,
    canvasResetKey,
  } = activeSession;

  const isCurrentCharDone = Boolean(completedChars[charIdx]);
  const allRepsDone = completedRounds >= repsTarget;

  useEffect(() => {
    itemStartedAt.current = Date.now();
  }, [sessionKey]);

  const patchSession = (updater: (prev: WriteSessionState) => Partial<WriteSessionState>) => {
    setSession((prev) => {
      const base = prev.key === sessionKey ? prev : createSessionBase(sessionKey, targets.length);
      return { ...base, ...updater(base), key: sessionKey };
    });
  };

  useEffect(() => {
    if (!currentItem || !isCurrentCharDone || allRepsDone || autoAdvancePaused || !autoAdvanceEnabled) {
      return;
    }
    const timer = setTimeout(() => {
      patchSession((prev) => advanceSessionStep(prev, targets, repsTarget));
    }, 900);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    allRepsDone,
    autoAdvanceEnabled,
    autoAdvancePaused,
    charIdx,
    currentItem,
    isCurrentCharDone,
    repsTarget,
    roundIdx,
    sessionKey,
    targets.length,
  ]);

  const isSplit = width >= 768;
  const canvasSize = isSplit
    ? Math.max(
        280,
        Math.min(450, Math.floor(height - 170), Math.floor((Math.min(width, 1040) - 80) * 0.48)),
      )
    : Math.max(220, Math.min(340, Math.floor(width - 36), Math.floor(height - 255)));

  if (!currentItem) return <PracticeRecap activity="writing" />;

  const activeChar = targets[charIdx] ?? targets[0] ?? currentItem.surface[0] ?? '';
  const activeStrokes = dataset.strokes[activeChar];
  const hasNextChar = charIdx + 1 < targets.length;
  const hasNextRep = roundIdx + 1 < repsTarget;

  const handleCharacterComplete = () => {
    patchSession((prev) => {
      const nextCompleted = prev.completedChars.map((done, idx) =>
        idx === prev.charIdx ? true : done,
      );
      const roundDone = nextCompleted.length > 0 && nextCompleted.every(Boolean);
      const nextCompletedRounds = roundDone
        ? Math.max(prev.completedRounds, Math.min(repsTarget, prev.roundIdx + 1))
        : prev.completedRounds;
      return { completedChars: nextCompleted, completedRounds: nextCompletedRounds };
    });
  };

  const selectCharacter = (idx: number) => {
    if (idx === charIdx) return;
    patchSession(() => ({
      charIdx: idx, ghostTrigger: 0, canvasResetKey: 0, showOverlay: false, autoAdvancePaused: false,
    }));
  };

  const handleClearCurrent = () => {
    patchSession((prev) => ({
      completedChars: prev.completedChars.map((done, idx) => (idx === prev.charIdx ? false : done)),
      completedRounds: Math.min(prev.completedRounds, prev.roundIdx),
      autoAdvancePaused: false,
      showOverlay: false,
      ghostTrigger: 0,
      canvasResetKey: prev.canvasResetKey + 1,
    }));
  };

  const handleRate = async (rating: Rating) => {
    if (submitting) return;
    setSubmitting(true);
    setReviewErrorState(null);
    try {
      const elapsed = Date.now() - itemStartedAt.current;
      await recordReview(currentItem.id, 'writing', rating, elapsed);
      if (step) {
        // Again increments the attempt key and immediately restarts these strokes.
        if (rating !== 1) step.onRated(rating, elapsed);
      } else if (isFreePractice) {
        if (rating === 1) setFreeAttempt(n => n + 1);
        else router.replace('/write');
      }
    } catch (err) {
      console.error('[Write] Failed to save writing review:', err);
      setReviewErrorState({
        key: sessionKey,
        message: 'Could not save your rating. Try again.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const controlsNode = (
    <WriteControlBar
      itemPhase={currentItem.phase}
      isSplit={isSplit}
      pencilOnly={settings.pencilOnly}
      writeFullWord={settings.writeFullWord}
      canUseHiragana={canUseHiragana}
      useHiragana={useHiragana}
      leftHanded={settings.leftHanded}
      autoAdvanceEnabled={autoAdvanceEnabled}
      palette={palette}
      guide={trace}
      onGuide={() => setTrace(value => !value)}
      onPlayStroke={() => patchSession((prev) => ({ ghostTrigger: prev.ghostTrigger + 1 }))}
      onClear={handleClearCurrent}
      onToggleAutoNext={() => setAutoAdvancePref(!autoAdvanceEnabled)}
      onTogglePencilOnly={() => void updateSettings({ pencilOnly: !settings.pencilOnly })}
      onToggleFullWord={() => void updateSettings({ writeFullWord: !settings.writeFullWord })}
      onToggleHiragana={() => setWriteHiragana((prev) => !prev)}
      onToggleLeftHanded={() => void updateSettings({ leftHanded: !settings.leftHanded })}
    />
  );

  const doneBannerNode = isCurrentCharDone ? (
    <CompletionBanner
      item={currentItem}
      useHiragana={useHiragana}
      showFurigana={settings.showFurigana}
      activeChar={activeChar}
      nextChar={targets[charIdx + 1]}
      repsTarget={repsTarget}
      roundIdx={roundIdx}
      allRepsDone={allRepsDone}
      hasNextChar={hasNextChar}
      hasNextRep={hasNextRep}
      showOverlay={showOverlay}
      submitting={submitting}
      reviewError={reviewError}
      palette={palette}
      position={isSplit ? 'bottom' : 'top'}
      onToggleOverlay={() =>
        patchSession((prev) => {
          const nextShow = !prev.showOverlay;
          return { showOverlay: nextShow, autoAdvancePaused: nextShow ? true : prev.autoAdvancePaused };
        })
      }
      onAdvanceNow={() => patchSession((prev) => advanceSessionStep(prev, targets, repsTarget))}
      onRate={(rating) => void handleRate(rating)}
    />
  ) : null;

  const canvasPanel = (
    <View style={styles.canvasColumn}>
      <PencilCanvas
        key={`${sessionKey}-${roundIdx}-${charIdx}-${canvasResetKey}`}
        char={activeChar}
        strokes={activeStrokes}
        palette={palette}
        pencilOnly={settings.pencilOnly}
        size={canvasSize}
        showReferenceOverlay={isCurrentCharDone ? showOverlay : trace}
        autoDemo={roundIdx === 0 && canvasResetKey === 0 && !isCurrentCharDone}
        ghostTrigger={ghostTrigger}
        onCharacterComplete={handleCharacterComplete}
      />
    </View>
  );

  return (
    <View style={[styles.screen, { backgroundColor: palette.bg }]}>
      <ShinkaiAmbientWash palette={palette} />
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.container, !isSplit && styles.containerCompact]}
        {...WEB_MAIN_PROPS}
      >
        {isSplit ? (
          <View
            style={[
              styles.splitLayout,
              { flexDirection: settings.leftHanded ? 'row-reverse' : 'row' },
            ]}
          >
            <View style={styles.infoColumnSplit}>
              <View style={[styles.card, { backgroundColor: palette.surface }, cardShadowStyle(palette)]}>
                <Image source={scenes.writing} style={styles.writeArt} />
                <PromptHeaderBlock
                  step={step}
                  item={currentItem}
                  useHiragana={useHiragana}
                  isFreePractice={isFreePractice}
                  remaining={writingQueue.queue.length}
                  palette={palette}
                  compact={false}
                  onBackToQueue={() => router.replace('/write')}
                />
                <RepTrackerRow
                  repsTarget={repsTarget}
                  roundIdx={roundIdx}
                  completedRounds={completedRounds}
                  allRepsDone={allRepsDone}
                  palette={palette}
                  compact={false}
                />
                <CharStepperRow
                  targets={targets}
                  charIdx={charIdx}
                  completedChars={completedChars}
                  palette={palette}
                  compact={false}
                  onSelectChar={selectCharacter}
                />
                {controlsNode}
                {doneBannerNode}
              </View>
            </View>
            {canvasPanel}
          </View>
        ) : (
          <View style={styles.mobileLayout}>
            <View
              style={[
                styles.compactHeaderCard,
                { backgroundColor: palette.surface },
                cardShadowStyle(palette),
              ]}
            >
              <PromptHeaderBlock
                step={step}
                item={currentItem}
                useHiragana={useHiragana}
                isFreePractice={isFreePractice}
                remaining={writingQueue.queue.length}
                palette={palette}
                compact
                onBackToQueue={() => router.replace('/write')}
              />
              <View style={styles.mobileProgressInline}>
                <RepTrackerRow
                  repsTarget={repsTarget}
                  roundIdx={roundIdx}
                  completedRounds={completedRounds}
                  allRepsDone={allRepsDone}
                  palette={palette}
                  compact
                />
                <CharStepperRow
                  targets={targets}
                  charIdx={charIdx}
                  completedChars={completedChars}
                  palette={palette}
                  compact
                  onSelectChar={selectCharacter}
                />
              </View>
            </View>
            {canvasPanel}
            <View
              style={[
                styles.mobileControlsCard,
                { backgroundColor: palette.surface },
                cardShadowStyle(palette),
              ]}
            >
              {doneBannerNode}
              {controlsNode}
            </View>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    position: 'relative',
  },
  scroll: {
    flex: 1,
  },
  container: {
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 34,
    maxWidth: 1040,
    width: '100%',
    alignSelf: 'center',
  },
  containerCompact: {
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 28,
  },
  splitLayout: {
    width: '100%',
    alignItems: 'flex-start',
    justifyContent: 'center',
    gap: 24,
  },
  mobileLayout: {
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    alignItems: 'center',
    gap: 10,
  },
  infoColumnSplit: {
    flex: 1,
    maxWidth: 480,
    minWidth: 300,
  },
  canvasColumn: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  writeArt: { width: '100%', height: 96, borderRadius: 14 },
  card: {
    borderRadius: 22,
    padding: 20,
    gap: 16,
  },
  compactHeaderCard: {
    width: '100%',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 8,
  },
  mobileProgressInline: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  mobileControlsCard: {
    width: '100%',
    borderRadius: 14,
    padding: 14,
    gap: 12,
  },
  promptBlock: {
    gap: 10,
  },
  promptBlockCompact: {
    gap: 6,
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  unlimited: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 40, marginLeft: 'auto' },
  close: { alignItems: 'center', justifyContent: 'center', width: 42, height: 42, marginLeft: 'auto' },
  phaseTag: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
  },
  phaseTagText: {
    fontFamily: FONTS.sansMedium,
    fontSize: 12,
    lineHeight: 16,
  },
  queueText: {
    fontFamily: FONTS.sansMedium,
    fontSize: 12,
    lineHeight: 16,
    fontVariant: ['tabular-nums'],
  },
  backLinkBtn: {
    minHeight: 36,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    justifyContent: 'center',
  },
  backLink: {
    fontFamily: FONTS.sansMedium,
    fontSize: 12,
    lineHeight: 16,
  },
  readingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  promptTextCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  meaning: {
    fontFamily: FONTS.serifBold,
    fontSize: 24,
    lineHeight: 30,
  },
  meaningCompact: {
    fontFamily: FONTS.serifBold,
    fontSize: 19,
    lineHeight: 24,
  },
  reading: {
    fontFamily: FONTS.jpRegular,
    fontSize: 17,
    lineHeight: 23,
  },
  readingCompact: {
    fontFamily: FONTS.jpRegular,
    fontSize: 14,
    lineHeight: 19,
  },
  audioIconBtn: {
    minWidth: 40,
    minHeight: 43,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  repRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  repLabel: {
    fontFamily: FONTS.sansMedium,
    fontSize: 12,
    lineHeight: 16,
    fontVariant: ['tabular-nums'],
  },
  repPips: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  repPip: {
    width: 24,
    height: 24,
    borderRadius: 6,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  repPipCompact: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  repPipText: {
    fontFamily: FONTS.sansMedium,
    fontSize: 12,
    lineHeight: 15,
    fontVariant: ['tabular-nums'],
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    paddingVertical: 2,
  },
  stepperRowCompact: {
    gap: 5,
    paddingVertical: 0,
  },
  stepBox: {
    minWidth: 44,
    minHeight: 44,
    borderRadius: 8,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  stepBoxCompact: {
    minWidth: 38,
    minHeight: 38,
    borderRadius: 8,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  stepCheckBadge: {
    position: 'absolute',
    top: 2,
    right: 2,
  },
  stepChar: {
    fontFamily: FONTS.jpSemiBold,
    fontSize: 22,
    lineHeight: 28,
  },
  stepCharCompact: {
    fontFamily: FONTS.jpSemiBold,
    fontSize: 18,
    lineHeight: 22,
  },
  stepArrow: {
    fontFamily: FONTS.sansRegular,
    fontSize: 14,
  },
  controlsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  ctrlBtn: {
    flexGrow: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
  },
  ctrlText: {
    fontFamily: FONTS.sansMedium,
    fontSize: 14,
    lineHeight: 18,
  },
  doneBanner: {
    gap: 12,
  },
  doneBannerBottom: {
    borderTopWidth: 1,
    paddingTop: 14,
  },
  doneBannerTop: {
    borderBottomWidth: 1,
    paddingBottom: 14,
  },
  doneHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  doneTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  doneTitle: {
    fontFamily: FONTS.sansMedium,
    fontSize: 14,
    lineHeight: 20,
    fontVariant: ['tabular-nums'],
  },
  jpSemiBoldInline: {
    fontFamily: FONTS.jpSemiBold,
  },
  jpRegularInline: {
    fontFamily: FONTS.jpRegular,
  },
  rateSection: {
    gap: 8,
  },
  ratePromptRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-end',
    gap: 5,
  },
  ratePrompt: {
    fontFamily: FONTS.sansRegular,
    fontSize: 14,
    lineHeight: 18,
  },
  errorText: {
    fontFamily: FONTS.sansMedium,
    fontSize: 14,
    lineHeight: 18,
    textAlign: 'center',
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
    paddingVertical: 11,
    paddingHorizontal: 18,
    borderRadius: 8,
  },
  primaryBtnText: {
    fontFamily: FONTS.sansMedium,
    fontSize: 14,
    lineHeight: 20,
  },
});
