import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { CheckCircle2, Eye, HelpCircle, PenTool, Volume2 } from 'lucide-react-native';
import { buildQuizDistractors, type LearningItem, type Rating } from '../src/engine';
import { speakJapanese } from '../src/audio/speech';
import { RatingBar } from '../src/components/RatingBar';
import { WaDivider } from '../src/components/WaMotifs';
import { useApp } from '../src/state/AppContext';
import { FONTS, PHASE_META } from '../src/theme/tokens';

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

export default function WordsScreen(): React.JSX.Element {
  const router = useRouter();
  const { palette, dataset, settings, wordsQueue, recordReview } = useApp();

  const [quizMode, setQuizMode] = useState(settings.quizModeDefault);
  const [showRomaji, setShowRomaji] = useState(true);
  const [revealedItemId, setRevealedItemId] = useState<string | null>(null);
  const [choiceState, setChoiceState] = useState<{ itemId: string; choiceId: string } | null>(
    null,
  );
  const [submitting, setSubmitting] = useState(false);
  const cardStartedAt = useRef<number>(0);

  const currentItem = wordsQueue.queue[0];

  useEffect(() => {
    cardStartedAt.current = Date.now();
  }, [currentItem?.id]);

  const revealed = currentItem !== undefined && revealedItemId === currentItem.id;
  const selectedChoiceId =
    currentItem !== undefined && choiceState?.itemId === currentItem.id
      ? choiceState.choiceId
      : null;

  const quizChoices = useMemo(() => {
    if (!currentItem || !quizMode) return [];
    const distractors = buildQuizDistractors(currentItem, dataset.items, 3);
    return deterministicShuffle([currentItem, ...distractors], currentItem.id);
  }, [currentItem, dataset.items, quizMode]);

  const handleRate = async (rating: Rating) => {
    if (!currentItem || submitting) return;
    setSubmitting(true);
    try {
      await recordReview(
        currentItem.id,
        'recognition',
        rating,
        Date.now() - cardStartedAt.current,
      );
    } finally {
      setSubmitting(false);
    }
  };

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
            Daily words complete
          </Text>
          <Text style={[styles.emptyBody, { color: palette.inkMuted }]}>
            You finished today&apos;s recognition queue. Practice writing strokes or browse
            the curriculum library.
          </Text>
          <View style={styles.emptyActions}>
            <Pressable
              onPress={() => router.push('/write')}
              style={[styles.primaryBtn, { backgroundColor: palette.sage }]}
            >
              <Text style={[styles.primaryBtnText, { color: palette.accentInk }]}>
                Go to Writing
              </Text>
            </Pressable>
            <Pressable
              onPress={() => router.push('/library')}
              style={[styles.outlineBtn, { borderColor: palette.borderStrong }]}
            >
              <Text style={[styles.outlineBtnText, { color: palette.ink }]}>
                Open Library
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    );
  }

  const isAnswerShown = quizMode ? selectedChoiceId !== null : revealed;
  const quizCorrect = selectedChoiceId === currentItem.id;

  return (
    <ScrollView
      style={[styles.scroll, { backgroundColor: palette.bg }]}
      contentContainerStyle={styles.container}
    >
      <View style={styles.topBar}>
        <View style={styles.topLeft}>
          <View style={[styles.phaseTag, { backgroundColor: palette.accentSoft }]}>
            <Text style={[styles.phaseTagText, { color: palette.accent }]}>
              {PHASE_META[currentItem.phase].label}
            </Text>
          </View>
          <Text style={[styles.remaining, { color: palette.inkMuted }]}>
            {wordsQueue.queue.length} left
          </Text>
        </View>

        <View style={styles.toggles}>
          <Pressable
            onPress={() => setShowRomaji((v) => !v)}
            style={[
              styles.chip,
              {
                backgroundColor: showRomaji ? palette.surfaceAlt : 'transparent',
                borderColor: palette.borderStrong,
              },
            ]}
          >
            <Eye size={13} color={palette.ink} />
            <Text style={[styles.chipText, { color: palette.ink }]}>Romaji</Text>
          </Pressable>

          <Pressable
            onPress={() => {
              setQuizMode((v) => !v);
              setRevealedItemId(null);
              setChoiceState(null);
            }}
            style={[
              styles.chip,
              {
                backgroundColor: quizMode ? palette.accentSoft : 'transparent',
                borderColor: quizMode ? palette.accent : palette.borderStrong,
              },
            ]}
          >
            <HelpCircle size={13} color={quizMode ? palette.accent : palette.ink} />
            <Text style={[styles.chipText, { color: quizMode ? palette.accent : palette.ink }]}>
              Quiz
            </Text>
          </Pressable>
        </View>
      </View>

      <View
        style={[
          styles.bookplateOuter,
          { backgroundColor: palette.surface, borderColor: palette.borderStrong },
        ]}
      >
        <View style={[styles.bookplateInner, { borderColor: palette.border }]}>
          <View style={styles.promptArea}>
            <Text style={[styles.surface, { color: palette.ink }]}>
              {currentItem.surface}
            </Text>

            <Pressable
              onPress={() => void speakJapanese(currentItem.reading || currentItem.surface)}
              style={({ pressed }) => [
                styles.audioBtn,
                {
                  backgroundColor: palette.surfaceAlt,
                  borderColor: palette.borderStrong,
                  opacity: pressed ? 0.72 : 1,
                },
              ]}
            >
              <Volume2 size={16} color={palette.ink} />
              <Text style={[styles.audioText, { color: palette.ink }]}>Listen</Text>
            </Pressable>
          </View>

          {quizMode ? (
            <View style={styles.quizGrid}>
              {quizChoices.map((choice) => {
                const isSelected = selectedChoiceId === choice.id;
                const isCorrectChoice = choice.id === currentItem.id;
                let borderColor = palette.borderStrong;
                let backgroundColor = palette.bg;
                if (selectedChoiceId !== null) {
                  if (isCorrectChoice) {
                    borderColor = palette.sage;
                    backgroundColor = palette.sageSoft;
                  } else if (isSelected) {
                    borderColor = palette.accent;
                    backgroundColor = palette.accentSoft;
                  }
                }
                return (
                  <Pressable
                    key={choice.id}
                    disabled={selectedChoiceId !== null}
                    onPress={() => setChoiceState({ itemId: currentItem.id, choiceId: choice.id })}
                    style={[styles.choiceBtn, { borderColor, backgroundColor }]}
                  >
                    <Text style={[styles.choiceMeaning, { color: palette.ink }]}>
                      {choice.meaning}
                    </Text>
                    {selectedChoiceId !== null ? (
                      <Text style={[styles.choiceReading, { color: palette.inkMuted }]}>
                        {choice.reading} · {choice.romaji}
                      </Text>
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
          ) : !revealed ? (
            <Pressable
              onPress={() => setRevealedItemId(currentItem.id)}
              style={({ pressed }) => [
                styles.revealBtn,
                {
                  backgroundColor: palette.indigo,
                  opacity: pressed ? 0.85 : 1,
                },
              ]}
            >
              <Text style={[styles.revealText, { color: palette.accentInk }]}>
                Reveal Answer
              </Text>
            </Pressable>
          ) : null}

          {isAnswerShown ? (
            <View style={styles.answerSection}>
              <WaDivider palette={palette} />
              {quizMode ? (
                <Text
                  style={[
                    styles.quizVerdict,
                    { color: quizCorrect ? palette.sage : palette.accent },
                  ]}
                >
                  {quizCorrect ? 'Correct — rate your recall' : 'Missed — rate Again to review soon'}
                </Text>
              ) : null}

              <View style={styles.readingRow}>
                <Text style={[styles.reading, { color: palette.ink }]}>
                  {currentItem.reading}
                </Text>
                {showRomaji ? (
                  <Text style={[styles.romaji, { color: palette.inkMuted }]}>
                    {currentItem.romaji}
                  </Text>
                ) : null}
              </View>

              <Text style={[styles.meaning, { color: palette.ink }]}>
                {currentItem.meaning}
              </Text>

              {currentItem.exampleJp ? (
                <View
                  style={[
                    styles.exampleBox,
                    { backgroundColor: palette.bg, borderColor: palette.border },
                  ]}
                >
                  <View style={styles.exampleHeader}>
                    <Text style={[styles.exampleLabel, { color: palette.inkMuted }]}>
                      例文 · Example
                    </Text>
                    <Pressable
                      onPress={() => void speakJapanese(currentItem.exampleJp ?? '')}
                      hitSlop={8}
                    >
                      <Volume2 size={15} color={palette.inkMuted} />
                    </Pressable>
                  </View>
                  <Text style={[styles.exampleJp, { color: palette.ink }]}>
                    {currentItem.exampleJp}
                  </Text>
                  {currentItem.exampleReading ? (
                    <Text style={[styles.exampleReading, { color: palette.inkMuted }]}>
                      {currentItem.exampleReading}
                    </Text>
                  ) : null}
                  {currentItem.exampleEn ? (
                    <Text style={[styles.exampleEn, { color: palette.inkMuted }]}>
                      {currentItem.exampleEn}
                    </Text>
                  ) : null}
                </View>
              ) : null}

              {currentItem.allChars.length > 0 ? (
                <View style={styles.charsRow}>
                  <Text style={[styles.charsLabel, { color: palette.inkMuted }]}>
                    Characters:
                  </Text>
                  {currentItem.allChars.map((ch, idx) => {
                    const strokeCount = dataset.strokes[ch]?.strokeCount;
                    return (
                      <View
                        key={`${ch}-${idx}`}
                        style={[
                          styles.charChip,
                          { backgroundColor: palette.bg, borderColor: palette.border },
                        ]}
                      >
                        <Text style={[styles.charGlyph, { color: palette.ink }]}>{ch}</Text>
                        {strokeCount ? (
                          <Text style={[styles.charCount, { color: palette.inkMuted }]}>
                            {strokeCount}
                            <Text style={{ fontFamily: FONTS.jpRegular }}>画</Text>
                          </Text>
                        ) : null}
                      </View>
                    );
                  })}
                  <Pressable
                    onPress={() =>
                      router.push({ pathname: '/write', params: { itemId: currentItem.id } })
                    }
                    style={[styles.practiceLink, { borderColor: palette.borderStrong }]}
                  >
                    <PenTool size={12} color={palette.ink} />
                    <Text style={[styles.practiceLinkText, { color: palette.ink }]}>Write</Text>
                  </Pressable>
                </View>
              ) : null}

              <RatingBar palette={palette} onRate={handleRate} disabled={submitting} />
            </View>
          ) : null}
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
    paddingTop: 20,
    paddingBottom: 36,
    gap: 16,
    maxWidth: 740,
    width: '100%',
    alignSelf: 'center',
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
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 4,
  },
  phaseTagText: {
    fontFamily: FONTS.sansMedium,
    fontSize: 12,
  },
  remaining: {
    fontFamily: FONTS.sansMedium,
    fontSize: 13,
    fontVariant: ['tabular-nums'],
  },
  toggles: {
    flexDirection: 'row',
    gap: 8,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 4,
    borderWidth: 1,
  },
  chipText: {
    fontFamily: FONTS.sansMedium,
    fontSize: 12,
  },
  bookplateOuter: {
    borderRadius: 5,
    borderWidth: 1,
    padding: 5,
  },
  bookplateInner: {
    borderRadius: 3,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 22,
    gap: 18,
  },
  promptArea: {
    alignItems: 'center',
    gap: 16,
    paddingVertical: 16,
  },
  surface: {
    fontFamily: FONTS.serifRegular,
    fontSize: 60,
    lineHeight: 78,
    textAlign: 'center',
  },
  audioBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 4,
    borderWidth: 1,
  },
  audioText: {
    fontFamily: FONTS.sansMedium,
    fontSize: 13,
  },
  revealBtn: {
    paddingVertical: 14,
    borderRadius: 4,
    alignItems: 'center',
  },
  revealText: {
    fontFamily: FONTS.sansMedium,
    fontSize: 15,
  },
  quizGrid: {
    gap: 10,
  },
  choiceBtn: {
    paddingHorizontal: 14,
    paddingVertical: 13,
    borderRadius: 4,
    borderWidth: 1,
    gap: 3,
  },
  choiceMeaning: {
    fontFamily: FONTS.sansMedium,
    fontSize: 15,
  },
  choiceReading: {
    fontFamily: FONTS.serifRegular,
    fontSize: 13,
  },
  answerSection: {
    gap: 14,
  },
  quizVerdict: {
    fontFamily: FONTS.sansMedium,
    fontSize: 13,
    textAlign: 'center',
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
  },
  romaji: {
    fontFamily: FONTS.sansRegular,
    fontSize: 15,
  },
  meaning: {
    fontFamily: FONTS.serifSemiBold,
    fontSize: 20,
    textAlign: 'center',
  },
  exampleBox: {
    borderRadius: 4,
    borderWidth: 1,
    padding: 13,
    gap: 4,
  },
  exampleHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  exampleLabel: {
    fontFamily: FONTS.sansMedium,
    fontSize: 11,
  },
  exampleJp: {
    fontFamily: FONTS.serifRegular,
    fontSize: 16,
    lineHeight: 25,
  },
  exampleReading: {
    fontFamily: FONTS.serifRegular,
    fontSize: 13,
  },
  exampleEn: {
    fontFamily: FONTS.sansRegular,
    fontSize: 13,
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
  },
  charChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 4,
    borderWidth: 1,
  },
  charGlyph: {
    fontFamily: FONTS.jpRegular,
    fontSize: 16,
  },
  charCount: {
    fontFamily: FONTS.sansRegular,
    fontSize: 11,
    fontVariant: ['tabular-nums'],
  },
  practiceLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 4,
    borderWidth: 1,
    marginLeft: 'auto',
  },
  practiceLinkText: {
    fontFamily: FONTS.sansMedium,
    fontSize: 12,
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
  emptyActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 8,
  },
  primaryBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 4,
  },
  primaryBtnText: {
    fontFamily: FONTS.sansMedium,
    fontSize: 14,
  },
  outlineBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 4,
    borderWidth: 1,
  },
  outlineBtnText: {
    fontFamily: FONTS.sansMedium,
    fontSize: 14,
  },
});
