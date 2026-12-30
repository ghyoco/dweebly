import React, { useMemo } from 'react';
import { Platform, StyleSheet, Text, View, type TextProps } from 'react-native';
import { Check, Eye, EyeOff, HelpCircle, PenTool, Volume2, X } from 'lucide-react-native';
import { buildWordFurigana, type LearningItem, type Rating } from '../engine';
import { speakJapanese } from '../audio/speech';
import { FONTS, type ThemePalette } from '../theme/tokens';
import { FuriganaText } from './FuriganaText';
import { RatingBar } from './RatingBar';
import { CometDivider } from './ShinkaiMotifs';
import { ShinkaiPressable } from './ShinkaiPressable';

const JA_TEXT_PROPS: Partial<TextProps> =
  Platform.OS === 'web' ? ({ lang: 'ja' } as Partial<TextProps>) : {};

function webHeadingProps(level: 1 | 2): Partial<TextProps> {
  return Platform.OS === 'web'
    ? ({ accessibilityRole: 'header', 'aria-level': level } as Partial<TextProps>)
    : { accessibilityRole: 'header' };
}

function speakSafe(text: string): void {
  speakJapanese(text).catch((err) => {
    console.warn('[Words] Speech playback failed:', err);
  });
}

type Tools = {
  palette: ThemePalette; showFurigana: boolean; showRomaji: boolean; quizMode: boolean;
  onToggleFurigana: () => void; onToggleRomaji: () => void; onToggleQuiz?: () => void;
};

export function ReadingTools({ palette, showFurigana, showRomaji, quizMode, onToggleFurigana, onToggleRomaji, onToggleQuiz }: Tools) {
  const controls = [
    { text: 'Furigana', selected: showFurigana, action: onToggleFurigana, Icon: showFurigana ? Eye : EyeOff },
    { text: 'Romaji', selected: showRomaji, action: onToggleRomaji, Icon: Eye },
    { text: 'Quiz', selected: quizMode, action: onToggleQuiz, Icon: HelpCircle },
  ];
  return <View style={styles.toggles}>
    {controls.map(({ text, selected, action, Icon }) => {
      const color = selected ? palette.primary : palette.ink;
      return <ShinkaiPressable key={text} onPress={action} disabled={!action} accessibilityState={{ selected }}
        style={[styles.chip, { backgroundColor: selected ? palette.primarySoft : palette.surface,
          borderColor: selected ? palette.primary : palette.borderStrong }]}>
        <Icon size={14} color={color} strokeWidth={1.75} />
        <Text style={[styles.chipText, { color }]}>{text}</Text>
      </ShinkaiPressable>;
    })}
  </View>;
}

export function QuizChoiceRow({
  showRomaji = true,
  choice,
  currentItemId,
  selectedChoiceId,
  palette,
  onSelect,
}: {
  showRomaji?: boolean;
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
          <Text {...JA_TEXT_PROPS}>{choice.reading}</Text>{showRomaji && ' · ' + choice.romaji}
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
  onPracticeWrite?: () => void;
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
      {onPracticeWrite && <ShinkaiPressable
        onPress={onPracticeWrite}
        accessibilityLabel={`Write ${item.surface}`}
        style={[
          styles.practiceLink,
          { backgroundColor: palette.surfaceAlt, borderColor: palette.borderStrong },
        ]}
      >
        <PenTool size={14} color={palette.ink} strokeWidth={1.75} />
        <Text style={[styles.practiceLinkText, { color: palette.ink }]}>Write</Text>
      </ShinkaiPressable>}
    </View>
  );
}

export function AnswerRevealSection({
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
  submitting?: boolean;
  onRate?: (rating: Rating) => void;
  onPracticeWrite?: () => void;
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
        {!showRomaji && (item.script === 'hiragana' || item.script === 'katakana') ? null : item.meaning}
      </Text>
      <ExampleSentenceBox item={item} showFurigana={showFurigana} palette={palette} />
      <CharacterBreakdownRow
        item={item}
        strokesByChar={strokesByChar}
        palette={palette}
        onPracticeWrite={onPracticeWrite}
      />
      {onRate && <RatingBar itemId={item.id} mode="recognition" palette={palette} onRate={onRate} disabled={submitting} />}
    </View>
  );
}

const styles = StyleSheet.create({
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
});
