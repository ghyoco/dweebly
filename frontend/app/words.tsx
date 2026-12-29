import React, { useEffect, useMemo, useRef, useState } from 'react';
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
import { useRouter } from 'expo-router';
import { Check, Eye, EyeOff, HelpCircle, PenTool, Volume2, X } from 'lucide-react-native';
import { FuriganaText } from '../src/components/FuriganaText';
import { PracticeRecap } from '../src/components/PracticeRecap';
import { scenes, Fade } from '../src/components/Scenery';
import {
  buildQuizDistractors,
  buildWordFurigana,
  cardKey,
  type LearningItem,
  type Rating,
} from '../src/engine';
import { speakJapanese } from '../src/audio/speech';
import { ReadingCheck } from '../src/components/ReadingCheck';
import { RatingBar } from '../src/components/RatingBar';
import {
  CometDivider,
  KumihimoCordBar,
  ShinkaiAmbientWash,
} from '../src/components/ShinkaiMotifs';
import { ShinkaiPressable } from '../src/components/ShinkaiPressable';
import { useApp } from '../src/state/AppContext';
import { cardShadowStyle, FONTS, PHASE_META, type ThemePalette } from '../src/theme/tokens';

const WEB_MAIN_PROPS: Partial<ViewProps> =
  Platform.OS === 'web' ? ({ role: 'main' } as Partial<ViewProps>) : {};

const JA_TEXT_PROPS: Partial<TextProps> =
  Platform.OS === 'web' ? ({ lang: 'ja' } as Partial<TextProps>) : {};

function webHeadingProps(level: 1 | 2): Partial<TextProps> {
  return Platform.OS === 'web'
    ? ({ accessibilityRole: 'header', 'aria-level': level } as Partial<TextProps>)
    : { accessibilityRole: 'header' };
}

function deterministicShuffle(items: LearningItem[], seed: string): LearningItem[] {
  const score = (id: string) => {
    let h = 2166136261;
    const key = `${seed}:${id}`;
    for (let i = 0; i < key.length; i += 1) {
      h ^= key.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  };
  return [...items].sort((a, b) => score(a.id) - score(b.id));
}

function speakSafe(text: string): void {
  speakJapanese(text).catch((err) => {
    console.warn('[Words] Speech playback failed:', err);
  });
}

function WordsUtilityBar({
  phaseLabel,
  remaining,
  progress,
  wordsDone,
  wordsTarget,
  showFurigana,
  showRomaji,
  quizMode,
  palette,
  onToggleFurigana,
  onToggleRomaji,
  onToggleQuiz,
}: {
  phaseLabel: string;
  remaining: number;
  progress: number;
  wordsDone: number;
  wordsTarget: number;
  showFurigana: boolean;
  showRomaji: boolean;
  quizMode: boolean;
  palette: ThemePalette;
  onToggleFurigana: () => void;
  onToggleRomaji: () => void;
  onToggleQuiz: () => void;
}): React.JSX.Element {
  const FuriganaIcon = showFurigana ? Eye : EyeOff;
  return (
    <View style={styles.topStack}>
      <View style={styles.topBar}>
        <View style={styles.topLeft}>
          <View
            style={[
              styles.phaseTag,
              { backgroundColor: palette.primarySoft, borderColor: palette.border },
            ]}
          >
            <Text style={[styles.phaseTagText, { color: palette.primary }]}>{phaseLabel}</Text>
          </View>
          <Text style={[styles.remaining, { color: palette.inkMuted }]}>{remaining} left</Text>
        </View>
        <View style={styles.toggles}>
          <ShinkaiPressable
            onPress={onToggleFurigana}
            accessibilityState={{ selected: showFurigana }}
            style={[
              styles.chip,
              {
                backgroundColor: showFurigana ? palette.primarySoft : palette.surface,
                borderColor: showFurigana ? palette.primary : palette.borderStrong,
              },
            ]}
          >
            <FuriganaIcon
              size={14}
              color={showFurigana ? palette.primary : palette.ink}
              strokeWidth={1.75}
            />
            <Text style={[styles.chipText, { color: showFurigana ? palette.primary : palette.ink }]}>
              Furigana
            </Text>
          </ShinkaiPressable>
          <ShinkaiPressable
            onPress={onToggleRomaji}
            accessibilityState={{ selected: showRomaji }}
            style={[
              styles.chip,
              {
                backgroundColor: showRomaji ? palette.primarySoft : palette.surface,
                borderColor: showRomaji ? palette.primary : palette.borderStrong,
              },
            ]}
          >
            <Eye size={14} color={showRomaji ? palette.primary : palette.ink} strokeWidth={1.75} />
            <Text style={[styles.chipText, { color: showRomaji ? palette.primary : palette.ink }]}>
              Romaji
            </Text>
          </ShinkaiPressable>
          <ShinkaiPressable
            onPress={onToggleQuiz}
            accessibilityState={{ selected: quizMode }}
            style={[
              styles.chip,
              {
                backgroundColor: quizMode ? palette.primarySoft : palette.surface,
                borderColor: quizMode ? palette.primary : palette.borderStrong,
              },
            ]}
          >
            <HelpCircle
              size={14}
              color={quizMode ? palette.primary : palette.ink}
              strokeWidth={1.75}
            />
            <Text style={[styles.chipText, { color: quizMode ? palette.primary : palette.ink }]}>
              Quiz
            </Text>
          </ShinkaiPressable>
        </View>
      </View>
      <KumihimoCordBar
        progress={progress}
        palette={palette}
        height={4}
        accessibilityLabel={`Words session progress: ${wordsDone} of ${wordsTarget}`}
      />
    </View>
  );
}

function QuizChoiceRow({
  choice,
  currentItemId,
  selectedChoiceId,
  palette,
  onSelect,
}: {
  choice: LearningItem;
  currentItemId: string;
  selectedChoiceId: string | null;
  palette: ThemePalette;
  onSelect: (choiceId: string) => void;
}): React.JSX.Element {
  const answered = selectedChoiceId !== null;
  const isSelected = selectedChoiceId === choice.id;
  const isCorrect = choice.id === currentItemId;
  const showCorrect = answered && isCorrect;
  const showWrong = answered && isSelected && !isCorrect;

  const borderColor = showCorrect
    ? palette.success
    : showWrong
      ? palette.danger
      : answered
        ? palette.border
        : palette.borderStrong;
  const backgroundColor = showCorrect
    ? palette.successSoft
    : showWrong
      ? palette.dangerSoft
      : palette.bg;

  return (
    <ShinkaiPressable
      disabled={answered}
      onPress={() => onSelect(choice.id)}
      accessibilityState={{ selected: isSelected, disabled: answered }}
      style={[
        styles.choiceBtn,
        { borderColor, backgroundColor, opacity: answered && !isCorrect && !isSelected ? 0.72 : 1 },
      ]}
    >
      <View style={styles.choiceTopRow}>
        <Text style={[styles.choiceMeaning, { color: palette.ink }]}>{choice.meaning}</Text>
        {showCorrect ? <Check size={16} color={palette.success} strokeWidth={2.25} /> : null}
        {showWrong ? <X size={16} color={palette.danger} strokeWidth={2.25} /> : null}
      </View>
      {answered ? (
        <Text style={[styles.choiceReading, { color: palette.inkMuted }]} selectable>
          <Text {...JA_TEXT_PROPS}>{choice.reading}</Text> · {choice.romaji}
        </Text>
      ) : null}
    </ShinkaiPressable>
  );
}

function ExampleSentenceBox({
  item,
  showFurigana,
  palette,
}: {
  item: LearningItem;
  showFurigana: boolean;
  palette: ThemePalette;
}): React.JSX.Element | null {
  const segments = useMemo(
    () => buildWordFurigana(item.exampleJp ?? '', item.exampleReading ?? ''),
    [item.exampleJp, item.exampleReading],
  );
  if (!item.exampleJp) return null;
  return (
    <View style={[styles.exampleBox, { backgroundColor: palette.bg, borderColor: palette.border }]}>
      <View style={styles.exampleHeader}>
        <Text style={[styles.exampleLabel, { color: palette.inkSubtle }]}>Example</Text>
        <ShinkaiPressable
          onPress={() => speakSafe(item.exampleJp ?? '')}
          accessibilityLabel="Play example audio"
          style={[
            styles.exampleAudioBtn,
            { backgroundColor: palette.surface, borderColor: palette.borderStrong },
          ]}
        >
          <Volume2 size={16} color={palette.ink} strokeWidth={1.75} />
        </ShinkaiPressable>
      </View>
      <FuriganaText
        segments={segments}
        showFurigana={showFurigana}
        align="left"
        selectable
        textStyle={[styles.exampleJp, { color: palette.ink }]}
        furiganaColor={palette.inkMuted}
        furiganaSize={11}
      />
      {item.exampleEn ? (
        <Text style={[styles.exampleEn, { color: palette.inkMuted }]} selectable>
          {item.exampleEn}
        </Text>
      ) : null}
    </View>
  );
}

function CharacterBreakdownRow({
  item,
  strokesByChar,
  palette,
  onPracticeWrite,
}: {
  item: LearningItem;
  strokesByChar: Record<string, { strokeCount: number } | undefined>;
  palette: ThemePalette;
  onPracticeWrite: () => void;
}): React.JSX.Element | null {
  if (item.allChars.length === 0) return null;
  return (
    <View style={styles.charsRow}>
      <Text style={[styles.charsLabel, { color: palette.inkSubtle }]}>Characters</Text>
      {item.allChars.map((ch, idx) => {
        const strokeCount = strokesByChar[ch]?.strokeCount;
        return (
          <View
            key={`${ch}-${idx}`}
            style={[styles.charChip, { backgroundColor: palette.bg, borderColor: palette.border }]}
          >
            <Text style={[styles.charGlyph, { color: palette.ink }]} selectable {...JA_TEXT_PROPS}>
              {ch}
            </Text>
            {strokeCount ? (
              <Text style={[styles.charCount, { color: palette.inkMuted }]}>
                {strokeCount}
                <Text style={styles.charCountSuffix} {...JA_TEXT_PROPS}>
                  画
                </Text>
              </Text>
            ) : null}
          </View>
        );
      })}
      <ShinkaiPressable
        onPress={onPracticeWrite}
        accessibilityLabel={`Write ${item.surface}`}
        style={[
          styles.practiceLink,
          { backgroundColor: palette.surfaceAlt, borderColor: palette.borderStrong },
        ]}
      >
        <PenTool size={14} color={palette.ink} strokeWidth={1.75} />
        <Text style={[styles.practiceLinkText, { color: palette.ink }]}>Write</Text>
      </ShinkaiPressable>
    </View>
  );
}

function AnswerRevealSection({
  item,
  feedback,
  correct,
  showFurigana,
  showRomaji,
  strokesByChar,
  palette,
  submitting,
  onRate,
  onPracticeWrite,
}: {
  item: LearningItem;
  feedback: string | null;
  correct: boolean;
  showFurigana: boolean;
  showRomaji: boolean;
  strokesByChar: Record<string, { strokeCount: number } | undefined>;
  palette: ThemePalette;
  submitting: boolean;
  onRate: (rating: Rating) => void;
  onPracticeWrite: () => void;
}): React.JSX.Element {
  const verdictColor = correct ? palette.success : palette.danger;
  const verdictBg = correct ? palette.successSoft : palette.dangerSoft;

  return (
    <View style={styles.answerSection}>
      <CometDivider palette={palette} />
      {feedback ? (
        <View
          accessibilityLiveRegion="polite"
          style={[styles.verdictBanner, { backgroundColor: verdictBg, borderColor: verdictColor }]}
        >
          {correct ? (
            <Check size={15} color={verdictColor} strokeWidth={2.25} />
          ) : (
            <X size={15} color={verdictColor} strokeWidth={2.25} />
          )}
          <Text style={[styles.quizVerdict, { color: verdictColor }]}>
            {feedback}
          </Text>
        </View>
      ) : null}
      <View style={styles.readingRow}>
        <Text style={[styles.reading, { color: palette.ink }]} selectable {...JA_TEXT_PROPS}>
          {item.reading}
        </Text>
        {showRomaji ? (
          <Text style={[styles.romaji, { color: palette.inkMuted }]} selectable>
            {item.romaji}
          </Text>
        ) : null}
      </View>
      <Text style={[styles.meaning, { color: palette.ink }]} selectable {...webHeadingProps(2)}>
        {item.meaning}
      </Text>
      <ExampleSentenceBox item={item} showFurigana={showFurigana} palette={palette} />
      <CharacterBreakdownRow
        item={item}
        strokesByChar={strokesByChar}
        palette={palette}
        onPracticeWrite={onPracticeWrite}
      />
      <RatingBar itemId={item.id} mode="recognition" palette={palette} onRate={onRate} disabled={submitting} />
    </View>
  );
}

export default function WordsScreen(): React.JSX.Element {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const {
    palette,
    dataset,
    settings,
    wordsQueue,
    todayStats,
    cardStates,
    recordReview,
    updateSettings,
  } = useApp();

  const [quizMode, setQuizMode] = useState(settings.quizModeDefault);
  const [typing, setTyping] = useState(false);
  const [showRomaji, setShowRomaji] = useState(true);
  const [reading, setReading] = useState<{ itemId: string; feedback: string | null } | null>(null);
  const [choiceState, setChoiceState] = useState<{ itemId: string; choiceId: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [reviewErrorState, setReviewErrorState] = useState<{
    itemId: string;
    message: string;
  } | null>(null);
  const cardStartedAt = useRef<number>(0);

  const currentItem = wordsQueue.queue[0];
  const attempt = currentItem ? cardStates.get(cardKey(currentItem.id, 'recognition'))?.reps ?? 0 : 0;
  const isNarrow = width < 380;

  useEffect(() => {
    cardStartedAt.current = Date.now();
  }, [currentItem?.id, attempt]);

  const reviewError =
    currentItem !== undefined && reviewErrorState?.itemId === currentItem.id
      ? reviewErrorState.message
      : null;

  const revealed = currentItem !== undefined && reading?.itemId === currentItem.id;
  const selectedChoiceId =
    currentItem !== undefined && choiceState?.itemId === currentItem.id ? choiceState.choiceId : null;

  const quizChoices = useMemo(() => {
    if (!currentItem || !quizMode) return [];
    const distractors = buildQuizDistractors(currentItem, dataset.items, 3);
    return deterministicShuffle([currentItem, ...distractors], `${currentItem.id}:${attempt}`);
  }, [currentItem, dataset.items, quizMode, attempt]);

  const surfaceFurigana = useMemo(
    () => (currentItem ? buildWordFurigana(currentItem.surface, currentItem.reading) : []),
    [currentItem],
  );

  const toggleFurigana = () => {
    void updateSettings({ showFurigana: !settings.showFurigana }).catch((err) => {
      console.error('[Words] Failed to save furigana setting:', err);
    });
  };

  const handleRate = async (rating: Rating) => {
    if (!currentItem || submitting) return;
    setSubmitting(true);
    setReviewErrorState(null);
    try {
      await recordReview(currentItem.id, 'recognition', rating, Date.now() - cardStartedAt.current);
      setReading(null);
      setChoiceState(null);
    } catch (err) {
      console.error('[Words] Failed to save review:', err);
      setReviewErrorState({
        itemId: currentItem.id,
        message: 'Could not save your rating. Try again.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  if (!currentItem) return <PracticeRecap activity="words" />;

  const isAnswerShown = quizMode ? selectedChoiceId !== null : revealed;
  const quizCorrect = selectedChoiceId === currentItem.id;
  const quizFeedback = quizCorrect ? 'Correct. Rate your recall.' : 'Not quite. Choose Again to retry this card now.';
  const compact = isAnswerShown || quizMode;
  const available = Math.min(width, 700) - (compact ? 150 : 98);
  const fontSize = Math.min(compact ? 58 : isNarrow ? 74 : 96,
    Math.max(20, available / (currentItem.surface.length * 1.5)));
  const surfaceFuriganaSize = Math.max(12, Math.min(20, Math.round(fontSize * 0.24)));
  const sessionProgress = todayStats.wordsDone / Math.max(1, todayStats.wordsTarget);

  return (
    <View style={[styles.screen, { backgroundColor: palette.bg }]}>
      <ShinkaiAmbientWash palette={palette} />
      <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets
        style={styles.scroll} contentContainerStyle={styles.container} {...WEB_MAIN_PROPS}>
        <WordsUtilityBar
          phaseLabel={PHASE_META[currentItem.phase].label}
          remaining={wordsQueue.queue.length}
          progress={sessionProgress}
          wordsDone={todayStats.wordsDone}
          wordsTarget={todayStats.wordsTarget}
          showFurigana={settings.showFurigana}
          showRomaji={showRomaji}
          quizMode={quizMode}
          palette={palette}
          onToggleFurigana={toggleFurigana}
          onToggleRomaji={() => setShowRomaji((v) => !v)}
          onToggleQuiz={() => {
            setQuizMode((v) => !v);
            setReading(null);
            setChoiceState(null);
          }}
        />
        <View
          style={[
            styles.bookplateOuter,
            { backgroundColor: palette.surface },
            cardShadowStyle(palette),
          ]}
        >
          <View
            style={[
              styles.bookplateInner,
              { padding: isNarrow ? 16 : 22 },
            ]}
          >
            <View style={[styles.promptArea, compact && styles.compactPrompt, { margin: isNarrow ? -16 : -22, marginBottom: 0 }]}>
              <Image source={scenes.words} resizeMode="cover" style={styles.promptArt} />
              <Fade color={palette.surface} vertical stops={[[0, 0.12], [48, 0.25], [98, 1], [100, 1]]} />
              <Fade color={palette.surface} stops={[[0, 1], [30, 0.96], [65, 0]]} />
              <FuriganaText
                segments={surfaceFurigana}
                showFurigana={settings.showFurigana}
                align="left"
                selectable
                furiganaColor={palette.inkMuted}
                furiganaSize={surfaceFuriganaSize}
                textStyle={[
                  styles.surface,
                  {
                    color: palette.ink,
                    fontSize,
                    lineHeight: Math.round(fontSize * (settings.showFurigana ? 1.18 : 1.4)),
                  },
                ]}
                style={styles.surfaceWrap}
              />
              {compact && (
                <ShinkaiPressable
                  onPress={() => speakSafe(currentItem.reading)}
                  accessibilityLabel="Listen to the reading"
                  style={[styles.audioBtn, { backgroundColor: palette.surfaceAlt, borderColor: palette.borderStrong }]}
                >
                  <Volume2 size={16} color={palette.ink} strokeWidth={1.75} />
                  <Text style={[styles.audioText, { color: palette.ink }]}>Listen</Text>
                </ShinkaiPressable>
              )}
            </View>
            {quizMode ? (
              <View style={styles.quizGrid}>
                {quizChoices.map((choice) => (
                  <QuizChoiceRow
                    key={choice.id}
                    choice={choice}
                    currentItemId={currentItem.id}
                    selectedChoiceId={selectedChoiceId}
                    palette={palette}
                    onSelect={(choiceId) => setChoiceState({ itemId: currentItem.id, choiceId })}
                  />
                ))}
              </View>
            ) : !revealed ? (
              <ReadingCheck
                key={currentItem.id}
                item={currentItem}
                typing={typing}
                onChangeTyping={setTyping}
                listen={() => speakSafe(currentItem.reading)}
                finish={feedback => setReading({ itemId: currentItem.id, feedback })}
              />
            ) : null}
            {isAnswerShown ? (
              <AnswerRevealSection
                item={currentItem}
                correct={!quizMode || quizCorrect}
                feedback={quizMode ? quizFeedback : reading?.feedback ?? null}
                showFurigana={settings.showFurigana}
                showRomaji={showRomaji}
                strokesByChar={dataset.strokes}
                palette={palette}
                submitting={submitting}
                onRate={(rating) => void handleRate(rating)}
                onPracticeWrite={() =>
                  router.push({ pathname: '/write', params: { itemId: currentItem.id } })
                }
              />
            ) : null}
            {reviewError ? (
              <Text
                accessibilityLiveRegion="polite"
                style={[styles.errorText, { color: palette.danger }]}
              >
                {reviewError}
              </Text>
            ) : null}
          </View>
        </View>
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
    paddingTop: 18,
    paddingBottom: 36,
    gap: 16,
    maxWidth: 700,
    width: '100%',
    alignSelf: 'center',
  },
  topStack: {
    gap: 10,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 10,
  },
  topLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  phaseTag: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  phaseTagText: {
    fontFamily: FONTS.sansMedium,
    fontSize: 12,
    lineHeight: 16,
  },
  remaining: {
    fontFamily: FONTS.sansMedium,
    fontSize: 14,
    lineHeight: 18,
    fontVariant: ['tabular-nums'],
  },
  toggles: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 43,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 14,
    borderWidth: 1,
  },
  chipText: {
    fontFamily: FONTS.sansMedium,
    fontSize: 14,
    lineHeight: 18,
  },
  bookplateOuter: {
    borderRadius: 22,
    overflow: 'hidden',
  },
  bookplateInner: { gap: 17 },
  promptArea: {
    alignItems: 'flex-start', justifyContent: 'center',
    paddingVertical: 28, paddingHorizontal: '9%', gap: 18,
  },
  promptArt: { position: 'absolute', top: 0, right: 0, width: '80%', height: '100%' },
  compactPrompt: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingVertical: 20,
  },
  surfaceWrap: { flexShrink: 1 },
  surface: { fontFamily: FONTS.jpSemiBold, flexShrink: 1 },
  audioBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    minHeight: 43,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 14,
    borderWidth: 1,
  },
  audioText: {
    fontFamily: FONTS.sansMedium,
    fontSize: 14,
    lineHeight: 20,
  },
  quizGrid: {
    gap: 10,
  },
  choiceBtn: {
    minHeight: 48,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 14,
    borderWidth: 1.25,
    justifyContent: 'center',
    gap: 4,
  },
  choiceTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  choiceMeaning: {
    fontFamily: FONTS.sansMedium,
    fontSize: 15,
    lineHeight: 21,
    flex: 1,
  },
  choiceReading: {
    fontFamily: FONTS.serifRegular,
    fontSize: 14,
    lineHeight: 19,
  },
  answerSection: {
    gap: 14,
  },
  verdictBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 14,
    borderWidth: 1,
  },
  quizVerdict: {
    flexShrink: 1,
    fontFamily: FONTS.sansMedium,
    fontSize: 14,
    lineHeight: 18,
  },
  readingRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: 10,
  },
  reading: {
    fontFamily: FONTS.serifSemiBold,
    fontSize: 25,
    lineHeight: 33,
  },
  romaji: {
    fontFamily: FONTS.sansRegular,
    fontSize: 15,
    lineHeight: 21,
  },
  meaning: {
    fontFamily: FONTS.serifSemiBold,
    fontSize: 20,
    lineHeight: 28,
    textAlign: 'center',
  },
  exampleBox: {
    borderRadius: 10,
    borderWidth: 1,
    padding: 14,
    gap: 6,
  },
  exampleHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  exampleLabel: {
    fontFamily: FONTS.sansMedium,
    fontSize: 12,
    lineHeight: 16,
  },
  exampleAudioBtn: {
    minWidth: 40,
    minHeight: 43,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  exampleJp: {
    fontFamily: FONTS.serifRegular,
    fontSize: 17,
    lineHeight: 27,
  },
  exampleEn: {
    fontFamily: FONTS.sansRegular,
    fontSize: 14,
    lineHeight: 20,
  },
  charsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  charsLabel: {
    fontFamily: FONTS.sansMedium,
    fontSize: 12,
    lineHeight: 16,
  },
  charChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 14,
    borderWidth: 1,
  },
  charGlyph: {
    fontFamily: FONTS.jpRegular,
    fontSize: 17,
    lineHeight: 22,
  },
  charCount: {
    fontFamily: FONTS.sansRegular,
    fontSize: 12,
    lineHeight: 16,
    fontVariant: ['tabular-nums'],
  },
  charCountSuffix: {
    fontFamily: FONTS.jpRegular,
  },
  practiceLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 43,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 14,
    borderWidth: 1,
    marginLeft: 'auto',
  },
  practiceLinkText: {
    fontFamily: FONTS.sansMedium,
    fontSize: 14,
    lineHeight: 18,
  },
  errorText: {
    fontFamily: FONTS.sansMedium,
    fontSize: 14,
    lineHeight: 18,
    textAlign: 'center',
  },
});
