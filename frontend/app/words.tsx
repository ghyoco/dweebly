import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Image,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type ViewProps,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Volume2 } from 'lucide-react-native';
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
import { ReadingTools, QuizChoiceRow, AnswerRevealSection } from '../src/components/ReadingCard';
import {
  KumihimoCordBar,
  ShinkaiAmbientWash,
} from '../src/components/ShinkaiMotifs';
import { ShinkaiPressable } from '../src/components/ShinkaiPressable';
import { useApp } from '../src/state/AppContext';
import { cardShadowStyle, FONTS, PHASE_META, type ThemePalette } from '../src/theme/tokens';

const WEB_MAIN_PROPS: Partial<ViewProps> =
  Platform.OS === 'web' ? ({ role: 'main' } as Partial<ViewProps>) : {};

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
        <ReadingTools {...{ palette, showFurigana, showRomaji, quizMode, onToggleFurigana, onToggleRomaji, onToggleQuiz }} />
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
  errorText: {
    fontFamily: FONTS.sansMedium,
    fontSize: 14,
    lineHeight: 18,
    textAlign: 'center',
  },
});
