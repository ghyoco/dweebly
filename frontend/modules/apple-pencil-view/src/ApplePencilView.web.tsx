import React, { useEffect, useRef } from 'react';
import { View } from 'react-native';

import type { ApplePencilViewProps, PencilPoint } from './types';

interface WebPointerConfig {
  pencilOnly: boolean;
  onStrokeStart?: (point: PencilPoint) => void;
  onStrokeMove?: (points: PencilPoint[]) => void;
  onStrokeEnd?: (point: PencilPoint) => void;
  onStrokeCancel?: () => void;
}

function isPointerAccepted(event: PointerEvent, pencilOnly: boolean): boolean {
  if (pencilOnly) {
    return event.pointerType === 'pen';
  }
  return (
    event.pointerType === 'pen' ||
    event.pointerType === 'touch' ||
    event.pointerType === 'mouse'
  );
}

function toPencilPoint(event: PointerEvent, rect: DOMRect): PencilPoint {
  const pressure =
    event.pressure > 0 ? Math.min(1, Math.max(0, event.pressure)) : 0.5;
  return {
    x: event.clientX - rect.left,
    y: event.clientY - rect.top,
    pressure,
    timestamp: event.timeStamp,
    touchType: event.pointerType === 'pen' ? 'pencil' : 'finger',
  };
}

function setCaptureSafely(element: HTMLElement, pointerId: number): void {
  try {
    element.setPointerCapture?.(pointerId);
  } catch (error) {
    if (__DEV__) {
      console.warn('[ApplePencilView.web] setPointerCapture failed.', error);
    }
  }
}

function releaseCaptureSafely(element: HTMLElement, pointerId: number): void {
  try {
    if (element.hasPointerCapture?.(pointerId)) {
      element.releasePointerCapture(pointerId);
    }
  } catch (error) {
    if (__DEV__) {
      console.warn('[ApplePencilView.web] releasePointerCapture failed.', error);
    }
  }
}

interface PointerTracker {
  activePointerId: number | null;
}

function createPointerHandlers(
  element: HTMLElement,
  configRef: React.MutableRefObject<WebPointerConfig>,
  tracker: PointerTracker
) {
  const onDown = (event: PointerEvent) => {
    if (tracker.activePointerId !== null || !isPointerAccepted(event, configRef.current.pencilOnly)) {
      return;
    }
    tracker.activePointerId = event.pointerId;
    setCaptureSafely(element, event.pointerId);
    configRef.current.onStrokeStart?.(toPencilPoint(event, element.getBoundingClientRect()));
  };

  const onMove = (event: PointerEvent) => {
    if (tracker.activePointerId !== event.pointerId) return;
    const rect = element.getBoundingClientRect();
    const coalesced = typeof event.getCoalescedEvents === 'function' ? event.getCoalescedEvents() : [];
    const points = (coalesced.length > 0 ? coalesced : [event]).map((s) => toPencilPoint(s, rect));
    configRef.current.onStrokeMove?.(points);
  };

  return { onDown, onMove };
}

function createPointerEndHandlers(
  element: HTMLElement,
  configRef: React.MutableRefObject<WebPointerConfig>,
  tracker: PointerTracker
) {
  const onEnd = (event: PointerEvent) => {
    if (tracker.activePointerId !== event.pointerId) return;
    tracker.activePointerId = null;
    releaseCaptureSafely(element, event.pointerId);
    configRef.current.onStrokeEnd?.(toPencilPoint(event, element.getBoundingClientRect()));
  };

  const onCancel = (event: PointerEvent) => {
    if (tracker.activePointerId !== event.pointerId) return;
    tracker.activePointerId = null;
    releaseCaptureSafely(element, event.pointerId);
    configRef.current.onStrokeCancel?.();
  };

  return { onEnd, onCancel };
}

function bindPointerListeners(
  element: HTMLElement,
  configRef: React.MutableRefObject<WebPointerConfig>
): () => void {
  const tracker: PointerTracker = { activePointerId: null };
  const previousTouchAction = element.style.touchAction;
  element.style.touchAction = 'none';

  const { onDown, onMove } = createPointerHandlers(element, configRef, tracker);
  const { onEnd, onCancel } = createPointerEndHandlers(element, configRef, tracker);

  element.addEventListener('pointerdown', onDown);
  element.addEventListener('pointermove', onMove);
  element.addEventListener('pointerup', onEnd);
  element.addEventListener('pointercancel', onCancel);

  return () => {
    element.style.touchAction = previousTouchAction;
    element.removeEventListener('pointerdown', onDown);
    element.removeEventListener('pointermove', onMove);
    element.removeEventListener('pointerup', onEnd);
    element.removeEventListener('pointercancel', onCancel);
  };
}

export function ApplePencilView(props: ApplePencilViewProps): React.ReactElement {
  const containerRef = useRef<View>(null);
  const configRef = useRef<WebPointerConfig>(props);
  configRef.current = props;

  useEffect(() => {
    const element = containerRef.current as unknown as HTMLElement | null;
    if (!element || typeof element.addEventListener !== 'function') {
      return undefined;
    }
    return bindPointerListeners(element, configRef);
  }, []);

  return (
    <View ref={containerRef} style={props.style}>
      {props.children}
    </View>
  );
}

export default ApplePencilView;
