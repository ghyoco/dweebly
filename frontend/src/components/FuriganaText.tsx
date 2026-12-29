import React from 'react';
import {
  Platform,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { FONTS } from '../theme/tokens';

export interface FuriganaPart {
  readonly text: string;
  readonly reading?: string;
  readonly color?: string;
  readonly furiganaColor?: string;
  readonly underline?: boolean;
}

export interface FuriganaTextProps {
  segments: readonly FuriganaPart[];
  showFurigana?: boolean;
  textStyle?: StyleProp<TextStyle>;
  furiganaStyle?: StyleProp<TextStyle>;
  furiganaColor?: string;
  furiganaSize?: number;
  align?: 'center' | 'left';
  style?: StyleProp<ViewStyle>;
  selectable?: boolean;
}

const JA_TEXT_PROPS: Partial<TextProps> =
  Platform.OS === 'web' ? ({ lang: 'ja' } as Partial<TextProps>) : {};

const CLOSING_PUNCT = /^[。、？！）」』】・…,.!?]$/;
const OPENING_PUNCT = /^[（「『【]$/;

// Splits plain kana runs into wrappable units while keeping blanks (\u2060) and Japanese punctuation glued.
function tokenizePlain(text: string): string[] {
  const tokens: string[] = [];
  let glueNext = false;
  for (const ch of text) {
    if (ch === '\u2060') {
      if (tokens.length > 0) tokens[tokens.length - 1] += ch;
      glueNext = true;
    } else if (glueNext && tokens.length > 0) {
      tokens[tokens.length - 1] += ch;
      glueNext = false;
    } else if (CLOSING_PUNCT.test(ch) && tokens.length > 0) {
      tokens[tokens.length - 1] += ch;
    } else {
      tokens.push(ch);
      if (OPENING_PUNCT.test(ch)) glueNext = true;
    }
  }
  return tokens;
}

function PlainText({
  segments,
  textStyle,
  align,
  style,
  selectable,
}: Pick<FuriganaTextProps, 'segments' | 'textStyle' | 'align' | 'style' | 'selectable'>) {
  return (
    <View style={style}>
      <Text
        {...JA_TEXT_PROPS}
        selectable={selectable}
        style={[align === 'center' && styles.textCenter, textStyle]}
      >
        {segments.map((seg, idx) =>
          seg.color || seg.underline ? (
            <Text
              key={idx}
              style={[
                seg.color ? { color: seg.color } : undefined,
                seg.underline ? styles.underline : undefined,
              ]}
            >
              {seg.text}
            </Text>
          ) : (
            <React.Fragment key={idx}>{seg.text}</React.Fragment>
          ),
        )}
      </Text>
    </View>
  );
}

function RubyUnit({
  part,
  rubySize,
  rubyColor,
  textStyle,
  furiganaStyle,
  selectable,
}: {
  part: FuriganaPart;
  rubySize: number;
  rubyColor?: string;
  textStyle?: StyleProp<TextStyle>;
  furiganaStyle?: StyleProp<TextStyle>;
  selectable?: boolean;
}) {
  const lineHeight = Math.round(rubySize * 1.25);
  const color = part.furiganaColor ?? rubyColor;
  return (
    <View style={styles.rubyUnit}>
      <Text
        {...JA_TEXT_PROPS}
        selectable={selectable}
        style={[styles.ruby, { fontSize: rubySize, lineHeight, color }, furiganaStyle]}
      >
        {part.reading}
      </Text>
      <Text
        {...JA_TEXT_PROPS}
        selectable={selectable}
        style={[
          textStyle,
          part.color ? { color: part.color } : undefined,
          part.underline ? styles.underline : undefined,
        ]}
      >
        {part.text}
      </Text>
    </View>
  );
}

export function FuriganaText({
  segments,
  showFurigana = true,
  textStyle,
  furiganaStyle,
  furiganaColor,
  furiganaSize = 11,
  align = 'center',
  style,
  selectable,
}: FuriganaTextProps): React.JSX.Element {
  const hasReadings = showFurigana && segments.some((seg) => Boolean(seg.reading));
  if (!hasReadings) {
    return (
      <PlainText
        segments={segments}
        textStyle={textStyle}
        align={align}
        style={style}
        selectable={selectable}
      />
    );
  }
  return (
    <View style={[styles.row, align === 'center' && styles.center, style]}>
      {segments.map((seg, idx) =>
        seg.reading ? (
          <RubyUnit
            key={`r-${idx}`}
            part={seg}
            rubySize={furiganaSize}
            rubyColor={furiganaColor}
            textStyle={textStyle}
            furiganaStyle={furiganaStyle}
            selectable={selectable}
          />
        ) : (
          tokenizePlain(seg.text).map((token, tIdx) => (
            <View key={`p-${idx}-${tIdx}`} style={styles.plainUnit}>
              <Text
                {...JA_TEXT_PROPS}
                selectable={selectable}
                style={[
                  textStyle,
                  seg.color ? { color: seg.color } : undefined,
                  seg.underline ? styles.underline : undefined,
                ]}
              >
                {token}
              </Text>
            </View>
          ))
        ),
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-end',
    rowGap: 4,
  },
  center: {
    justifyContent: 'center',
  },
  textCenter: {
    textAlign: 'center',
  },
  rubyUnit: {
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingHorizontal: 1,
  },
  plainUnit: {
    justifyContent: 'flex-end',
  },
  ruby: {
    fontFamily: FONTS.jpRegular,
    textAlign: 'center',
    marginBottom: -2,
  },
  underline: {
    textDecorationLine: 'underline',
  },
});
