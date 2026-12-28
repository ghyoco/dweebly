import { useCallback, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { stopSpeech } from '../audio/speech';

interface Recognizer {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: (event: { results: SpeechRecognitionResultList }) => void;
  onerror: (event: { error: string }) => void;
  onend: () => void;
  start(): void;
  abort(): void;
}

type VoiceWindow = Window & {
  SpeechRecognition?: new () => Recognizer;
  webkitSpeechRecognition?: new () => Recognizer;
};

function browserVoice() {
  if (Platform.OS !== 'web' || typeof window === 'undefined' || !window.isSecureContext) return;
  const browser = window as VoiceWindow;
  return browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
}

function voiceError(code: string) {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'Microphone access is blocked. Allow it in your browser or type your answer.';
    case 'audio-capture':
      return 'No microphone available. Type your answer instead.';
    case 'network':
      return 'Speech recognition needs a connection. Try again or type your answer.';
    case 'no-speech':
      return 'No speech detected. Try again or type your answer.';
    default:
      return 'Voice input is unavailable. Try again or type your answer.';
  }
}

function capture(mic: Recognizer, complete: (text: string, error: string) => void) {
  let active = true;
  const cancel = () => {
    if (!active) return;
    active = false;
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', onVisibility);
    mic.abort();
  };
  const finish = (text = '', error = 'no-speech') => {
    if (!active) return;
    cancel();
    complete(text, error);
  };
  const onVisibility = () => { if (document.hidden) finish('', 'aborted'); };
  const timer = setTimeout(() => finish(), 15000);
  document.addEventListener('visibilitychange', onVisibility);
  mic.lang = 'ja-JP';
  mic.continuous = false;
  mic.interimResults = false;
  mic.onresult = ({ results }) => finish(results[0]?.[0]?.transcript.trim());
  mic.onerror = ({ error }) => finish('', error);
  mic.onend = () => finish();
  return cancel;
}

function useCaptureCleanup() {
  const cancelRef = useRef<(() => void) | null>(null);
  const [listening, setListening] = useState(false);
  const cancel = useCallback(() => {
    cancelRef.current?.();
    cancelRef.current = null;
    setListening(false);
  }, []);
  useFocusEffect(useCallback(() => () => {
    cancel();
    stopSpeech();
  }, [cancel]));
  return { cancelRef, listening, setListening, cancel };
}

export function useJapaneseVoice(onTranscript: (transcript: string) => void) {
  const { cancelRef, listening, setListening, cancel } = useCaptureCleanup();
  const [error, setError] = useState('');
  const Voice = browserVoice();

  function start() {
    if (!Voice || cancelRef.current) return;
    stopSpeech();
    setError('');
    try {
      const mic = new Voice();
      cancelRef.current = capture(mic, (text, code) => {
        cancel();
        if (text) onTranscript(text);
        else if (code !== 'aborted') setError(voiceError(code));
      });
      setListening(true);
      mic.start();
    } catch {
      cancel();
      setError(voiceError('unavailable'));
    }
  }

  return { supported: !!Voice, listening, start, cancel, error, clearError: () => setError('') };
}
