import { Platform, type ViewStyle } from 'react-native';
import type { PhaseId, Rating } from '../engine';
import type {
  DarkSceneId,
  LightSceneId,
  ShinkaiSceneId,
  ThemePreference,
} from '../storage/types';

export interface ThemePalette {
  id: ShinkaiSceneId;
  name: string;
  jpName: string;
  filmRef: string;
  mode: 'light' | 'dark';

  bg: string;
  surface: string;
  surfaceElevated: string;
  surfaceAlt: string;
  surfaceGlass: string;
  canvasPaper: string;
  canvasInk: string;
  backdropScrim: string;
  rimHighlight: string;
  shadowColor: string;

  border: string;
  borderStrong: string;
  borderFocus: string;

  ink: string;
  inkMuted: string;
  inkSubtle: string;

  primary: string;
  primarySoft: string;
  primaryInk: string;
  accent: string;
  accentSoft: string;
  accentInk: string;
  success: string;
  successSoft: string;
  successInk: string;
  warning: string;
  warningSoft: string;
  warningInk: string;
  danger: string;
  dangerSoft: string;
  dangerInk: string;

  skyGradient: readonly [string, string, string];
  skyGlow: string;
  cloudFill: string;
  cloudShadow: string;
  cometStart: string;
  cometEnd: string;
  cordThreads: readonly [string, string, string];

  gridLine: string;
  gridInnerBorder: string;
  ghostStroke: string;
  ghostCurrent: string;
}

export const TENKI_LIGHT: ThemePalette = {
  id: 'tenki',
  name: 'Tenki Daylight',
  jpName: '天気',
  filmRef: 'Weathering With You',
  mode: 'light',

  bg: '#F1F7FE',
  surface: '#FFFFFF',
  surfaceElevated: '#FFFFFF',
  surfaceAlt: '#DFECF7',
  surfaceGlass: 'rgba(250, 251, 253, 0.90)',
  canvasPaper: '#F9FBFE',
  canvasInk: '#102036',
  backdropScrim: 'rgba(14, 28, 48, 0.48)',
  rimHighlight: 'rgba(255, 255, 255, 0.85)',
  shadowColor: 'rgba(17, 34, 56, 0.08)',

  border: '#D7E5F4',
  borderStrong: '#6884A3',
  borderFocus: '#1961BB',

  ink: '#162D4F',
  inkMuted: '#3C5472',
  inkSubtle: '#4E6684',

  primary: '#1961BB',
  primarySoft: 'rgba(18, 86, 166, 0.10)',
  primaryInk: '#FFFFFF',
  accent: '#9E3712',
  accentSoft: 'rgba(158, 55, 18, 0.10)',
  accentInk: '#FFFFFF',
  success: '#176B50',
  successSoft: 'rgba(23, 107, 80, 0.10)',
  successInk: '#FFFFFF',
  warning: '#825705',
  warningSoft: 'rgba(130, 87, 5, 0.10)',
  warningInk: '#FFFFFF',
  danger: '#B31B36',
  dangerSoft: 'rgba(179, 27, 54, 0.10)',
  dangerInk: '#FFFFFF',

  skyGradient: ['#CEE5FA', '#E3EFFB', '#F6EFE8'],
  skyGlow: 'rgba(255, 240, 206, 0.55)',
  cloudFill: '#FFFFFF',
  cloudShadow: '#BFD7EE',
  cometStart: '#1961BB',
  cometEnd: '#9E3712',
  cordThreads: ['#9E3712', '#1961BB', '#D49A3A'],

  gridLine: 'rgba(78, 102, 132, 0.28)',
  gridInnerBorder: 'rgba(104, 132, 163, 0.22)',
  ghostStroke: 'rgba(60, 84, 114, 0.20)',
  ghostCurrent: 'rgba(18, 86, 166, 0.72)',
};

export const KATAWARE_DARK: ThemePalette = {
  id: 'kataware',
  name: 'Kataware-doki',
  jpName: 'かたわれ時',
  filmRef: 'Your Name.',
  mode: 'dark',

  bg: '#0D1528',
  surface: '#15203A',
  surfaceElevated: '#1B2847',
  surfaceAlt: '#1F2D4F',
  surfaceGlass: 'rgba(21, 32, 58, 0.88)',
  canvasPaper: '#16213B',
  canvasInk: '#F6F1E8',
  backdropScrim: 'rgba(6, 10, 22, 0.72)',
  rimHighlight: 'rgba(244, 239, 230, 0.12)',
  shadowColor: 'rgba(4, 8, 20, 0.48)',

  border: '#2B3C63',
  borderStrong: '#687CA8',
  borderFocus: '#69C5ED',

  ink: '#F4EFE6',
  inkMuted: '#B5C3DE',
  inkSubtle: '#90A1C4',

  primary: '#69C5ED',
  primarySoft: 'rgba(105, 197, 237, 0.15)',
  primaryInk: '#0A1526',
  accent: '#F68FB4',
  accentSoft: 'rgba(246, 143, 180, 0.15)',
  accentInk: '#1C0B14',
  success: '#63D4A5',
  successSoft: 'rgba(99, 212, 165, 0.15)',
  successInk: '#081F16',
  warning: '#F0B962',
  warningSoft: 'rgba(240, 185, 98, 0.15)',
  warningInk: '#1F1405',
  danger: '#FA8D7D',
  dangerSoft: 'rgba(250, 141, 125, 0.15)',
  dangerInk: '#240B08',

  skyGradient: ['#0E1832', '#1A2447', '#2E2340'],
  skyGlow: 'rgba(246, 143, 180, 0.18)',
  cloudFill: '#243159',
  cloudShadow: '#131B36',
  cometStart: '#69C5ED',
  cometEnd: '#F68FB4',
  cordThreads: ['#F68FB4', '#69C5ED', '#F0B962'],

  gridLine: 'rgba(181, 195, 222, 0.22)',
  gridInnerBorder: 'rgba(144, 161, 196, 0.18)',
  ghostStroke: 'rgba(244, 239, 230, 0.18)',
  ghostCurrent: 'rgba(246, 143, 180, 0.78)',
};

export const KOTONOHA_LIGHT: ThemePalette = {
  id: 'kotonoha',
  name: 'Kotonoha Rain',
  jpName: '言の葉',
  filmRef: 'The Garden of Words',
  mode: 'light',

  bg: '#EAF2EE',
  surface: '#F9FCFA',
  surfaceElevated: '#FFFFFF',
  surfaceAlt: '#DCEAE3',
  surfaceGlass: 'rgba(249, 252, 250, 0.90)',
  canvasPaper: '#F8FBFA',
  canvasInk: '#11241F',
  backdropScrim: 'rgba(14, 32, 26, 0.48)',
  rimHighlight: 'rgba(255, 255, 255, 0.85)',
  shadowColor: 'rgba(18, 38, 32, 0.08)',

  border: '#C0D5C9',
  borderStrong: '#5B7E6E',
  borderFocus: '#0F6468',

  ink: '#122620',
  inkMuted: '#3A584E',
  inkSubtle: '#4C6B61',

  primary: '#0F6468',
  primarySoft: 'rgba(15, 100, 104, 0.10)',
  primaryInk: '#F9FCFA',
  accent: '#2C5596',
  accentSoft: 'rgba(44, 85, 150, 0.10)',
  accentInk: '#F9FCFA',
  success: '#246A34',
  successSoft: 'rgba(36, 106, 52, 0.10)',
  successInk: '#F9FCFA',
  warning: '#875409',
  warningSoft: 'rgba(135, 84, 9, 0.10)',
  warningInk: '#F9FCFA',
  danger: '#B32B26',
  dangerSoft: 'rgba(179, 43, 38, 0.10)',
  dangerInk: '#F9FCFA',

  skyGradient: ['#D0E6DD', '#E1EFE9', '#EFF5F2'],
  skyGlow: 'rgba(218, 245, 236, 0.60)',
  cloudFill: '#F4FAF7',
  cloudShadow: '#BDD7CC',
  cometStart: '#0F6468',
  cometEnd: '#2C5596',
  cordThreads: ['#0F6468', '#2C5596', '#246A34'],

  gridLine: 'rgba(76, 107, 97, 0.26)',
  gridInnerBorder: 'rgba(91, 126, 110, 0.22)',
  ghostStroke: 'rgba(58, 88, 78, 0.20)',
  ghostCurrent: 'rgba(15, 100, 104, 0.72)',
};

export const TOKOYO_DARK: ThemePalette = {
  id: 'tokoyo',
  name: 'Tokoyo Ever-After',
  jpName: '常世',
  filmRef: 'Suzume',
  mode: 'dark',

  bg: '#0F1326',
  surface: '#171D38',
  surfaceElevated: '#1D2546',
  surfaceAlt: '#222B50',
  surfaceGlass: 'rgba(23, 29, 56, 0.88)',
  canvasPaper: '#171E38',
  canvasInk: '#F7F1E7',
  backdropScrim: 'rgba(7, 9, 20, 0.74)',
  rimHighlight: 'rgba(237, 186, 94, 0.16)',
  shadowColor: 'rgba(5, 7, 18, 0.50)',

  border: '#2F3A63',
  borderStrong: '#6C78A6',
  borderFocus: '#EDBA5E',

  ink: '#F6F0E6',
  inkMuted: '#BDC4DD',
  inkSubtle: '#97A1C4',

  primary: '#EDBA5E',
  primarySoft: 'rgba(237, 186, 94, 0.15)',
  primaryInk: '#1C1406',
  accent: '#89BAFA',
  accentSoft: 'rgba(137, 186, 250, 0.15)',
  accentInk: '#0A1529',
  success: '#63D4A8',
  successSoft: 'rgba(99, 212, 168, 0.15)',
  successInk: '#081F17',
  warning: '#F79E68',
  warningSoft: 'rgba(247, 158, 104, 0.15)',
  warningInk: '#241106',
  danger: '#FA8484',
  dangerSoft: 'rgba(250, 132, 132, 0.15)',
  dangerInk: '#260909',

  skyGradient: ['#101630', '#1D2246', '#30233B'],
  skyGlow: 'rgba(237, 186, 94, 0.18)',
  cloudFill: '#252C57',
  cloudShadow: '#131836',
  cometStart: '#89BAFA',
  cometEnd: '#EDBA5E',
  cordThreads: ['#EDBA5E', '#89BAFA', '#F79E68'],

  gridLine: 'rgba(189, 196, 221, 0.22)',
  gridInnerBorder: 'rgba(151, 161, 196, 0.18)',
  ghostStroke: 'rgba(246, 240, 230, 0.18)',
  ghostCurrent: 'rgba(237, 186, 94, 0.78)',
};

export const SHINKAI_SCENES: Record<ShinkaiSceneId, ThemePalette> = {
  tenki: TENKI_LIGHT,
  kotonoha: KOTONOHA_LIGHT,
  kataware: KATAWARE_DARK,
  tokoyo: TOKOYO_DARK,
};

export const LIGHT_SCENES: readonly ThemePalette[] = [TENKI_LIGHT, KOTONOHA_LIGHT];

export const DARK_SCENES: readonly ThemePalette[] = [KATAWARE_DARK, TOKOYO_DARK];

export const SCENE_TAGLINES: Record<ShinkaiSceneId, string> = {
  tenki: 'Summer sky break',
  kotonoha: 'Emerald rain garden',
  kataware: 'Twilight comet sky',
  tokoyo: 'Starry dawn horizon',
};

export const FONTS = {
  serifRegular: 'ShipporiMincho_700Bold',
  serifSemiBold: 'ShipporiMincho_700Bold',
  serifBold: 'ShipporiMincho_700Bold',
  sansRegular: 'ZenKakuGothicNew_500Medium',
  sansMedium: 'ZenKakuGothicNew_500Medium',
  sansBold: 'ZenKakuGothicNew_700Bold',
  brush: 'KleeOne_600SemiBold',
  jpRegular: 'KleeOne_600SemiBold',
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
    description: 'Core syllabary and voiced sounds',
  },
  katakana: {
    id: 'katakana',
    label: 'Katakana',
    shortLabel: 'Kata',
    jpMark: 'ア',
    description: 'Loanwords and emphasis script',
  },
  n5: {
    id: 'n5',
    label: 'JLPT N5',
    shortLabel: 'N5',
    jpMark: '五',
    description: 'Foundational daily vocabulary and kanji',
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
    description: 'Intermediate reading and writing',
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
    description: 'Advanced kanji and literary vocabulary',
  },
};

export type RatingTone = 'danger' | 'warning' | 'success' | 'primary';

export interface RatingOption {
  rating: Rating;
  label: string;
  jpLabel: string;
  tone: RatingTone;
}

export const RATING_OPTIONS: readonly RatingOption[] = [
  { rating: 1, label: 'Again', jpLabel: '再', tone: 'danger' },
  { rating: 2, label: 'Hard', jpLabel: '難', tone: 'warning' },
  { rating: 3, label: 'Good', jpLabel: '良', tone: 'success' },
  { rating: 4, label: 'Easy', jpLabel: '易', tone: 'primary' },
];

export function resolvePalette(
  pref: ThemePreference,
  systemScheme: 'light' | 'dark' | null | undefined,
  lightScene: LightSceneId = 'tenki',
  darkScene: DarkSceneId = 'kataware',
): ThemePalette {
  const effective = pref === 'system' ? (systemScheme ?? 'light') : pref;
  if (effective === 'dark') {
    return darkScene === 'tokoyo' ? TOKOYO_DARK : KATAWARE_DARK;
  }
  return lightScene === 'kotonoha' ? KOTONOHA_LIGHT : TENKI_LIGHT;
}

const NATIVE_SHADOW_HEX: Record<ShinkaiSceneId, string> = {
  tenki: '#162D4F',
  kotonoha: '#122620',
  kataware: '#040814',
  tokoyo: '#050712',
};

const WEB_BOX_SHADOW: Record<ShinkaiSceneId, string> = {
  tenki: '0 1px 2px rgba(17, 34, 56, 0.05), 0 8px 24px rgba(17, 34, 56, 0.06)',
  kotonoha: '0 1px 2px rgba(18, 38, 32, 0.05), 0 8px 24px rgba(18, 38, 32, 0.06)',
  kataware: '0 10px 28px rgba(4, 8, 20, 0.42)',
  tokoyo: '0 10px 28px rgba(5, 7, 18, 0.44)',
};

export function cardShadowStyle(palette: ThemePalette): ViewStyle {
  const border: ViewStyle =
    palette.mode === 'dark'
      ? { borderWidth: 1, borderColor: palette.border, borderTopColor: palette.rimHighlight }
      : { borderWidth: 1, borderColor: palette.border };

  if (Platform.OS === 'web') {
    return { ...border, boxShadow: WEB_BOX_SHADOW[palette.id] };
  }

  return {
    ...border,
    shadowColor: NATIVE_SHADOW_HEX[palette.id],
    shadowOpacity: palette.mode === 'dark' ? 0.42 : 0.08,
    shadowRadius: palette.mode === 'dark' ? 14 : 12,
    shadowOffset: { width: 0, height: palette.mode === 'dark' ? 6 : 4 },
    elevation: palette.mode === 'dark' ? 6 : 2,
  };
}

export const SCENERY = {
  white: '#FFFFFF',
  sky: '#1177C9',
  shade: '#063464',
  nightShade: '#070C27',
  window: 'rgba(15,64,120,0.24)',
  rim: 'rgba(255,255,255,0.4)',
  glow: 'rgba(255,255,255,0.7)',
  textShadow: 'rgba(10,45,94,0.6)',
  fire: '#FFAC57',
  words: { tint: '#FFF7FA', action: '#BE3D69', dark: '#FFA4C1', soft: '#FADEE8' },
  writing: { tint: '#F3FCFD', action: '#067D80', dark: '#7EE1D3', soft: '#CDEEEB' },
} as const;
