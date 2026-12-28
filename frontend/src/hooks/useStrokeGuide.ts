import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';

interface GuideFrame {
  index: number;
  progress: number;
  demo: boolean;
}

function animateGuide(first: number, count: number, demo: boolean, reduced: boolean,
  draw: (frame: GuideFrame | null) => void) {
  const duration = demo ? 680 : 950;
  const start = Date.now();
  let raf: number;
  let hold: ReturnType<typeof setTimeout> | undefined;
  const tick = () => {
    const elapsed = Date.now() - start;
    const position = reduced ? count : elapsed / duration;
    const offset = Math.min(count - 1, Math.floor(position));
    const progress = Math.min(1, (position - offset) * (demo ? 1.14 : 1));
    draw({ index: first + offset, progress, demo });
    if (position < count) raf = requestAnimationFrame(tick);
    else hold = setTimeout(() => draw(null), reduced ? 1800 : 520);
  };
  raf = requestAnimationFrame(tick);
  return () => {
    cancelAnimationFrame(raf);
    clearTimeout(hold);
  };
}

export function useStrokeGuide(index: number, total: number, autoDemo: boolean, trigger: number, reduced: boolean) {
  const [frame, draw] = useState<GuideFrame | null>(null);
  const cancelRef = useRef<(() => void) | null>(null);
  const lastTrigger = useRef(0);
  const started = useRef(false);
  const stop = useCallback(() => {
    cancelRef.current?.();
    cancelRef.current = null;
    draw(null);
  }, []);
  const play = useCallback((demo = false) => {
    if (index >= total) return;
    cancelRef.current?.();
    cancelRef.current = animateGuide(index, demo ? total - index : 1, demo, reduced && demo, draw);
  }, [index, reduced, total]);

  useFocusEffect(useCallback(() => {
    if (trigger !== lastTrigger.current) play();
    else if (!started.current && autoDemo) play(true);
    started.current = true;
    lastTrigger.current = trigger;
    return stop;
  }, [autoDemo, play, stop, trigger]));

  return { frame, stop, play };
}
