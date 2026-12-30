import React, { useState } from 'react';
import { Modal, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { speakJapanese, stopSpeech } from '../audio/speech';
import { buildWordFurigana, type LearningItem } from '../engine';
import { isKana, practiceHint, readingChoices, writable, type Attempt } from '../engine/practice';
import { useApp } from '../state/AppContext';
import { FONTS } from '../theme/tokens';
import { FuriganaText } from './FuriganaText';
import { AnswerRevealSection, QuizChoiceRow, ReadingTools } from './ReadingCard';
import { ReadingCheck } from './ReadingCheck';
import { ShinkaiPressable as Button } from './ShinkaiPressable';
import { useWritingOptions, WritingSession } from './WritingSession';

export function useReadingOptions(input: 'speaking' | 'typing' | 'speed' | 'default' = 'default') {
  const { settings } = useApp();
  const [typing, setTyping] = useState(input === 'typing' || input === 'speed');
  const [quiz, setQuiz] = useState(input !== 'speaking' && input !== 'speed' && settings.quizModeDefault);
  const [romaji, setRomaji] = useState(true);
  return { typing, setTyping, quiz, setQuiz, romaji, setRomaji };
}

type Options = ReturnType<typeof useReadingOptions>;
type Props = {
  options: Options; item: LearningItem; items: LearningItem[]; result?: Attempt;
  submit: (answer: string, choice?: LearningItem) => void; goalMs?: number;
};

function Tools({ options, answered }: { options: Options; answered: boolean }) {
  const { settings, palette, updateSettings } = useApp();
  const [failed, setFailed] = useState(false);
  const toggle = async () => {
    try {
      await updateSettings({ showFurigana: !settings.showFurigana });
      setFailed(false);
    } catch (error) {
      console.warn('[Practice] Furigana setting failed', error);
      setFailed(true);
    }
  };
  return <>
    <ReadingTools palette={palette} showFurigana={settings.showFurigana} onToggleFurigana={toggle}
      showRomaji={options.romaji} onToggleRomaji={() => options.setRomaji(!options.romaji)}
      quizMode={options.quiz} onToggleQuiz={answered ? undefined : () => options.setQuiz(!options.quiz)} />
    {failed && <Text accessibilityRole="alert" style={{ color: palette.danger }}>Couldn’t save furigana.</Text>}
  </>;
}

function Surface({ item, compact }: { item: LearningItem; compact: boolean }) {
  const { settings, palette } = useApp();
  const space = Math.min(590, useWindowDimensions().width) - 80;
  const size = Math.max(20, Math.min(compact ? 58 : 90, space / (item.surface.length * 1.35)));
  return <FuriganaText segments={buildWordFurigana(item.surface, item.reading)} showFurigana={settings.showFurigana}
    textStyle={{ color: palette.ink, fontSize: size, fontFamily: FONTS.jpSemiBold }}
    furiganaColor={palette.inkMuted} furiganaSize={Math.max(12, size / 4)} />;
}

function Review({ result, romaji, heard, goalMs, write }: {
  result: Attempt; romaji: boolean; heard?: string; goalMs?: number; write: () => void;
}) {
  const { palette, settings, dataset } = useApp();
  const { item, ms, answer, mistaken, rating } = result;
  const status = !answer ? 'Revealed' : rating === 1 ? 'Missed' : goalMs && ms <= goalMs ? 'On target' : 'Correct';
  const feedback = [heard, status, (ms / 1000).toFixed(1) + 's'].filter(Boolean).join(' · ');
  return <>
    <AnswerRevealSection item={item} feedback={feedback} correct={rating > 1} palette={palette}
      showFurigana={settings.showFurigana} showRomaji={romaji} strokesByChar={dataset.strokes}
      onPracticeWrite={writable(item, dataset.strokes) ? write : undefined} />
    {isKana(item) && <Text style={[s.copy, { color: palette.inkMuted }]}>{practiceHint(item)}</Text>}
    {mistaken && <Text style={[s.copy, { color: palette.ink }]}>
      You chose {mistaken.surface}{romaji ? ' (' + mistaken.romaji + ')' : ''}. {practiceHint(mistaken)}
    </Text>}
    {!mistaken && !!answer && rating === 1 && <Text style={[s.copy, { color: palette.inkMuted }]}>You typed “{answer}”</Text>}
  </>;
}

function Choices({ item, items, submit, options }: Props) {
  const { palette } = useApp();
  const [choices] = useState(() => readingChoices(item, items));
  const [selected, setSelected] = useState<string | null>(null);
  return <>
    {choices.map(choice => <QuizChoiceRow key={choice.id} choice={choice} currentItemId={item.id}
      palette={palette} selectedChoiceId={selected} showRomaji={options.romaji}
      onSelect={id => { setSelected(id); submit(choice.meaning, choice); }} />)}
  </>;
}

export function PracticeReading(props: Props & { write: () => void }) {
  const { options, item, submit, result } = props;
  const { palette } = useApp();
  const [heard, setHeard] = useState<string>();
  const finish = (message: string | null) => {
    if (message) setHeard(message);
    submit(message ? item.romaji : '');
  };
  return <>
    <Tools options={options} answered={!!result} />
    <Surface item={item} compact={options.quiz || !!result} />
    {options.quiz ? <Choices {...props} /> : !result && <ReadingCheck item={item}
      typing={options.typing} onChangeTyping={options.setTyping} onTyped={submit}
      listen={() => void speakJapanese(item.reading)} finish={finish} />}
    {!result && <Button style={s.link} onPress={() => submit('')}>
      <Text style={[s.copy, { color: palette.primary }]}>Show answer</Text>
    </Button>}
    {result && <Review result={result} heard={heard} romaji={options.romaji} goalMs={props.goalMs} write={props.write} />}
  </>;
}

export function WriteFromReading({ item, close }: { item: LearningItem; close: () => void }) {
  const options = useWritingOptions();
  const { palette } = useApp();
  const back = () => { stopSpeech(); close(); };
  return <Modal visible onRequestClose={back}>
    <View style={{ flex: 1, backgroundColor: palette.bg }}>
      <WritingSession options={options} step={{ item, caption: 'Writing practice', onClose: back, onRated: back }} />
    </View>
  </Modal>;
}

const s = StyleSheet.create({
  copy: { fontFamily: FONTS.sansMedium, fontSize: 16, lineHeight: 22, textAlign: 'center' },
  link: { minHeight: 44, justifyContent: 'center' },
});
