import { useCallback, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { stopSpeech } from '../audio/speech';
import { startRecognition, voiceUnavailable, type VoiceMode } from '../audio/recognition';

export type VoiceStatus = 'idle' | 'starting' | 'listening' | 'processing';

export function voiceError(code: string) {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'Allow microphone and speech access in settings, or type your answer.';
    case 'audio-capture':
      return 'No microphone available. Type your answer instead.';
    case 'silent-mic':
      return 'Microphone isn’t picking up sound. Check your input device or mute switch.';
    case 'no-match':
      return 'Heard sound, but couldn’t match a Japanese word. Try again or type your answer.';
    case 'rate-limited':
      return 'Too many voice checks. Wait a moment or type your answer.';
    case 'busy':
      return 'Voice check is busy right now. Try again in a moment or type your answer.';
    case 'auth':
      return 'Server voice check requires your sync token in Settings. Tap Speak again to use browser voice, or type your answer.';
    case 'network':
      return 'Speech recognition needs a connection. Try again or type your answer.';
    case 'speech-timeout':
    case 'no-speech':
      return 'No speech detected. Try again or type your answer.';
    default:
      return 'Voice input is unavailable. Try again or type your answer.';
  }
}

function useCaptureCleanup() {
  const activeRef = useRef<{ abort: AbortController; stop: AbortController } | null>(null);
  const [status, setStatus] = useState<VoiceStatus>('idle');
  const [level, setLevel] = useState(0);
  const [interim, setInterim] = useState('');
  const cancel = useCallback(() => {
    activeRef.current?.abort.abort();
    activeRef.current = null;
    setStatus('idle');
    setLevel(0);
    setInterim('');
  }, []);
  const stop = useCallback(() => {
    activeRef.current?.stop.abort();
  }, []);
  useFocusEffect(useCallback(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'background') cancel();
    });
    return () => {
      subscription.remove();
      cancel();
      stopSpeech();
    };
  }, [cancel]));
  return { activeRef, status, setStatus, level, setLevel, interim, setInterim, cancel, stop };
}

export function useJapaneseVoice(
  onTranscripts: (transcripts: string[]) => void,
  mode: VoiceMode = 'word',
  onUnavailable?: () => void,
) {
  const { activeRef, status, setStatus, level, setLevel, interim, setInterim, cancel, stop } = useCaptureCleanup();
  const [error, setError] = useState('');
  const [canRetryWithWhisper, setCanRetryWithWhisper] = useState(false);

  function start(useWhisper = false) {
    if (activeRef.current) return;
    setCanRetryWithWhisper(false);
    stopSpeech();
    setError('');
    setInterim('');
    setLevel(0);
    setStatus('starting');
    const abortController = new AbortController();
    const stopController = new AbortController();
    activeRef.current = { abort: abortController, stop: stopController };
    const { signal } = abortController;
    const finish = (transcripts: string[] = [], code = 'no-speech') => {
      if (signal.aborted) return;
      cancel();
      if (transcripts.length > 0) onTranscripts(transcripts);
      else if (code === 'unavailable' && onUnavailable) onUnavailable();
      else if (code !== 'aborted') setError(voiceError(code));
    };
    const ready = () => { if (!signal.aborted) setStatus('listening'); };
    const onLevel = (v: number) => { if (!signal.aborted) setLevel(v); };
    const onInterim = (text: string) => { if (!signal.aborted) setInterim(text); };
    const onProcessing = () => {
      if (signal.aborted) return;
      setCanRetryWithWhisper(mode === 'kana' && !useWhisper);
      setLevel(0);
      setStatus('processing');
    };
    const timer = setTimeout(() => finish(), 20000);
    signal.addEventListener('abort', () => clearTimeout(timer), { once: true });
    startRecognition({
      signal,
      stopSignal: stopController.signal,
      mode,
      useWhisper,
      ready,
      onLevel,
      onInterim,
      onProcessing,
      finish,
    }).catch(() => finish([], 'unavailable'));
  }

  return {
    unavailable: voiceUnavailable(),
    status,
    level,
    interim,
    start,
    canRetryWithWhisper,
    stop,
    cancel,
    error,
    clearError: () => setError(''),
  };
}
