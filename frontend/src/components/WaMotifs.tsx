import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { FONTS, type ThemePalette } from '../theme/tokens';

function buildWaveArcs(tileW: number, tileH: number, count: number): string[] {
  const paths: string[] = [];
  const radii = [tileW * 0.48, tileW * 0.34, tileW * 0.2];
  for (let i = -1; i <= count; i += 1) {
    const cx = i * tileW;
    for (const r of radii) {
      paths.push(`M ${cx - r} ${tileH} A ${r} ${r} 0 0 1 ${cx + r} ${tileH}`);
    }
  }
  const half = tileW / 2;
  for (let i = -1; i <= count; i += 1) {
    const cx = i * tileW + half;
    const baseY = tileH * 0.55;
    for (const r of radii) {
      paths.push(`M ${cx - r} ${baseY} A ${r} ${r} 0 0 1 ${cx + r} ${baseY}`);
    }
  }
  return paths;
}

const SEIGAIHA_TILE_W = 44;
const SEIGAIHA_HEIGHT = 24;
const SEIGAIHA_COLS = 26;
const SEIGAIHA_PATHS = buildWaveArcs(SEIGAIHA_TILE_W, SEIGAIHA_HEIGHT, SEIGAIHA_COLS);

export function SeigaihaBand({
  palette,
  height = 22,
}: {
  palette: ThemePalette;
  height?: number;
}): React.JSX.Element {
  return (
    <View
      style={[
        styles.waveWrap,
        { height, borderBottomColor: palette.borderStrong },
      ]}
      pointerEvents="none"
    >
      <Svg
        width="100%"
        height={height}
        viewBox={`0 0 ${SEIGAIHA_TILE_W * SEIGAIHA_COLS} ${SEIGAIHA_HEIGHT}`}
        preserveAspectRatio="xMidYMid slice"
      >
        {SEIGAIHA_PATHS.map((d, idx) => (
          <Path
            key={idx}
            d={d}
            stroke={palette.borderStrong}
            strokeOpacity={0.45}
            strokeWidth={0.9}
            fill="none"
          />
        ))}
      </Svg>
    </View>
  );
}

export function HankoStamp({
  char,
  color,
  size = 42,
}: {
  char: string;
  color: string;
  size?: number;
}): React.JSX.Element {
  return (
    <View
      style={[
        styles.hankoOuter,
        { width: size, height: size, borderColor: color },
      ]}
    >
      <View style={[styles.hankoInner, { borderColor: color }]}>
        <Text
          style={[
            styles.hankoChar,
            { color, fontSize: Math.round(size * 0.56), lineHeight: Math.round(size * 0.66) },
          ]}
        >
          {char}
        </Text>
      </View>
    </View>
  );
}

export function WaDivider({ palette }: { palette: ThemePalette }): React.JSX.Element {
  return (
    <View style={styles.dividerRow}>
      <View style={[styles.dividerLine, { backgroundColor: palette.border }]} />
      <Text style={[styles.dividerGlyph, { color: palette.borderStrong }]}>◇</Text>
      <View style={[styles.dividerLine, { backgroundColor: palette.border }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  waveWrap: {
    width: '100%',
    overflow: 'hidden',
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  hankoOuter: {
    borderWidth: 1.5,
    borderRadius: 3,
    padding: 2,
  },
  hankoInner: {
    flex: 1,
    borderWidth: 0.75,
    borderRadius: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hankoChar: {
    fontFamily: FONTS.brush,
    textAlign: 'center',
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    width: '100%',
  },
  dividerLine: {
    flex: 1,
    height: 1,
  },
  dividerGlyph: {
    fontSize: 10,
  },
});
