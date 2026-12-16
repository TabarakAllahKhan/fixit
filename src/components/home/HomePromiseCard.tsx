import { useCallback } from 'react';
import { Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import Animated, {
  Easing,
  cancelAnimation,
  interpolate,
  useAnimatedProps,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';
import { authColors, homeBlueMotion, homeBlueShadows } from '@/constants/theme';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const AnimatedPath = Animated.createAnimatedComponent(Path);
const RING_LENGTH = 2 * Math.PI * 20;
const TICK_LENGTH = 27;
const { duration, ringEnd, tickStart, tickEnd, fadeStart } = homeBlueMotion.promiseCheckLoop;

/** Ring + tick draw-on from the mockup's `check` Lottie, looping while Home is focused. */
function HomeCheckDraw() {
  const reduceMotion = useReducedMotion();
  // `fadeStart` is the fully drawn, fully opaque frame: the static one under reduced motion.
  const progress = useSharedValue(reduceMotion ? fadeStart : 0);

  useFocusEffect(
    useCallback(() => {
      if (reduceMotion) {
        progress.set(fadeStart);
        return undefined;
      }

      progress.set(0);
      progress.set(
        withRepeat(withTiming(1, { duration, easing: Easing.linear }), -1, false),
      );
      return () => cancelAnimation(progress);
    }, [progress, reduceMotion]),
  );

  const ringProps = useAnimatedProps(() => ({
    strokeDashoffset: RING_LENGTH * (1 - interpolate(progress.value, [0, ringEnd], [0, 1], 'clamp')),
    opacity: interpolate(progress.value, [0, fadeStart, 1], [1, 1, 0], 'clamp'),
  }));
  const tickProps = useAnimatedProps(() => ({
    strokeDashoffset: TICK_LENGTH * (1 - interpolate(progress.value, [tickStart, tickEnd], [0, 1], 'clamp')),
    opacity:
      progress.value > tickStart ? interpolate(progress.value, [0, fadeStart, 1], [1, 1, 0], 'clamp') : 0,
  }));

  return (
    <Svg width={48} height={48} viewBox="0 0 56 56" fill="none">
      <AnimatedCircle
        cx={28}
        cy={28}
        r={20}
        stroke={authColors.successBright}
        strokeWidth={3.5}
        strokeLinecap="round"
        strokeDasharray={[RING_LENGTH, RING_LENGTH]}
        transform="rotate(-90 28 28)"
        animatedProps={ringProps}
      />
      <AnimatedPath
        d="M19 29 25 35 37 22"
        stroke={authColors.successBright}
        strokeWidth={3.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray={[TICK_LENGTH, TICK_LENGTH]}
        animatedProps={tickProps}
      />
    </Svg>
  );
}

/** "Marked fixed only when you confirm": the backend alone decides FIXED. */
export function HomePromiseCard() {
  return (
    <View
      className="mt-[32px] flex-row items-center gap-[12px] rounded-[24px] bg-auth-surface p-[16px]"
      style={homeBlueShadows.card}
    >
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        className="h-[48px] w-[48px] items-center justify-center rounded-[16px] bg-auth-success-soft"
      >
        <HomeCheckDraw />
      </View>
      <View className="min-w-0 flex-1">
        <Text className="font-manrope-bold text-[14px] leading-[19px] text-auth-text">Marked fixed only when you confirm</Text>
        <Text className="font-manrope-medium text-[12px] leading-[17px] text-auth-text-muted">
          A repair counts as done only after you answer a short check.
        </Text>
      </View>
    </View>
  );
}
