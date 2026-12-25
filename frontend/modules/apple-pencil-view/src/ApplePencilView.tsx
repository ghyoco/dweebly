import {
  requireNativeViewManager,
  requireOptionalNativeModule,
} from 'expo-modules-core';
import React, { useCallback, useMemo, useRef } from 'react';
import {
  type GestureResponderEvent,
  PanResponder,
  type PanResponderInstance,
  Platform,
  type StyleProp,
  View,
  type ViewStyle,
} from 'react-native';

import type { ApplePencilViewProps, PencilPoint } from './types';

interface NativeStrokeEvent {
  nativeEvent: PencilPoint;
}

interface NativeStrokeMoveEvent {
  nativeEvent: { points: PencilPoint[] };
}

interface NativeApplePencilViewProps {
  pencilOnly: boolean;
  style?: StyleProp<ViewStyle>;
  onStrokeStart?: (event: NativeStrokeEvent) => void;
  onStrokeMove?: (event: NativeStrokeMoveEvent) => void;
  onStrokeEnd?: (event: NativeStrokeEvent) => void;
  onStrokeCancel?: () => void;
  children?: React.ReactNode;
}

interface StrokeCallbacks {
  onStrokeStart?: (point: PencilPoint) => void;
  onStrokeMove?: (points: PencilPoint[]) => void;
  onStrokeEnd?: (point: PencilPoint) => void;
  onStrokeCancel?: () => void;
}

function loadNativeApplePencilView(): React.ComponentType<NativeApplePencilViewProps> | null {
  if (Platform.OS !== 'ios') {
    return null;
  }
  try {
    // Check compiled module presence first; requireNativeViewManager alone returns an unbacked view in Expo Go.
    if (!requireOptionalNativeModule('ApplePencilView')) {
      return null;
    }
    return requireNativeViewManager<NativeApplePencilViewProps>('ApplePencilView');
  } catch (error) {
    if (__DEV__) {
      console.warn('[ApplePencilView] Native module unavailable; using PanResponder fallback.', error);
    }
    return null;
  }
}

const NativeApplePencilView = loadNativeApplePencilView();

function readFallbackPoint(
  event: GestureResponderEvent,
  x: number,
  y: number
): PencilPoint {
  const native = event.nativeEvent as GestureResponderEvent['nativeEvent'] & {
    force?: number;
  };
  const pressure =
    typeof native.force === 'number' && native.force > 0
      ? Math.min(1, Math.max(0, native.force))
      : 0.5;
  const timestamp =
    typeof native.timestamp === 'number' && native.timestamp > 0
      ? native.timestamp
      : Date.now();
  // shortcut: PanResponder cannot distinguish stylus vs finger; requires iOS native build for true palm rejection.
  return { x, y, pressure, timestamp, touchType: 'finger' };
}

function createFallbackResponder(
  callbacksRef: React.MutableRefObject<StrokeCallbacks>,
  originRef: React.MutableRefObject<{ x: number; y: number }>
): PanResponderInstance {
  return PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (event) => {
      const startX = event.nativeEvent.locationX;
      const startY = event.nativeEvent.locationY;
      originRef.current = { x: startX, y: startY };
      callbacksRef.current.onStrokeStart?.(readFallbackPoint(event, startX, startY));
    },
    onPanResponderMove: (event, gesture) => {
      const x = originRef.current.x + gesture.dx;
      const y = originRef.current.y + gesture.dy;
      callbacksRef.current.onStrokeMove?.([readFallbackPoint(event, x, y)]);
    },
    onPanResponderRelease: (event, gesture) => {
      const x = originRef.current.x + gesture.dx;
      const y = originRef.current.y + gesture.dy;
      callbacksRef.current.onStrokeEnd?.(readFallbackPoint(event, x, y));
    },
    onPanResponderTerminate: () => {
      callbacksRef.current.onStrokeCancel?.();
    },
  });
}

function PanResponderFallbackView({
  style,
  onStrokeStart,
  onStrokeMove,
  onStrokeEnd,
  onStrokeCancel,
  children,
}: ApplePencilViewProps): React.ReactElement {
  const callbacksRef = useRef<StrokeCallbacks>({});
  callbacksRef.current = { onStrokeStart, onStrokeMove, onStrokeEnd, onStrokeCancel };
  const originRef = useRef({ x: 0, y: 0 });
  const responder = useMemo(() => createFallbackResponder(callbacksRef, originRef), []);

  return (
    <View style={style} {...responder.panHandlers}>
      {children}
    </View>
  );
}

export function ApplePencilView(props: ApplePencilViewProps): React.ReactElement {
  const { onStrokeStart, onStrokeMove, onStrokeEnd, onStrokeCancel } = props;
  const handleStart = useCallback(
    (event: NativeStrokeEvent) => onStrokeStart?.(event.nativeEvent),
    [onStrokeStart]
  );
  const handleMove = useCallback(
    (event: NativeStrokeMoveEvent) => onStrokeMove?.(event.nativeEvent.points),
    [onStrokeMove]
  );
  const handleEnd = useCallback(
    (event: NativeStrokeEvent) => onStrokeEnd?.(event.nativeEvent),
    [onStrokeEnd]
  );

  if (!NativeApplePencilView) {
    return <PanResponderFallbackView {...props} />;
  }

  return (
    <NativeApplePencilView
      pencilOnly={props.pencilOnly}
      style={props.style}
      onStrokeStart={handleStart}
      onStrokeMove={handleMove}
      onStrokeEnd={handleEnd}
      onStrokeCancel={onStrokeCancel}
    >
      {props.children}
    </NativeApplePencilView>
  );
}

export default ApplePencilView;
