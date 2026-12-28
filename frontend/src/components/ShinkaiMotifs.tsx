import React, { useId } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, {
  Circle,
  ClipPath,
  Defs,
  Ellipse,
  G,
  Line,
  LinearGradient,
  Path,
  Polygon,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';
import type { ShinkaiSceneId } from '../storage/types';
import { FONTS, SHINKAI_SCENES, type ThemePalette } from '../theme/tokens';

function useSvgPrefix(tag: string): string {
  const raw = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  return `${tag}-${raw}`;
}

function buildKumihimoStrand(phaseShift: number): string {
  const points: string[] = [];
  for (let x = 0; x <= 320; x += 4) {
    const y = 5 + 2.35 * Math.sin((x / 20) * Math.PI * 2 + phaseShift);
    points.push(`${x === 0 ? 'M' : 'L'} ${x} ${y.toFixed(2)}`);
  }
  return points.join(' ');
}

const KUMIHIMO_STRANDS = [
  buildKumihimoStrand(0),
  buildKumihimoStrand((Math.PI * 2) / 3),
  buildKumihimoStrand((Math.PI * 4) / 3),
] as const;

const DECORATIVE_PROPS = {
  accessible: false,
  importantForAccessibility: 'no-hide-descendants' as const,
  'aria-hidden': true,
};

function TenkiSkyArt({ palette }: { palette: ThemePalette }): React.JSX.Element {
  return (
    <G>
      <Polygon points="745,0 808,0 676,180 600,180" fill="#FFF9EC" fillOpacity={0.14} />
      <Polygon points="834,0 886,0 768,180 712,180" fill="#FFF9EC" fillOpacity={0.11} />
      <Polygon points="908,0 948,0 854,180 808,180" fill="#FFF9EC" fillOpacity={0.09} />
      <Path
        d="M 620 180 C 632 146 664 134 692 142 C 708 110 746 96 778 110 C 796 74 844 62 880 86 C 906 70 944 80 960 104 L 960 180 Z"
        fill={palette.cloudShadow}
        fillOpacity={0.62}
      />
      <Path
        d="M 648 180 C 658 148 690 138 716 146 C 734 114 772 104 800 120 C 818 84 862 74 894 96 C 918 82 946 90 960 112 L 960 180 Z"
        fill={palette.cloudFill}
        fillOpacity={0.92}
      />
      <Path
        d="M 692 180 C 712 156 756 152 790 160 C 824 142 874 142 908 158 C 928 148 948 152 960 162 L 960 180 Z"
        fill={palette.cloudShadow}
        fillOpacity={0.5}
      />
      <G opacity={0.36}>
        <Rect x={874} y={131} width={44} height={3.2} rx={1} fill={palette.accent} />
        <Rect x={880} y={138} width={32} height={2.4} fill={palette.accent} />
        <Rect x={884} y={134} width={3.2} height={32} fill={palette.accent} />
        <Rect x={905} y={134} width={3.2} height={32} fill={palette.accent} />
        <Rect x={864} y={164} width={76} height={16} fill={palette.inkMuted} fillOpacity={0.45} />
      </G>
    </G>
  );
}

const KATAWARE_STARS: readonly [number, number, number, number][] = [
  [546, 26, 1.0, 0.52],
  [594, 48, 1.3, 0.68],
  [648, 22, 1.1, 0.58],
  [704, 38, 1.5, 0.8],
  [758, 18, 1.0, 0.48],
  [814, 62, 1.2, 0.65],
  [864, 30, 1.4, 0.78],
  [912, 54, 1.0, 0.55],
  [934, 86, 1.2, 0.62],
  [672, 86, 0.9, 0.45],
];

function KatawareSkyArt({
  palette,
  cometId,
}: {
  palette: ThemePalette;
  cometId: string;
}): React.JSX.Element {
  return (
    <G>
      {KATAWARE_STARS.map(([cx, cy, r, op], idx) => (
        <Circle key={idx} cx={cx} cy={cy} r={r} fill={palette.ink} fillOpacity={op} />
      ))}
      <Path
        d="M 926 18 Q 796 52 628 96"
        stroke={`url(#${cometId})`}
        strokeWidth={11}
        strokeOpacity={0.14}
        strokeLinecap="round"
        fill="none"
      />
      <Path
        d="M 926 18 Q 796 52 628 96"
        stroke={`url(#${cometId})`}
        strokeWidth={2.8}
        strokeOpacity={0.82}
        strokeLinecap="round"
        fill="none"
      />
      <Path
        d="M 852 38 Q 758 68 656 110"
        stroke={palette.cometEnd}
        strokeWidth={1.4}
        strokeOpacity={0.62}
        strokeLinecap="round"
        fill="none"
      />
      <Circle cx={628} cy={96} r={7.5} fill={palette.cometStart} fillOpacity={0.22} />
      <Circle cx={628} cy={96} r={2.8} fill={palette.ink} fillOpacity={0.95} />
      <Circle cx={656} cy={110} r={1.8} fill={palette.cometEnd} fillOpacity={0.85} />
      <Path
        d="M 590 180 Q 686 126 774 146 Q 852 122 960 138 L 960 180 Z"
        fill={palette.cloudFill}
        fillOpacity={0.78}
      />
      <Path
        d="M 656 180 Q 758 142 848 158 Q 906 146 960 156 L 960 180 Z"
        fill={palette.cloudShadow}
        fillOpacity={0.88}
      />
      <Path
        d="M 656 178 Q 758 142 848 158 Q 906 146 960 156"
        stroke={palette.cometEnd}
        strokeWidth={1}
        strokeOpacity={0.34}
        fill="none"
      />
    </G>
  );
}

const KOTONOHA_RAIN: readonly [number, number, number, number, number][] = [
  [618, 12, 602, 62, 0.2],
  [668, 28, 650, 84, 0.24],
  [712, 8, 694, 68, 0.2],
  [756, 36, 738, 98, 0.25],
  [802, 18, 784, 82, 0.22],
  [848, 42, 830, 102, 0.2],
  [892, 16, 874, 74, 0.22],
  [932, 34, 916, 90, 0.18],
];

function KotonohaSkyArt({ palette }: { palette: ThemePalette }): React.JSX.Element {
  return (
    <G>
      <Circle cx={676} cy={52} r={22} fill={palette.cloudFill} fillOpacity={0.32} />
      <Circle cx={748} cy={78} r={14} fill={palette.cloudFill} fillOpacity={0.28} />
      <Circle cx={816} cy={46} r={18} fill={palette.cloudFill} fillOpacity={0.24} />
      <Circle cx={884} cy={88} r={12} fill={palette.cloudFill} fillOpacity={0.26} />
      {KOTONOHA_RAIN.map(([x1, y1, x2, y2, op], idx) => (
        <Line
          key={idx}
          x1={x1}
          y1={y1}
          x2={x2}
          y2={y2}
          stroke={palette.cometStart}
          strokeWidth={1.05}
          strokeOpacity={op}
          strokeLinecap="round"
        />
      ))}
      <Polygon points="824,0 960,0 960,44 854,24" fill={palette.inkMuted} fillOpacity={0.14} />
      <Line x1={824} y1={0} x2={854} y2={24} stroke={palette.inkMuted} strokeOpacity={0.22} strokeWidth={1.2} />
      <Path
        d="M 636 180 Q 748 134 868 148 Q 920 140 960 148 L 960 180 Z"
        fill={palette.cloudShadow}
        fillOpacity={0.48}
      />
      <Ellipse cx={742} cy={146} rx={36} ry={5.5} stroke={palette.cometStart} strokeOpacity={0.28} strokeWidth={1} fill="none" />
      <Ellipse cx={742} cy={146} rx={20} ry={3.2} stroke={palette.cometStart} strokeOpacity={0.36} strokeWidth={0.9} fill="none" />
      <Ellipse cx={862} cy={156} rx={28} ry={4.2} stroke={palette.cometEnd} strokeOpacity={0.24} strokeWidth={1} fill="none" />
      <Ellipse cx={862} cy={156} rx={14} ry={2.1} stroke={palette.cometEnd} strokeOpacity={0.32} strokeWidth={0.9} fill="none" />
    </G>
  );
}

const TOKOYO_STARS: readonly [number, number, number, number][] = [
  [534, 24, 1.0, 0.48],
  [586, 56, 1.3, 0.72],
  [632, 32, 1.1, 0.56],
  [688, 18, 1.5, 0.82],
  [726, 48, 1.0, 0.52],
  [774, 28, 1.4, 0.78],
  [818, 62, 1.1, 0.6],
  [856, 22, 1.3, 0.74],
  [904, 42, 1.6, 0.85],
  [936, 70, 1.0, 0.54],
  [664, 78, 0.9, 0.45],
  [752, 86, 1.1, 0.58],
];

function TokoyoSkyArt({ palette }: { palette: ThemePalette }): React.JSX.Element {
  return (
    <G>
      <Path
        d="M 556 128 Q 732 68 946 12"
        stroke={palette.cometStart}
        strokeWidth={26}
        strokeOpacity={0.07}
        strokeLinecap="round"
        fill="none"
      />
      {TOKOYO_STARS.map(([cx, cy, r, op], idx) => (
        <Circle key={idx} cx={cx} cy={cy} r={r} fill={palette.ink} fillOpacity={op} />
      ))}
      <Path
        d="M 608 180 Q 736 138 854 146 Q 912 142 960 150 L 960 180 Z"
        fill={palette.cloudFill}
        fillOpacity={0.72}
      />
      <Path
        d="M 640 180 Q 768 148 886 156 Q 928 152 960 158 L 960 180 Z"
        fill={palette.cloudShadow}
        fillOpacity={0.86}
      />
      <Path
        d="M 664 166 Q 796 146 960 154"
        stroke={palette.cometEnd}
        strokeWidth={1.3}
        strokeOpacity={0.44}
        fill="none"
      />
      <Polygon points="866,154 888,154 912,180 848,180" fill={palette.cometEnd} fillOpacity={0.18} />
      <Rect
        x={864}
        y={110}
        width={24}
        height={44}
        rx={1}
        fill={palette.skyGradient[2]}
        stroke={palette.ink}
        strokeOpacity={0.62}
        strokeWidth={1.8}
      />
      <Polygon points="866,112 878,116 878,151 866,153" fill={palette.ink} fillOpacity={0.3} />
      <Circle cx={875} cy={134} r={1.4} fill={palette.cometEnd} fillOpacity={0.9} />
    </G>
  );
}

export interface ShinkaiSkyHeaderProps {
  palette: ThemePalette;
  compact?: boolean;
  height?: number;
  children?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}

export function ShinkaiSkyHeader({
  palette,
  compact = false,
  height,
  children,
  style,
}: ShinkaiSkyHeaderProps): React.JSX.Element {
  const prefix = useSvgPrefix('sky');
  const skyId = `${prefix}-grad`;
  const glowId = `${prefix}-glow`;
  const fadeId = `${prefix}-fade`;
  const cometId = `${prefix}-comet`;
  const clipId = `${prefix}-clip`;
  const resolvedHeight = height ?? (compact ? 160 : 180);

  return (
    <View style={[styles.skyContainer, { minHeight: resolvedHeight, backgroundColor: palette.bg }, style]}>
      <View style={StyleSheet.absoluteFill} pointerEvents="none" {...DECORATIVE_PROPS}>
        <Svg width="100%" height="100%" viewBox="0 0 960 180" preserveAspectRatio="xMaxYMid slice">
          <Defs>
            <LinearGradient id={skyId} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0%" stopColor={palette.skyGradient[0]} />
              <Stop offset="58%" stopColor={palette.skyGradient[1]} />
              <Stop offset="100%" stopColor={palette.skyGradient[2]} />
            </LinearGradient>
            <RadialGradient id={glowId} cx="82%" cy={palette.mode === 'dark' ? '82%' : '26%'} r="42%">
              <Stop offset="0%" stopColor={palette.skyGlow} stopOpacity="1" />
              <Stop offset="100%" stopColor={palette.skyGlow} stopOpacity="0" />
            </RadialGradient>
            <LinearGradient id={cometId} x1="1" y1="0" x2="0" y2="1">
              <Stop offset="0%" stopColor={palette.cometEnd} />
              <Stop offset="55%" stopColor={palette.cometStart} />
              <Stop offset="100%" stopColor={palette.ink} />
            </LinearGradient>
            <LinearGradient id={fadeId} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0%" stopColor={palette.bg} stopOpacity="0" />
              <Stop offset="70%" stopColor={palette.bg} stopOpacity="0" />
              <Stop offset="88%" stopColor={palette.bg} stopOpacity="0.65" />
              <Stop offset="100%" stopColor={palette.bg} stopOpacity="1" />
            </LinearGradient>
            <ClipPath id={clipId}>
              <Rect x={0} y={0} width={960} height={180} />
            </ClipPath>
          </Defs>
          <G clipPath={`url(#${clipId})`}>
            <Rect x={0} y={0} width={960} height={180} fill={`url(#${skyId})`} />
            <Rect x={0} y={0} width={960} height={180} fill={`url(#${glowId})`} />
            {palette.id === 'tenki' ? <TenkiSkyArt palette={palette} /> : null}
            {palette.id === 'kataware' ? <KatawareSkyArt palette={palette} cometId={cometId} /> : null}
            {palette.id === 'kotonoha' ? <KotonohaSkyArt palette={palette} /> : null}
            {palette.id === 'tokoyo' ? <TokoyoSkyArt palette={palette} /> : null}
            <Rect x={0} y={0} width={960} height={180} fill={`url(#${fadeId})`} />
          </G>
        </Svg>
      </View>
      <View style={styles.skyContent}>{children}</View>
    </View>
  );
}

export interface ShinkaiAmbientWashProps {
  palette: ThemePalette;
  height?: number;
  style?: StyleProp<ViewStyle>;
}

export function ShinkaiAmbientWash({
  palette,
  height = 56,
  style,
}: ShinkaiAmbientWashProps): React.JSX.Element {
  const gradId = useSvgPrefix('wash');
  const topOpacity = palette.mode === 'dark' ? 0.35 : 0.22;

  return (
    <View
      style={[styles.ambientWash, { height }, style]}
      pointerEvents="none"
      {...DECORATIVE_PROPS}
    >
      <Svg width="100%" height={height} viewBox="0 0 100 56" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0%" stopColor={palette.skyGradient[0]} stopOpacity={topOpacity} />
            <Stop offset="55%" stopColor={palette.skyGradient[1]} stopOpacity={topOpacity * 0.4} />
            <Stop offset="100%" stopColor={palette.skyGradient[1]} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Rect x={0} y={0} width={100} height={56} fill={`url(#${gradId})`} />
      </Svg>
    </View>
  );
}

export interface KumihimoCordBarProps {
  progress: number;
  palette: ThemePalette;
  height?: number;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}

export function KumihimoCordBar({
  progress,
  palette,
  height = 9,
  accessibilityLabel = 'Progress',
  style,
}: KumihimoCordBarProps): React.JSX.Element {
  const clipId = useSvgPrefix('kumi');
  const clamped = Math.max(0, Math.min(1, Number.isFinite(progress) ? progress : 0));
  const fillWidth = clamped * 320;
  const radius = height / 2;

  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(clamped * 100) }}
      style={[
        styles.cordTrack,
        {
          height,
          borderRadius: radius,
          backgroundColor: palette.surfaceAlt,
          borderColor: palette.border,
        },
        style,
      ]}
    >
      <Svg width="100%" height={height} viewBox="0 0 320 10" preserveAspectRatio="none">
        <Defs>
          <ClipPath id={clipId}>
            <Rect x={0} y={0} width={fillWidth} height={10} rx={5} />
          </ClipPath>
        </Defs>
        <G clipPath={`url(#${clipId})`}>
          <Rect x={0} y={0} width={320} height={10} fill={palette.cordThreads[1]} fillOpacity={0.22} />
          {KUMIHIMO_STRANDS.map((d, idx) => (
            <Path
              key={idx}
              d={d}
              stroke={palette.cordThreads[idx]}
              strokeWidth={2.35}
              strokeLinecap="round"
              fill="none"
            />
          ))}
        </G>
      </Svg>
    </View>
  );
}

export function CometDivider({
  palette,
  style,
}: {
  palette: ThemePalette;
  style?: StyleProp<ViewStyle>;
}): React.JSX.Element {
  const prefix = useSvgPrefix('comet-div');
  const leftId = `${prefix}-l`;
  const rightId = `${prefix}-r`;

  return (
    <View style={[styles.dividerRow, style]} pointerEvents="none" {...DECORATIVE_PROPS}>
      <Svg style={styles.dividerLine} height={2} viewBox="0 0 100 2" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id={leftId} x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0%" stopColor={palette.border} stopOpacity={0} />
            <Stop offset="100%" stopColor={palette.border} stopOpacity={0.9} />
          </LinearGradient>
        </Defs>
        <Rect x={0} y={0.5} width={100} height={1} fill={`url(#${leftId})`} />
      </Svg>
      <Svg width={12} height={12} viewBox="0 0 12 12">
        <Path
          d="M 6 0.8 L 7.3 4.7 L 11.2 6 L 7.3 7.3 L 6 11.2 L 4.7 7.3 L 0.8 6 L 4.7 4.7 Z"
          fill={palette.cometStart}
          fillOpacity={0.82}
        />
        <Circle cx={6} cy={6} r={1.1} fill={palette.surfaceElevated} fillOpacity={0.9} />
      </Svg>
      <Svg style={styles.dividerLine} height={2} viewBox="0 0 100 2" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id={rightId} x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0%" stopColor={palette.border} stopOpacity={0.9} />
            <Stop offset="100%" stopColor={palette.border} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Rect x={0} y={0.5} width={100} height={1} fill={`url(#${rightId})`} />
      </Svg>
    </View>
  );
}

export interface SuzumeDoorFrameProps {
  palette: ThemePalette;
  size?: number;
  style?: StyleProp<ViewStyle>;
}

export function SuzumeDoorFrame({
  palette,
  size = 104,
  style,
}: SuzumeDoorFrameProps): React.JSX.Element {
  const prefix = useSvgPrefix('door');
  const skyId = `${prefix}-sky`;
  const dawnId = `${prefix}-dawn`;
  const width = Math.round(size * (88 / 104));
  const frameFill = palette.mode === 'dark' ? '#EDE7DC' : '#FFFFFF';
  const frameStroke = palette.mode === 'dark' ? '#B9B0A0' : palette.ink;

  return (
    <View style={[styles.doorWrap, { width, height: size }, style]} pointerEvents="none" {...DECORATIVE_PROPS}>
      <Svg width={width} height={size} viewBox="0 0 88 104">
        <Defs>
          <LinearGradient id={skyId} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0%" stopColor={palette.skyGradient[0]} />
            <Stop offset="55%" stopColor={palette.skyGradient[1]} />
            <Stop offset="100%" stopColor={palette.skyGradient[2]} />
          </LinearGradient>
          <LinearGradient id={dawnId} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0%" stopColor={palette.cometStart} stopOpacity={0.28} />
            <Stop offset="100%" stopColor={palette.cometEnd} stopOpacity={0.55} />
          </LinearGradient>
        </Defs>
        <Ellipse cx={44} cy={96} rx={34} ry={4.5} fill={palette.skyGlow} fillOpacity={0.7} />
        <Line x1={8} y1={95} x2={80} y2={95} stroke={palette.borderStrong} strokeOpacity={0.5} strokeWidth={1} />
        <Rect x={15} y={10} width={58} height={85} rx={2} fill={frameFill} stroke={frameStroke} strokeWidth={1.5} />
        <Rect x={20} y={15} width={48} height={79} fill={`url(#${skyId})`} />
        <Rect x={20} y={15} width={48} height={79} fill={`url(#${dawnId})`} />
        <Circle cx={52} cy={28} r={1.2} fill="#FAFBFD" fillOpacity={0.9} />
        <Circle cx={61} cy={38} r={0.9} fill="#FAFBFD" fillOpacity={0.75} />
        <Circle cx={48} cy={46} r={0.85} fill="#FAFBFD" fillOpacity={0.7} />
        <Circle cx={58} cy={56} r={1.0} fill="#FAFBFD" fillOpacity={0.8} />
        <Path d="M 55 21 L 55.8 23.2 L 58 24 L 55.8 24.8 L 55 27 L 54.2 24.8 L 52 24 L 54.2 23.2 Z" fill="#FAFBFD" fillOpacity={0.9} />
        <Polygon points="20,15 44,21 44,89 20,94" fill={frameFill} stroke={frameStroke} strokeWidth={1.3} />
        <Polygon points="24,22 40,26 40,51 24,51" fill="none" stroke={frameStroke} strokeOpacity={0.4} strokeWidth={0.9} />
        <Polygon points="24,57 40,57 40,83 24,87" fill="none" stroke={frameStroke} strokeOpacity={0.4} strokeWidth={0.9} />
        <Circle cx={39.5} cy={55} r={3.2} fill="#EDBA5E" fillOpacity={0.35} />
        <Circle cx={39.5} cy={55} r={1.4} fill="#EDBA5E" />
        <Rect x={12} y={8} width={64} height={3.5} rx={1} fill={frameFill} stroke={frameStroke} strokeWidth={1.2} />
      </Svg>
    </View>
  );
}

export interface ShinkaiSealProps {
  char: string;
  palette: ThemePalette;
  size?: number;
  tone?: 'accent' | 'primary';
}

export function ShinkaiSeal({
  char,
  palette,
  size = 44,
  tone = 'accent',
}: ShinkaiSealProps): React.JSX.Element {
  const stroke = tone === 'primary' ? palette.primary : palette.accent;
  const fill = tone === 'primary' ? palette.primarySoft : palette.accentSoft;

  return (
    <View
      style={[
        styles.sealOuter,
        {
          width: size,
          height: size,
          borderColor: stroke,
          backgroundColor: fill,
        },
      ]}
      {...DECORATIVE_PROPS}
    >
      <View style={[styles.sealInner, { borderColor: stroke }]}>
        <Text
          allowFontScaling={false}
          style={[
            styles.sealChar,
            {
              color: stroke,
              fontSize: Math.round(size * 0.52),
              lineHeight: Math.round(size * 0.62),
            },
          ]}
        >
          {char}
        </Text>
      </View>
    </View>
  );
}

function SwatchMotif({ palette, cometId }: { palette: ThemePalette; cometId: string }): React.JSX.Element {
  if (palette.id === 'tenki') {
    return (
      <G>
        <Polygon points="146,0 168,0 132,56 108,56" fill="#FFF9EC" fillOpacity={0.16} />
        <Path
          d="M 106 56 C 114 40 130 34 142 38 C 152 22 174 18 190 28 C 200 22 212 26 220 34 L 220 56 Z"
          fill={palette.cloudShadow}
          fillOpacity={0.62}
        />
        <Path
          d="M 118 56 C 126 42 142 36 154 42 C 164 26 184 24 198 34 C 206 28 214 32 220 38 L 220 56 Z"
          fill={palette.cloudFill}
          fillOpacity={0.94}
        />
        <Rect x={188} y={39} width={16} height={1.8} fill={palette.accent} fillOpacity={0.55} />
        <Rect x={191} y={40} width={1.6} height={12} fill={palette.accent} fillOpacity={0.55} />
        <Rect x={199} y={40} width={1.6} height={12} fill={palette.accent} fillOpacity={0.55} />
      </G>
    );
  }
  if (palette.id === 'kataware') {
    return (
      <G>
        <Circle cx={44} cy={14} r={1} fill={palette.ink} fillOpacity={0.65} />
        <Circle cx={92} cy={12} r={1.2} fill={palette.ink} fillOpacity={0.75} />
        <Circle cx={182} cy={16} r={1.1} fill={palette.ink} fillOpacity={0.7} />
        <Path d="M 206 8 Q 148 20 82 34" stroke={`url(#${cometId})`} strokeWidth={2.2} strokeLinecap="round" fill="none" />
        <Circle cx={82} cy={34} r={2.2} fill={palette.ink} />
        <Path d="M 96 56 Q 146 38 188 46 Q 204 42 220 45 L 220 56 Z" fill={palette.cloudShadow} />
      </G>
    );
  }
  if (palette.id === 'kotonoha') {
    return (
      <G>
        <Circle cx={148} cy={18} r={9} fill={palette.cloudFill} fillOpacity={0.35} />
        <Line x1={126} y1={4} x2={116} y2={30} stroke={palette.cometStart} strokeOpacity={0.28} strokeWidth={1} />
        <Line x1={164} y1={8} x2={154} y2={36} stroke={palette.cometStart} strokeOpacity={0.28} strokeWidth={1} />
        <Line x1={196} y1={6} x2={186} y2={32} stroke={palette.cometStart} strokeOpacity={0.24} strokeWidth={1} />
        <Ellipse cx={148} cy={44} rx={24} ry={4} stroke={palette.cometStart} strokeOpacity={0.34} strokeWidth={1} fill="none" />
        <Ellipse cx={148} cy={44} rx={12} ry={2} stroke={palette.cometStart} strokeOpacity={0.42} strokeWidth={0.9} fill="none" />
      </G>
    );
  }
  return (
    <G>
      <Circle cx={42} cy={14} r={1.1} fill={palette.ink} fillOpacity={0.75} />
      <Circle cx={98} cy={18} r={0.9} fill={palette.ink} fillOpacity={0.6} />
      <Circle cx={146} cy={12} r={1.3} fill={palette.ink} fillOpacity={0.85} />
      <Path d="M 102 56 Q 156 40 220 46 L 220 56 Z" fill={palette.cloudShadow} />
      <Path d="M 114 48 Q 166 41 220 46" stroke={palette.cometEnd} strokeWidth={1.1} strokeOpacity={0.5} fill="none" />
      <Rect x={176} y={24} width={14} height={24} rx={1} fill={palette.skyGradient[2]} stroke={palette.ink} strokeWidth={1.4} strokeOpacity={0.75} />
      <Circle cx={182} cy={36} r={1.2} fill={palette.cometEnd} />
    </G>
  );
}

export interface ScenePreviewSwatchProps {
  scene: ThemePalette | ShinkaiSceneId;
  height?: number;
  style?: StyleProp<ViewStyle>;
}

export function ScenePreviewSwatch({
  scene,
  height = 56,
  style,
}: ScenePreviewSwatchProps): React.JSX.Element {
  const palette = typeof scene === 'string' ? SHINKAI_SCENES[scene] : scene;
  const prefix = useSvgPrefix('swatch');
  const skyId = `${prefix}-sky`;
  const glowId = `${prefix}-glow`;
  const cometId = `${prefix}-comet`;

  return (
    <View
      style={[styles.swatchWrap, { height, borderColor: palette.border }, style]}
      pointerEvents="none"
      {...DECORATIVE_PROPS}
    >
      <Svg width="100%" height={height} viewBox="0 0 220 56" preserveAspectRatio="xMidYMid slice">
        <Defs>
          <LinearGradient id={skyId} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0%" stopColor={palette.skyGradient[0]} />
            <Stop offset="58%" stopColor={palette.skyGradient[1]} />
            <Stop offset="100%" stopColor={palette.skyGradient[2]} />
          </LinearGradient>
          <RadialGradient id={glowId} cx="80%" cy={palette.mode === 'dark' ? '85%' : '25%'} r="48%">
            <Stop offset="0%" stopColor={palette.skyGlow} stopOpacity="1" />
            <Stop offset="100%" stopColor={palette.skyGlow} stopOpacity="0" />
          </RadialGradient>
          <LinearGradient id={cometId} x1="1" y1="0" x2="0" y2="1">
            <Stop offset="0%" stopColor={palette.cometEnd} />
            <Stop offset="60%" stopColor={palette.cometStart} />
            <Stop offset="100%" stopColor={palette.ink} />
          </LinearGradient>
        </Defs>
        <Rect x={0} y={0} width={220} height={56} fill={`url(#${skyId})`} />
        <Rect x={0} y={0} width={220} height={56} fill={`url(#${glowId})`} />
        <SwatchMotif palette={palette} cometId={cometId} />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  skyContainer: {
    width: '100%',
    overflow: 'hidden',
    position: 'relative',
  },
  skyContent: {
    flex: 1,
    zIndex: 1,
  },
  ambientWash: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    overflow: 'hidden',
  },
  cordTrack: {
    width: '100%',
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
  },
  dividerRow: {
    width: '100%',
    height: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dividerLine: {
    flex: 1,
  },
  doorWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  sealOuter: {
    borderWidth: 1.5,
    borderRadius: 9,
    padding: 3,
  },
  sealInner: {
    flex: 1,
    borderWidth: 0.75,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sealChar: {
    fontFamily: FONTS.brush,
    textAlign: 'center',
  },
  swatchWrap: {
    width: '100%',
    borderRadius: 8,
    overflow: 'hidden',
    borderWidth: 1,
  },
});
