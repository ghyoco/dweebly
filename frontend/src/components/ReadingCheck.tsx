import React, { useState } from 'react';
import { Keyboard, StyleSheet, Text, TextInput, View } from 'react-native';
import { Check, Keyboard as KeyboardIcon, Mic, Volume2, X } from 'lucide-react-native';
import type { LearningItem } from '../engine';
import { matchesAnySpokenReading, matchesTypedReading, needsRomaji } from '../engine/reading';
import { useJapaneseVoice } from '../hooks/useJapaneseVoice';
import { useApp } from '../state/AppContext';
import { FONTS } from '../theme/tokens';
import { ShinkaiPressable as Button } from './ShinkaiPressable';

interface Props {
  item: LearningItem;
  typing: boolean;
  onChangeTyping: (typing: boolean) => void;
  listen: () => void;
  onTyped?: (value: string) => void;
  finish: (feedback: string | null) => void;
}

function useAttempt({ item, typing, onChangeTyping, finish, onTyped }: Props) {
  const [value, setValue] = useState('');
  const [miss, setMiss] = useState('');
  const [dictating, setDictating] = useState(false);
  const spoken = (transcripts: string[]) => {
    const matched = matchesAnySpokenReading(item, transcripts);
    if (matched) finish(`Heard “${matched}”. Reading matched!`);
    else setMiss(`Heard “${transcripts[0]}”. Try saying it again or type the reading.`);
  };
  const mode = item.reading.length === 1 && needsRomaji(item) ? 'kana' : 'word';
  const voice = useJapaneseVoice(spoken, mode, () => setDictating(true));
  const edit = (text: string) => {
    setValue(text);
    setMiss('');
    voice.clearError();
  };
  const check = () => {
    if (!value.trim()) return;
    if (dictating) return spoken([value.trim()]);
    if (onTyped) return onTyped(value.trim());
    if (matchesTypedReading(item, value)) finish('Correct! Rate your recall.');
    else setMiss('Not quite. Listen for the sounds and try again.');
  };
  const switchMode = () => {
    voice.cancel();
    Keyboard.dismiss();
    edit('');
    setDictating(false);
    onChangeTyping(!typing);
  };
  return { value, edit, check, miss, voice, switchMode, dictating, setDictating };
}

type Attempt = ReturnType<typeof useAttempt>;

function SpeakButtons({ attempt }: { attempt: Attempt }) {
  const { palette: p } = useApp();
  const { voice, edit, setDictating } = attempt;
  const listening = voice.status === 'listening';
  const busy = voice.status !== 'idle';

  function onPrimary() {
    if (listening) return voice.stop();
    if (busy) return voice.cancel();
    edit('');
    if (voice.unavailable) setDictating(true);
    else voice.start();
  }

  const label = listening ? 'Done' : busy ? 'Cancel' : 'Speak';
  const Icon = listening ? Check : busy ? X : Mic;
  const bg = listening ? p.successSoft : busy ? p.dangerSoft : p.primary;
  const color = listening ? p.success : busy ? p.danger : p.primaryInk;

  return (
    <>
      <Button onPress={onPrimary} style={[styles.button, styles.speak, { backgroundColor: bg }]}>
        <Icon size={20} color={color} />
        <Text style={[styles.label, { color }]}>{label}</Text>
      </Button>
      {listening && (
        <Button onPress={voice.cancel} accessibilityLabel="Cancel listening"
          style={[styles.button, styles.cancelBtn, { backgroundColor: p.dangerSoft }]}>
          <X size={18} color={p.danger} />
        </Button>
      )}
    </>
  );
}

function VoiceMeter({ level }: { level: number }) {
  const { palette: p } = useApp();
  const pct = `${Math.round(Math.max(8, Math.min(100, level * 100)))}%` as const;
  return (
    <View style={[styles.meterTrack, { backgroundColor: p.surfaceAlt }]}>
      <View style={[styles.meterFill, { width: pct, backgroundColor: level > 0.14 ? p.success : p.primary }]} />
    </View>
  );
}

function ReadingField({ item, attempt }: { item: LearningItem; attempt: Attempt }) {
  const { palette: p } = useApp();
  const { value, edit, check, dictating } = attempt;
  const placeholder = dictating ? 'Dictate in Japanese' : needsRomaji(item) ? 'Type in romaji' : 'Kana or romaji';
  const disabled = !value.trim();
  return (
    <View style={styles.row}>
      <TextInput
        value={value} onChangeText={edit} onSubmitEditing={check}
        placeholder={placeholder} accessibilityLabel={placeholder}
        autoFocus autoCapitalize="none" autoCorrect={false}
        spellCheck={false} returnKeyType="done" maxLength={80}
        placeholderTextColor={p.inkSubtle} selectionColor={p.primary}
        style={[styles.input, { borderColor: p.borderStrong, backgroundColor: p.bg, color: p.ink }]}
      />
      <Button disabled={disabled} onPress={check}
        style={[styles.button, { backgroundColor: disabled ? p.surfaceAlt : p.primary }]}>
        <Check size={17} color={disabled ? p.inkSubtle : p.primaryInk} />
        <Text style={[styles.label, { color: disabled ? p.inkSubtle : p.primaryInk }]}>Check</Text>
      </Button>
    </View>
  );
}

function guidance({ voice, dictating }: Attempt) {
  if (dictating) return 'Tap the microphone on your Japanese keyboard, say the word, then tap Check.';
  if (voice.status === 'starting') return 'Starting the microphone…';
  if (voice.status === 'processing') return 'Checking what you said…';
  if (voice.status === 'listening') {
    if (voice.interim) return `Hearing “${voice.interim}”…`;
    if (voice.level > 0.14) return 'Hearing you… Pause or tap Done.';
    return 'Listening… Say the word in Japanese.';
  }
  if (voice.unavailable) return `${voice.unavailable} Tap Speak to use keyboard dictation.`;
  return 'Tap Speak and say the word in Japanese.';
}

function Feedback({ attempt, typing, finish }: Pick<Props, 'typing' | 'finish'> & { attempt: Attempt }) {
  const { palette: p } = useApp();
  const { voice, miss } = attempt;
  const message = voice.error || miss || (typing ? '' : guidance(attempt));
  const color = voice.error || miss ? p.danger : voice.status === 'idle' ? p.inkMuted : p.primary;
  return (
    <>
      {voice.status === 'listening' && <VoiceMeter level={voice.level} />}
      {!!message && <Text accessibilityLiveRegion="polite" style={[styles.note, { color }]}>{message}</Text>}
      {!!miss && voice.canRetryWithWhisper && !typing && !attempt.dictating && (
        <Button style={styles.help} onPress={() => { attempt.edit(''); voice.start(true); }}>
          <Mic size={17} color={p.primary} />
          <Text style={[styles.label, { color: p.primary }]}>Speak again with Whisper</Text>
        </Button>
      )}
      {!!miss && (
        <Button style={styles.help} onPress={() => finish(null)}>
          <Text style={[styles.label, { color: p.primary }]}>Study the answer</Text>
        </Button>
      )}
    </>
  );
}

export function ReadingCheck(props: Props) {
  const { palette: p } = useApp();
  const attempt = useAttempt(props);
  const { typing, listen, item, finish } = props;
  const showField = typing || attempt.dictating;
  const SwitchIcon = typing ? Mic : KeyboardIcon;
  return (
    <View style={styles.stack}>
      <Text style={[styles.question, { color: p.ink }]}>How do you read this?</Text>
      <View style={styles.row}>
        <Button style={[styles.button, { backgroundColor: p.surfaceAlt }]}
          onPress={() => { attempt.voice.cancel(); listen(); }}>
          <Volume2 size={18} color={p.ink} />
          <Text style={[styles.label, { color: p.ink }]}>Listen</Text>
        </Button>
        {!showField && <SpeakButtons attempt={attempt} />}
      </View>
      {showField && <ReadingField key={typing ? 'type' : 'dictate'} item={item} attempt={attempt} />}
      <Feedback attempt={attempt} typing={typing} finish={finish} />
      <Button style={styles.help} onPress={attempt.switchMode}>
        <SwitchIcon size={18} color={p.primary} />
        <Text style={[styles.label, { color: p.primary }]}>
          {typing ? 'Speak instead' : 'Can’t speak right now'}
        </Text>
      </Button>
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 12 },
  question: { fontFamily: FONTS.serifBold, fontSize: 20, textAlign: 'center' },
  row: { flexDirection: 'row', gap: 10, alignItems: 'center', justifyContent: 'center' },
  button: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    minHeight: 48, paddingHorizontal: 16, borderRadius: 14 },
  speak: { flex: 1, maxWidth: 200 },
  cancelBtn: { paddingHorizontal: 14 },
  meterTrack: { height: 6, borderRadius: 999, overflow: 'hidden', width: '70%', alignSelf: 'center' },
  meterFill: { height: '100%', borderRadius: 999 },
  label: { fontFamily: FONTS.sansBold, fontSize: 15 },
  input: { flex: 1, minWidth: 0, height: 49, borderWidth: 1, borderRadius: 14,
    paddingHorizontal: 12, fontSize: 17, fontFamily: FONTS.sansMedium },
  note: { fontFamily: FONTS.sansMedium, fontSize: 14, lineHeight: 21, textAlign: 'center' },
  help: { minHeight: 44, flexDirection: 'row', gap: 7, alignItems: 'center', justifyContent: 'center' },
});
