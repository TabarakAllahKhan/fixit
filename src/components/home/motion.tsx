import { useEffect, type ReactNode } from 'react';
import { Pressable, View, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { homeMotion } from '@/constants/theme';

/*
 * Approved Home motion (Penpot "Home — 04 Motion Spec"). Animated.View carries
 * only the animated style (plus optional layout style); colours and spacing live
 * on plain className Views nested inside (see auth/AnimatedView.ts).
 */

interface EntranceSpec {
  readonly delay: number;
  readonly duration: number;
  readonly offset: number;
  /** Opacity at the start of the entrance (default 0). A higher value keeps the content visible while it settles. */
  readonly from?: number;
}

interface EntranceProps {
  spec: EntranceSpec;
  children: ReactNode;
  /** Layout only (e.g. `{ flex: 1 }` inside a grid cell). */
  style?: StyleProp<ViewStyle>;
}

/** Fades and rises into place once on mount; static under reduced motion. */
export function Entrance({ spec, children, style }: EntranceProps) {
  const reduceMotion = useReducedMotion();
  const progress = useSharedValue(reduceMotion ? 1 : 0);

  useEffect(() => {
    if (reduceMotion) return;
    progress.value = withDelay(
      spec.delay,
      withTiming(1, { duration: spec.duration, easing: Easing.out(Easing.cubic) }),
    );
  }, [reduceMotion, spec, progress]);

  const animated = useAnimatedStyle(() => ({
    opacity: (spec.from ?? 0) + (1 - (spec.from ?? 0)) * progress.value,
    transform: [{ translateY: (1 - progress.value) * spec.offset }],
  }));

  // collapsable={false}: Android must not flatten this view away while it animates.
  return (
    <Animated.View collapsable={false} style={[style, animated]}>
      {children}
    </Animated.View>
  );
}

interface PressableScaleProps extends PressableProps {
  /** Layout style for the scaling wrapper (e.g. `{ flex: 1 }` or `{ alignSelf: 'flex-start' }`). */
  containerStyle?: StyleProp<ViewStyle>;
}

/** Pressable that springs to 0.97 while pressed (no scale under reduced motion). */
export function PressableScale({ containerStyle, onPressIn, onPressOut, ...props }: PressableScaleProps) {
  const reduceMotion = useReducedMotion();
  const scale = useSharedValue(1);
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  return (
    <Animated.View style={[containerStyle, animated]}>
      <Pressable
        {...props}
        onPressIn={(event) => {
          if (!reduceMotion) scale.set(withSpring(homeMotion.press.scale, homeMotion.press.in));
          onPressIn?.(event);
        }}
        onPressOut={(event) => {
          if (!reduceMotion) scale.set(withSpring(1, homeMotion.press.out));
          onPressOut?.(event);
        }}
      />
    </Animated.View>
  );
}

interface BreathingDotProps {
  /** Shared 0 ↔ 1 loop from `useLoopingValue`; one value drives every dot. */
  progress: SharedValue<number>;
  /** Size and colour classes for the dot, e.g. `h-1.5 w-1.5 rounded-full bg-brand`. */
  className: string;
}

/** Status dot that gently scales and dims with the shared breathing loop. */
export function BreathingDot({ progress, className }: BreathingDotProps) {
  const animated = useAnimatedStyle(() => ({
    opacity: 1 - (1 - homeMotion.dot.opacityTo) * progress.value,
    transform: [{ scale: 1 + (homeMotion.dot.scaleTo - 1) * progress.value }],
  }));

  return (
    <Animated.View style={animated}>
      <View className={className} />
    </Animated.View>
  );
}
