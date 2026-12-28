import React, { useState } from 'react';
import { Keyboard, StyleSheet, Text, TextInput, View } from 'react-native';
import { Check, Mic, Square, Volume2 } from 'lucide-react-native';
import type { LearningItem } from '../engine';
import { matchesSpokenReading, matchesTypedReading, needsRomaji } from '../engine/reading';
import { useJapaneseVoice } from '../hooks/useJapaneseVoice';
import { useApp } from '../state/AppContext';
import { FONTS } from '../theme/tokens';
import { ShinkaiPressable as Button } from './ShinkaiPressable';

interface Props {
  item: LearningItem;
  listen: () => void;
  finish: (feedback: string | null) => void;
}

function useAttempt({ item, finish }: Props) {
  const [value, setValue] = useState('');
  const [miss, setMiss] = useState('');
  const voice = useJapaneseVoice(text => {
    if (matchesSpokenReading(item, text)) finish(`Heard “${text}”. Reading matched!`);
    else setMiss(`Heard “${text}”. Try saying it again or type the reading.`);
  });
  const check = () => {
    if (voice.listening || !value.trim()) return;
    voice.clearError();
    if (matchesTypedReading(item, value)) finish('Correct! Rate your recall.');
    else setMiss('Not quite. Listen for the sounds and try again.');
  };
  const toggleVoice = () => {
    Keyboard.dismiss();
    setMiss('');
    if (voice.listening) voice.cancel();
    else voice.start();
  };
  const edit = (text: string) => {
    setValue(text);
    setMiss('');
    voice.clearError();
  };
  return { value, edit, check, miss, voice, toggleVoice };
}

type Attempt = ReturnType<typeof useAttempt>;

function AudioButtons({ attempt, listen }: { attempt: Attempt; listen: () => void }) {
  const { palette: p } = useApp();
  const { voice, toggleVoice } = attempt;
  const Icon = voice.listening ? Square : Mic;
  const color = voice.listening ? p.danger : p.primary;
  return (
    <View style={styles.row}>
      <Button style={[styles.button, { backgroundColor: p.surfaceAlt }]}
        onPress={() => { voice.cancel(); listen(); }}>
        <Volume2 size={18} color={p.ink} />
        <Text style={[styles.label, { color: p.ink }]}>Listen</Text>
      </Button>
      {voice.supported && (
        <Button onPress={toggleVoice} style={[styles.button, {
          backgroundColor: voice.listening ? p.dangerSoft : p.primarySoft,
        }]}>
          <Icon size={18} color={color} />
          <Text style={[styles.label, { color }]}>{voice.listening ? 'Cancel' : 'Speak'}</Text>
        </Button>
      )}
    </View>
  );
}

function ReadingField({ item, attempt }: { item: LearningItem; attempt: Attempt }) {
  const { palette: p } = useApp();
  const { value, edit, check, voice } = attempt;
  const placeholder = needsRomaji(item) ? 'Type in romaji' : 'Kana or romaji';
  const disabled = !value.trim() || voice.listening;
  return (
    <View style={styles.row}>
      <TextInput
        value={value} onChangeText={edit} onSubmitEditing={check}
        placeholder={placeholder} accessibilityLabel={placeholder}
        editable={!voice.listening} autoCapitalize="none" autoCorrect={false}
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

export function ReadingCheck(props: Props) {
  const { palette: p } = useApp();
  const attempt = useAttempt(props);
  const { voice, miss } = attempt;
  const notice = voice.supported ? 'Your browser may process speech online.' : '';
  const message = voice.listening ? 'Listening… Say the word in Japanese.' : voice.error || miss || notice;
  return (
    <View style={styles.stack}>
      <Text style={[styles.question, { color: p.ink }]}>How do you read this?</Text>
      <AudioButtons attempt={attempt} listen={props.listen} />
      <ReadingField item={props.item} attempt={attempt} />
      {!!message && (
        <Text accessibilityLiveRegion="polite" style={[styles.note, {
          color: voice.error || miss ? p.danger : voice.listening ? p.primary : p.inkMuted,
        }]}>{message}</Text>
      )}
      {!!miss && (
        <Button style={styles.help} onPress={() => props.finish(null)}>
          <Text style={[styles.label, { color: p.primary }]}>Study the answer</Text>
        </Button>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 12 },
  question: { fontFamily: FONTS.serifBold, fontSize: 20, textAlign: 'center' },
  row: { flexDirection: 'row', gap: 10, alignItems: 'center', justifyContent: 'center' },
  button: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    minHeight: 46, paddingHorizontal: 16, borderRadius: 14 },
  label: { fontFamily: FONTS.sansBold, fontSize: 15 },
  input: { flex: 1, minWidth: 0, height: 49, borderWidth: 1, borderRadius: 14,
    paddingHorizontal: 12, fontSize: 17, fontFamily: FONTS.sansMedium },
  note: { fontFamily: FONTS.sansMedium, fontSize: 14, lineHeight: 21, textAlign: 'center' },
  help: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
});
