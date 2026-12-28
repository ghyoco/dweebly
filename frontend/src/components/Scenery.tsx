import React, { useId } from 'react';
import { Image, StyleSheet, View, useWindowDimensions } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useApp } from '../state/AppContext';
import { SCENERY } from '../theme/tokens';

export const scenes = {
  tenki: require('../../assets/scenes/hero.jpg'),
  kataware: require('../../assets/scenes/twilight.jpg'),
  kotonoha: require('../../assets/scenes/rain.jpg'),
  tokoyo: require('../../assets/scenes/dawn.jpg'),
  story: require('../../assets/scenes/story.jpg'),
  words: require('../../assets/scenes/words.jpg'),
  writing: require('../../assets/scenes/writing.jpg'),
} as const;

export function Fade({ color, stops, vertical = false }: {
  color: string; stops: readonly [number, number][]; vertical?: boolean;
}) {
  const id = 'fade' + useId().replace(/\W/g, '');
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} aria-hidden>
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id={id} x1="0%" y1="0%" x2={vertical ? '0%' : '100%'} y2={vertical ? '100%' : '0%'}>
            {stops.map(([offset, opacity]) => (
              <Stop key={offset} offset={offset + '%'} stopColor={color} stopOpacity={opacity} />
            ))}
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}

export function Panorama({ height }: { height?: number }) {
  const { palette } = useApp();
  const { width } = useWindowDimensions();
  const night = palette.mode === 'dark';
  const shade = night ? SCENERY.nightShade : SCENERY.shade;
  // Keep the face at the right third even when a portrait device crops most of the bay.
  const imageWidth = Math.max(width, (height ?? 0) * 2.75);
  const left = (width - imageWidth) * 0.72;
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: shade }]} pointerEvents="none" aria-hidden>
      <Image source={scenes[palette.id]} resizeMode="cover"
        style={{ height: height ?? imageWidth / 2.75, width: imageWidth, left }} />
      {height ? (
        <>
          <Fade color={shade} stops={width < 800 ? [[0, 0.68], [38, 0.48], [70, 0]] : [[0, 0.4], [24, 0.28], [55, 0]]} />
          <Fade color={shade} vertical stops={[[0, 0.73], [12, 0.51], [26, 0.04], [50, 0], [100, 0]]} />
          <Fade color={palette.bg} vertical stops={[[0, 0], [78, 0], [88, 0.16], [98, 1], [100, 1]]} />
        </>
      ) : <View style={[StyleSheet.absoluteFill, { backgroundColor: shade, opacity: 0.58 }]} />}
    </View>
  );
}
