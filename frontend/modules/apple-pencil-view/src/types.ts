import type React from 'react';
import type { StyleProp, ViewStyle } from 'react-native';

export type PencilTouchType = 'pencil' | 'finger';

export interface PencilPoint {
  x: number;
  y: number;
  pressure: number;
  timestamp: number;
  touchType: PencilTouchType;
}

export interface ApplePencilViewProps {
  pencilOnly: boolean;
  style?: StyleProp<ViewStyle>;
  onStrokeStart?: (point: PencilPoint) => void;
  onStrokeMove?: (points: PencilPoint[]) => void;
  onStrokeEnd?: (point: PencilPoint) => void;
  onStrokeCancel?: () => void;
  children?: React.ReactNode;
}
