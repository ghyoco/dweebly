import type { PhaseId, Rating } from '../engine';

export interface ThemePalette {
  mode: 'light' | 'dark';
  bg: string;
  surface: string;
  surfaceAlt: string;
  border: string;
  borderStrong: string;
  ink: string;
  inkMuted: string;
  inkFaint: string;
  accent: string;
  accentSoft: string;
  accentInk: string;
  sage: string;
  sageSoft: string;
  amber: string;
  amberSoft: string;
  gridLine: string;
  ghostStroke: string;
  ghostCurrent: string;
}

export const WASHI_LIGHT: ThemePalette = {
  mode: 'light',
  bg: '#F7F4EC',
  surface: '#FFFDF8',
  surfaceAlt: '#EFEADF',
  border: '#E3DDD0',
  borderStrong: '#CFC6B4',
  ink: '#1C1B18',
  inkMuted: '#6B655B',
  inkFaint: '#9E978B',
  accent: '#C83E2B',
  accentSoft: 'rgba(200, 62, 43, 0.11)',
  accentInk: '#FFFDF8',
  sage: '#3F6B4B',
  sageSoft: 'rgba(63, 107, 75, 0.12)',
  amber: '#9A6324',
  amberSoft: 'rgba(154, 99, 36, 0.12)',
  gridLine: 'rgba(107, 101, 91, 0.24)',
  ghostStroke: 'rgba(107, 101, 91, 0.22)',
  ghostCurrent: 'rgba(200, 62, 43, 0.42)',
};

export const SUMI_DARK: ThemePalette = {
  mode: 'dark',
  bg: '#141413',
  surface: '#1E1D1B',
  surfaceAlt: '#262522',
  border: '#2F2D29',
  borderStrong: '#45423B',
  ink: '#F2EFE9',
  inkMuted: '#9C968B',
  inkFaint: '#6C675E',
  accent: '#E05643',
  accentSoft: 'rgba(224, 86, 67, 0.16)',
  accentInk: '#FFFDF8',
  sage: '#5B946A',
  sageSoft: 'rgba(91, 148, 106, 0.18)',
  amber: '#C78F4A',
  amberSoft: 'rgba(199, 143, 74, 0.18)',
  gridLine: 'rgba(156, 150, 139, 0.22)',
  ghostStroke: 'rgba(242, 239, 233, 0.18)',
  ghostCurrent: 'rgba(224, 86, 67, 0.5)',
};

export const FONTS = {
  jpRegular: 'KleeOne_400Regular',
  jpSemiBold: 'KleeOne_600SemiBold',
} as const;

export const PHASE_ORDER: readonly PhaseId[] = [
  'hiragana',
  'katakana',
  'n5',
  'n4',
  'n3',
  'n2',
  'n1',
];

export interface PhaseInfo {
  id: PhaseId;
  label: string;
  shortLabel: string;
  jpMark: string;
  description: string;
}

export const PHASE_META: Record<PhaseId, PhaseInfo> = {
  hiragana: {
    id: 'hiragana',
    label: 'Hiragana',
    shortLabel: 'Hira',
    jpMark: 'あ',
    description: 'Core syllabary & voiced sounds',
  },
  katakana: {
    id: 'katakana',
    label: 'Katakana',
    shortLabel: 'Kata',
    jpMark: 'ア',
    description: 'Loanwords & emphasis script',
  },
  n5: {
    id: 'n5',
    label: 'JLPT N5',
    shortLabel: 'N5',
    jpMark: '五',
    description: 'Foundational daily vocabulary & kanji',
  },
  n4: {
    id: 'n4',
    label: 'JLPT N4',
    shortLabel: 'N4',
    jpMark: '四',
    description: 'Elementary everyday expressions',
  },
  n3: {
    id: 'n3',
    label: 'JLPT N3',
    shortLabel: 'N3',
    jpMark: '三',
    description: 'Intermediate reading & writing',
  },
  n2: {
    id: 'n2',
    label: 'JLPT N2',
    shortLabel: 'N2',
    jpMark: '二',
    description: 'Upper-intermediate literacy',
  },
  n1: {
    id: 'n1',
    label: 'JLPT N1',
    shortLabel: 'N1',
    jpMark: '一',
    description: 'Advanced kanji & literary vocabulary',
  },
};

export interface RatingOption {
  rating: Rating;
  label: string;
  jpLabel: string;
  tone: 'accent' | 'amber' | 'sage' | 'ink';
}

export const RATING_OPTIONS: readonly RatingOption[] = [
  { rating: 1, label: 'Again', jpLabel: '再', tone: 'accent' },
  { rating: 2, label: 'Hard', jpLabel: '難', tone: 'amber' },
  { rating: 3, label: 'Good', jpLabel: '良', tone: 'sage' },
  { rating: 4, label: 'Easy', jpLabel: '易', tone: 'ink' },
];

export function resolvePalette(
  pref: 'system' | 'light' | 'dark',
  systemScheme: 'light' | 'dark' | null | undefined,
): ThemePalette {
  const effective = pref === 'system' ? (systemScheme ?? 'light') : pref;
  return effective === 'dark' ? SUMI_DARK : WASHI_LIGHT;
}
