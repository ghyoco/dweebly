import React, { useCallback, useEffect, useState } from 'react';
import {
  Animated,
  Easing,
  Platform,
  Pressable,
  type GestureResponderEvent,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useReducedMotion } from '../hooks/useReducedMotion';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export interface ShinkaiPressableProps extends Omit<PressableProps, 'style' | 'children'> {
  style?: StyleProp<ViewStyle> | ((state: { readonly pressed: boolean }) => StyleProp<ViewStyle>);
  scaleOnPress?: boolean;
  static?: boolean;
  children?: React.ReactNode;
}

const WEB_PRESSABLE_ATTRS =
  Platform.OS === 'web'
    ? ({ dataSet: { shinkaiPressable: 'true' } } as Record<string, unknown>)
    : undefined;

function animateScale(scale: Animated.Value, toValue: number): void {
  Animated.timing(scale, {
    toValue,
    duration: 150,
    easing: Easing.out(Easing.cubic),
    useNativeDriver: Platform.OS !== 'web',
  }).start();
}

export function ShinkaiPressable({
  style,
  scaleOnPress = true,
  static: isStatic = false,
  disabled,
  accessibilityRole = 'button',
  accessibilityState,
  onPressIn,
  onPressOut,
  children,
  ...rest
}: ShinkaiPressableProps): React.JSX.Element {
  const reducedMotion = useReducedMotion();
  const [scale] = useState(() => new Animated.Value(1));
  const [pressed, setPressed] = useState(false);
  const canScale = scaleOnPress && !isStatic && !disabled && !reducedMotion;

  useEffect(() => {
    if (!canScale) {
      scale.stopAnimation();
      scale.setValue(1);
    }
  }, [canScale, scale]);

  const handlePressIn = useCallback(
    (event: GestureResponderEvent) => {
      setPressed(true);
      if (canScale) animateScale(scale, 0.96);
      onPressIn?.(event);
    },
    [canScale, onPressIn, scale],
  );

  const handlePressOut = useCallback(
    (event: GestureResponderEvent) => {
      setPressed(false);
      if (canScale) animateScale(scale, 1);
      onPressOut?.(event);
    },
    [canScale, onPressOut, scale],
  );

  const resolvedStyle: StyleProp<ViewStyle> =
    typeof style === 'function' ? style({ pressed }) : style;

  const webAriaProps =
    Platform.OS === 'web' &&
    accessibilityRole === 'button' &&
    accessibilityState?.selected !== undefined
      ? ({ 'aria-pressed': Boolean(accessibilityState.selected) } as Record<string, unknown>)
      : undefined;

  return (
    <AnimatedPressable
      {...rest}
      {...WEB_PRESSABLE_ATTRS}
      {...webAriaProps}
      disabled={disabled}
      accessibilityRole={accessibilityRole}
      accessibilityState={{ ...accessibilityState, disabled: Boolean(disabled) }}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      style={[
        resolvedStyle,
        canScale ? { transform: [{ scale }] } : undefined,
      ]}
    >
      {children}
    </AnimatedPressable>
  );
}
