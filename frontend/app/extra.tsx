import React, { useCallback, useMemo, useRef, useState } from 'react';
import { Image, Platform, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import {
  ArrowRight, BookOpen, Check, ChevronRight, Eye, EyeOff, LibraryBig, RotateCcw, Volume2, X,
} from 'lucide-react-native';
import { FuriganaText, type FuriganaPart } from '../src/components/FuriganaText';
import { Fade, scenes } from '../src/components/Scenery';
import { speakJapanese, stopSpeech } from '../src/audio/speech';
import { ShinkaiPressable as Button } from '../src/components/ShinkaiPressable';
import { collectStories, dailyStory, storyChoices, type Story } from '../src/engine/stories';
import { buildSentenceFurigana, buildWordFurigana, type LearningItem } from '../src/engine';
import { useApp } from '../src/state/AppContext';
import { cardShadowStyle, FONTS, PHASE_META } from '../src/theme/tokens';

const JA = Platform.OS === 'web' ? { lang: 'ja' } : {};
type Start = (story: Story) => void;

function Cover({ story, browse }: { story: Story; browse: () => void }) {
  return (
    <View style={styles.cover}>
      <Image source={scenes.story} style={styles.coverArt} resizeMode="cover" />
      <Fade color="#051837" stops={[[0, 0.8], [50, 0.55], [80, 0.06]]} />
      <View style={styles.shade}>
        <Text style={styles.kicker}>STORY QUIZ   /   {PHASE_META[story.phase].shortLabel}</Text>
        <Text accessibilityRole="header" style={styles.title}>{story.title}</Text>
        <Button style={styles.browse} onPress={browse}>
          <LibraryBig size={16} color="white" />
          <Text style={styles.whiteLabel}>All stories</Text>
        </Button>
      </View>
    </View>
  );
}

function Progress({ story, answers }: { story: Story; answers: boolean[] }) {
  const { palette: p } = useApp();
  return (
    <View style={styles.row}>
      {story.lines.map((line, i) => (
        <View key={line.id} style={[styles.segment, {
          backgroundColor: answers[i] == null ? p.border : answers[i] ? p.success : p.warning,
        }]} />
      ))}
      <Text style={[styles.small, { color: p.inkMuted }]}>
        {answers.length} / {story.lines.length}
      </Text>
    </View>
  );
}

function Listen({ text }: { text: string }) {
  const { palette: p } = useApp();
  const [error, setError] = useState(false);
  const play = async () => {
    const result = await speakJapanese(text);
    setError(!result.ok);
  };
  return (
    <Button style={[styles.pill, { backgroundColor: p.primarySoft }]} onPress={play}>
      <Volume2 size={18} color={p.primary} />
      <Text style={[styles.label, { color: p.primary }]}>{error ? 'Retry audio' : 'Listen'}</Text>
    </Button>
  );
}

function FuriganaToggle() {
  const { palette: p, settings, updateSettings } = useApp();
  const on = settings.showFurigana;
  const Icon = on ? Eye : EyeOff;
  const color = on ? p.primary : p.inkMuted;
  const toggle = () => {
    void updateSettings({ showFurigana: !on }).catch((err) => {
      console.error('[Story] Failed to save furigana setting:', err);
    });
  };
  return (
    <Button
      style={[styles.pill, { backgroundColor: on ? p.primarySoft : p.bg }]}
      onPress={toggle}
      accessibilityState={{ selected: on }}
    >
      <Icon size={17} color={color} />
      <Text style={[styles.label, { color }]}>Furigana</Text>
    </Button>
  );
}

function Passage({ line, answered }: { line: LearningItem; answered: boolean }) {
  const { palette: p, settings } = useApp();
  const [hint, setHint] = useState(false);
  const { width } = useWindowDimensions();
  const segments = useMemo<FuriganaPart[]>(() => {
    const sf = buildSentenceFurigana(
      line.exampleJp!,
      line.exampleReading ?? '',
      line.surface,
      line.reading,
    );
    return [
      ...sf.before,
      ...sf.answer.map((seg) => ({
        ...seg,
        color: p.primary,
        furiganaColor: p.primary,
        underline: true,
      })),
      ...sf.after,
    ];
  }, [line.exampleJp, line.exampleReading, line.reading, line.surface, p.primary]);

  const readingHintLabel = hint
    ? (settings.showFurigana ? 'Hide romaji' : 'Hide reading')
    : (settings.showFurigana ? 'Show romaji' : 'Show reading');

  return (
    <View style={styles.center}>
      <FuriganaText
        segments={segments}
        showFurigana={settings.showFurigana}
        textStyle={[styles.sentence, { color: p.ink, fontSize: width < 360 ? 22 : 27 }]}
        furiganaColor={p.inkMuted}
        furiganaSize={width < 360 ? 11 : 12}
      />
      {(hint || answered) && (
        <Text style={[styles.reading, { color: p.inkMuted }]} {...JA}>
          {!settings.showFurigana && line.exampleReading ? `${line.exampleReading}\n` : ''}
          {line.reading}  ·  {line.romaji}
        </Text>
      )}
      <View style={[styles.row, styles.wrapCenter]}>
        <Listen text={line.exampleJp!} />
        <FuriganaToggle />
        {!answered && (
          <Button style={styles.pill} onPress={() => setHint(!hint)} accessibilityState={{ selected: hint }}>
            <Eye size={17} color={p.primary} />
            <Text style={[styles.label, { color: p.primary }]}>{readingHintLabel}</Text>
          </Button>
        )}
      </View>
    </View>
  );
}

interface ChoiceProps {
  choice: LearningItem;
  line: LearningItem;
  selected?: string;
  choose: (id: string) => void;
  stacked: boolean;
}

function Choice({ choice, line, selected, choose, stacked }: ChoiceProps) {
  const { palette: p } = useApp();
  const right = selected && line.id === choice.id;
  const wrong = !right && selected === choice.id;
  const borderColor = right ? p.success : wrong ? p.danger : p.border;
  const backgroundColor = right ? p.successSoft : wrong ? p.dangerSoft : p.surface;
  return (
    <Button
      onPress={() => choose(choice.id)}
      disabled={!!selected}
      accessibilityState={{ selected: selected === choice.id }}
      style={[styles.choice, stacked && styles.fullWidth, { backgroundColor, borderColor }]}
    >
      {right && <Check color={p.success} size={18} />}
      {wrong && <X color={p.danger} size={18} />}
      <Text style={[styles.option, { color: right || wrong ? borderColor : p.ink }]}>
        {choice.meaning}
      </Text>
    </Button>
  );
}

function Feedback({ line, correct, last, next }: {
  line: LearningItem; correct: boolean; last: boolean; next: () => void;
}) {
  const { palette: p, settings } = useApp();
  const wordSegments = useMemo(
    () => buildWordFurigana(line.surface, line.reading),
    [line.reading, line.surface],
  );
  const verdictColor = correct ? p.success : p.ink;
  return (
    <View style={styles.center} accessibilityLiveRegion="polite">
      <View style={styles.feedbackRow}>
        <Text style={[styles.option, { color: verdictColor }]}>
          {correct ? 'Correct!' : 'Take another look.'}
        </Text>
        <FuriganaText
          segments={wordSegments}
          showFurigana={settings.showFurigana}
          textStyle={[styles.option, { color: verdictColor }]}
          furiganaColor={p.inkMuted}
          furiganaSize={10}
        />
        <Text style={[styles.option, { color: verdictColor }]}>·  {line.meaning}</Text>
      </View>
      <Text style={[styles.translation, { color: p.inkMuted }]}>{line.exampleEn}</Text>
      <Button style={[styles.primary, { backgroundColor: p.primary }]} onPress={next}>
        <Text style={[styles.label, { color: p.primaryInk }]}>{last ? 'See results' : 'Next line'}</Text>
        <ArrowRight color={p.primaryInk} size={18} />
      </Button>
    </View>
  );
}

interface QuestionProps {
  line: LearningItem;
  last: boolean;
  answer: (correct: boolean) => void;
  next: () => void;
}

function Question({ line, last, answer, next }: QuestionProps) {
  const { palette: p, dataset } = useApp();
  const { width, fontScale } = useWindowDimensions();
  const [options] = useState(() => storyChoices(line, dataset.items));
  const stacked = width / fontScale < 400 && options.some(({ meaning }) => /\S{11}/.test(meaning));
  const [selected, setSelected] = useState<string>();
  const choose = (id: string) => {
    setSelected(id);
    answer(id === line.id);
  };
  return (
    <View style={styles.stack}>
      <Passage line={line} answered={!!selected} />
      {selected ? (
        <Feedback line={line} correct={selected === line.id} last={last} next={next} />
      ) : (
        <Text style={[styles.prompt, { color: p.inkMuted }]}>What does the underlined word mean?</Text>
      )}
      <View style={styles.grid}>
        {options.map((choice) => (
          <Choice key={choice.id} {...{ choice, line, selected, choose, stacked }} />
        ))}
      </View>
    </View>
  );
}

function Results({ story, answers, start, error }: {
  story: Story; answers: boolean[]; start: Start; error: boolean;
}) {
  const { palette: p, dataset } = useApp();
  const stories = collectStories(dataset.items);
  const index = stories.findIndex((s) => s.title === story.title);
  const score = answers.filter(Boolean).length;
  return (
    <View style={styles.stack}>
      <Text accessibilityRole="header" style={[styles.heading, { color: p.ink }]}>
        {score === answers.length ? 'Perfect read!' : 'Story complete'}  {score}/{answers.length}
      </Text>
      {error && <Text style={{ color: p.danger }}>Couldn’t save this score on your device.</Text>}
      <View style={styles.grid}>
        <Button style={[styles.choice, { borderColor: p.border }]} onPress={() => start(story)}>
          <RotateCcw size={17} color={p.primary} />
          <Text style={[styles.label, { color: p.primary }]}>Replay</Text>
        </Button>
        <Button style={[styles.primary, styles.grow, { backgroundColor: p.primary }]}
          onPress={() => start(stories[(index + 1) % stories.length])}>
          <Text style={[styles.label, { color: p.primaryInk }]}>Next story</Text>
          <ArrowRight size={17} color={p.primaryInk} />
        </Button>
      </View>
      <View style={styles.recapControls}>
        <FuriganaToggle />
      </View>
      {story.lines.map((line, i) => <Recap key={line.id} line={line} correct={answers[i]} />)}
    </View>
  );
}

function Recap({ line, correct }: { line: LearningItem; correct: boolean }) {
  const { palette: p, settings } = useApp();
  const wordSegments = useMemo(
    () => buildWordFurigana(line.surface, line.reading),
    [line.reading, line.surface],
  );
  const sentenceSegments = useMemo<FuriganaPart[]>(() => {
    const sf = buildSentenceFurigana(
      line.exampleJp!,
      line.exampleReading ?? '',
      line.surface,
      line.reading,
    );
    return [
      ...sf.before,
      ...sf.answer.map((seg) => ({ ...seg, color: p.primary, furiganaColor: p.primary })),
      ...sf.after,
    ];
  }, [line.exampleJp, line.exampleReading, line.reading, line.surface, p.primary]);
  return (
    <View style={[styles.recap, { borderColor: p.border }]}>
      <View style={styles.row}>
        {correct ? <Check color={p.success} size={18} /> : <RotateCcw color={p.warning} size={16} />}
        <View style={styles.recapTitle}>
          <FuriganaText
            segments={wordSegments}
            showFurigana={settings.showFurigana}
            align="left"
            textStyle={[styles.label, { color: p.ink }]}
            furiganaColor={p.inkMuted}
            furiganaSize={10}
          />
          <Text style={[styles.label, { color: p.ink }]}>· {line.meaning}</Text>
        </View>
        <Listen text={line.exampleJp!} />
      </View>
      <FuriganaText
        segments={sentenceSegments}
        showFurigana={settings.showFurigana}
        align="left"
        textStyle={[styles.japanese, { color: p.ink }]}
        furiganaColor={p.inkMuted}
        furiganaSize={10}
      />
      <Text style={[styles.body, { color: p.inkMuted }]}>{line.exampleEn}</Text>
    </View>
  );
}

function Shelf({ start, close }: { start: Start; close: () => void }) {
  const { dataset, settings, palette: p } = useApp();
  return (
    <View style={styles.content}>
      <View style={styles.between}>
        <Text accessibilityRole="header" style={[styles.heading, { color: p.ink }]}>All stories</Text>
        <Button accessibilityLabel="Close stories" style={styles.pill} onPress={close}>
          <X color={p.ink} size={20} />
        </Button>
      </View>
      <Text style={[styles.body, { color: p.inkMuted }]}>
        Five lines each. Play any level without changing your review schedule. Best scores stay on this device.
      </Text>
      {collectStories(dataset.items).map((story) => (
        <StoryRow key={story.title} story={story} best={settings.storyScores?.[story.title]} start={start} />
      ))}
    </View>
  );
}

function StoryRow({ story, best, start }: { story: Story; best?: number; start: Start }) {
  const { palette: p } = useApp();
  return (
    <Button style={[styles.storyRow, { borderColor: p.border }]} onPress={() => start(story)}>
      <Text style={[styles.small, { color: p.primary }]}>{PHASE_META[story.phase].shortLabel}</Text>
      <Text style={[styles.label, styles.grow, { color: p.ink }]}>{story.title}</Text>
      {best != null && <Text style={[styles.small, { color: p.success }]}>{best}/5</Text>}
      {best === 5 ? <Check color={p.success} size={18} /> : <ChevronRight color={p.inkMuted} size={18} />}
    </Button>
  );
}

function useRound(story: Story) {
  const { settings, updateSettings } = useApp();
  const [answers, setAnswers] = useState<boolean[]>([]);
  const [index, setIndex] = useState(0);
  const [error, setError] = useState(false);
  const next = () => {
    stopSpeech();
    setIndex(index + 1);
    if (index + 1 !== story.lines.length) return;
    const best = settings.storyScores?.[story.title] ?? -1;
    const score = answers.filter(Boolean).length;
    if (best >= score) return;
    const storyScores = { ...settings.storyScores, [story.title]: score };
    updateSettings({ storyScores }).catch((err) => {
      console.error('[Story] Score save failed', err);
      setError(true);
    });
  };
  return { answers, index, next, error, answer: (correct: boolean) => setAnswers([...answers, correct]) };
}

function Round({ story, start }: { story: Story; start: Start }) {
  const { answers, index, next, error, answer } = useRound(story);
  const [showShelf, setShowShelf] = useState(false);
  const line = story.lines[index];
  return (
    <View>
      {!showShelf && <Cover story={story} browse={() => { stopSpeech(); setShowShelf(true); }} />}
      {showShelf && <Shelf start={start} close={() => setShowShelf(false)} />}
      <View style={[styles.content, showShelf && styles.hidden]}>
        <Progress story={story} answers={answers} />
        {line ? (
          <Question key={line.id} line={line} answer={answer} next={next} last={index + 1 === story.lines.length} />
        ) : (
          <Results story={story} answers={answers} start={start} error={error} />
        )}
      </View>
    </View>
  );
}

function StoryReader({ daily }: { daily: Story }) {
  const { palette: p } = useApp();
  const [round, setRound] = useState({ story: daily, attempt: 0 });
  const scroll = useRef<ScrollView>(null);
  const start = (story: Story) => {
    stopSpeech();
    setRound({ story, attempt: round.attempt + 1 });
    scroll.current?.scrollTo({ y: 0, animated: false });
  };
  useFocusEffect(useCallback(() => () => stopSpeech(), []));
  return (
    <ScrollView ref={scroll} contentContainerStyle={styles.page}>
      <View style={[styles.card, cardShadowStyle(p), { backgroundColor: p.surface }]}>
        <Round key={round.attempt} story={round.story} start={start} />
      </View>
      <View style={styles.row}>
        <BookOpen size={15} color={p.inkMuted} />
        <Text style={[styles.small, { color: p.inkMuted }]}>Extra practice · No daily limit</Text>
      </View>
    </ScrollView>
  );
}

export default function ExtraScreen() {
  const { dataset, wordsQueue } = useApp();
  const daily = dailyStory(dataset.items, wordsQueue.activePhase);
  const { daily: launch } = useLocalSearchParams<{ daily?: string }>();
  const [session, setSession] = useState(launch);
  // A home-card launch should open today's story. Switching tabs resumes the current one.
  if (launch && launch !== session) setSession(launch);
  return <StoryReader key={daily.title + session} daily={daily} />;
}

const row = { flexDirection: 'row', alignItems: 'center', gap: 8 } as const;
const button = { ...row, justifyContent: 'center', paddingHorizontal: 14, minHeight: 44, borderRadius: 24 } as const;
const styles = StyleSheet.create({
  page: { alignItems: 'center', paddingHorizontal: 14, paddingVertical: 24, gap: 16 },
  card: { width: '100%', maxWidth: 700, borderRadius: 24, overflow: 'hidden' },
  cover: { minHeight: 176, justifyContent: 'center', overflow: 'hidden' },
  coverArt: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' },
  shade: { padding: 22, gap: 8, alignItems: 'flex-start' },
  kicker: { fontFamily: FONTS.sansBold, color: 'white', letterSpacing: 2, fontSize: 12 },
  title: { fontFamily: FONTS.serifBold, color: 'white', fontSize: 27, maxWidth: '70%' },
  browse: { ...button, backgroundColor: 'rgba(7,29,52,0.56)', borderWidth: 1, borderColor: '#ffffff75' },
  whiteLabel: { fontFamily: FONTS.sansBold, fontSize: 14, color: 'white' },
  row,
  wrapCenter: { flexWrap: 'wrap', justifyContent: 'center' },
  feedbackRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'center', gap: 6 },
  recapControls: { alignItems: 'flex-end' },
  recapTitle: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', gap: 6 },
  hidden: { display: 'none' },
  between: { ...row, justifyContent: 'space-between' },
  grow: { flex: 1 },
  stack: { gap: 18 },
  center: { alignItems: 'center', gap: 12 },
  content: { paddingHorizontal: 20, paddingVertical: 18, gap: 14 },
  segment: { height: 5, borderRadius: 4, flex: 1 },
  small: { fontFamily: FONTS.sansBold, fontSize: 14 },
  sentence: { fontFamily: FONTS.jpSemiBold, lineHeight: 41, textAlign: 'center' },
  reading: { fontFamily: FONTS.sansMedium, fontSize: 16, lineHeight: 25, textAlign: 'center' },
  pill: { ...button, paddingHorizontal: 10 },
  label: { fontFamily: FONTS.sansBold, fontSize: 16, flexShrink: 1 },
  option: { fontFamily: FONTS.sansBold, fontSize: 17, flexShrink: 1, textAlign: 'center' },
  prompt: { fontFamily: FONTS.sansMedium, fontSize: 16, textAlign: 'center' },
  fullWidth: { flexBasis: '100%', minHeight: 48 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  choice: { ...button, borderWidth: 1, borderRadius: 15, flexBasis: '46%', flexGrow: 1, minHeight: 54, paddingVertical: 10 },
  translation: { fontFamily: FONTS.sansRegular, fontSize: 17, lineHeight: 24, textAlign: 'center' },
  primary: { ...button, minHeight: 50, paddingHorizontal: 24, backgroundColor: 'transparent' },
  heading: { fontFamily: FONTS.serifBold, fontSize: 24, textAlign: 'center' },
  recap: { gap: 4, paddingTop: 12, borderTopWidth: 1 },
  japanese: { fontFamily: FONTS.jpSemiBold, fontSize: 19 },
  body: { fontFamily: FONTS.sansMedium, fontSize: 16, lineHeight: 24 },
  storyRow: { ...row, minHeight: 48, borderBottomWidth: 1, paddingBottom: 10 },
});
