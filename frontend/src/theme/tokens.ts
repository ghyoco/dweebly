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
  indigo: string;
  indigoSoft: string;
  indigoInk: string;
  sage: string;
  sageSoft: string;
  sageInk: string;
  amber: string;
  amberSoft: string;
  gridLine: string;
  ghostStroke: string;
  ghostCurrent: string;
}

export const WASHI_LIGHT: ThemePalette = {
  mode: 'light',
  bg: '#F3EDE0',
  surface: '#FAF6EC',
  surfaceAlt: '#EAE2D0',
  border: '#D8CEBA',
  borderStrong: '#BCAE96',
  ink: '#1B1916',
  inkMuted: '#5C5549',
  inkFaint: '#8D8475',
  accent: '#B83424',
  accentSoft: 'rgba(184, 52, 36, 0.10)',
  accentInk: '#FAF6EC',
  indigo: '#233D59',
  indigoSoft: 'rgba(35, 61, 89, 0.10)',
  indigoInk: '#FAF6EC',
  sage: '#3E5C45',
  sageSoft: 'rgba(62, 92, 69, 0.11)',
  sageInk: '#FAF6EC',
  amber: '#9C6B27',
  amberSoft: 'rgba(156, 107, 39, 0.12)',
  gridLine: 'rgba(140, 125, 100, 0.30)',
  ghostStroke: 'rgba(92, 85, 73, 0.22)',
  ghostCurrent: 'rgba(184, 52, 36, 0.45)',
};

export const SUMI_DARK: ThemePalette = {
  mode: 'dark',
  bg: '#131210',
  surface: '#1C1A17',
  surfaceAlt: '#25221E',
  border: '#312D27',
  borderStrong: '#4A443A',
  ink: '#EFE9DC',
  inkMuted: '#A49B8C',
  inkFaint: '#716A5E',
  accent: '#D95240',
  accentSoft: 'rgba(217, 82, 64, 0.16)',
  accentInk: '#FAF6EC',
  indigo: '#6B93BC',
  indigoSoft: 'rgba(107, 147, 188, 0.16)',
  indigoInk: '#131210',
  sage: '#6B9674',
  sageSoft: 'rgba(107, 150, 116, 0.16)',
  sageInk: '#131210',
  amber: '#CCA052',
  amberSoft: 'rgba(204, 160, 82, 0.16)',
  gridLine: 'rgba(164, 155, 140, 0.24)',
  ghostStroke: 'rgba(239, 233, 220, 0.18)',
  ghostCurrent: 'rgba(217, 82, 64, 0.52)',
};

export const FONTS = {
  serifRegular: 'ShipporiMincho_400Regular',
  serifSemiBold: 'ShipporiMincho_600SemiBold',
  serifBold: 'ShipporiMincho_700Bold',
  sansRegular: 'ZenKakuGothicNew_400Regular',
  sansMedium: 'ZenKakuGothicNew_500Medium',
  sansBold: 'ZenKakuGothicNew_700Bold',
  brush: 'YujiSyuku_400Regular',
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
