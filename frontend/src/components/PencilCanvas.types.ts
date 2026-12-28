import type { CharacterStrokes, InkPoint } from '../engine';
import type { ThemePalette } from '../theme/tokens';

export interface AcceptedStroke {
  points: InkPoint[];
  svgPath: string;
}

export interface CanvasFeedback {
  text: string;
  tone: 'error' | 'ok';
}

export interface PencilCanvasProps {
  char: string;
  accessibilityLabel?: string;
  strokes: CharacterStrokes | undefined;
  palette: ThemePalette;
  pencilOnly: boolean;
  size: number;
  showReferenceOverlay: boolean;
  autoDemo: boolean;
  ghostTrigger: number;
  disabled?: boolean;
  onStrokeAccepted?: (completedCount: number, totalStrokes: number) => void;
  onStrokeRejected?: (message: string, consecutiveMisses: number) => void;
  onCharacterComplete?: () => void;
}
