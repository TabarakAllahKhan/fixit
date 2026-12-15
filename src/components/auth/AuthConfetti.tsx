import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  interpolate,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';
import { authBlueMotion, authColors } from '@/constants/theme';

/** Size of the hero the confetti fills (the mockup's 280 dial). */
export const CONFETTI_HERO = 280;

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/** 0 → 1 once on mount; already 1 under reduced motion. */
export function useOnce(duration: number, easing = Easing.linear): SharedValue<number> {
  const reduceMotion = useReducedMotion();
  const progress = useSharedValue(reduceMotion ? 1 : 0);

  useEffect(() => {
    progress.set(reduceMotion ? 1 : withTiming(1, { duration, easing }));
  }, [reduceMotion, duration, easing, progress]);

  return progress;
}

const CONFETTI_COLORS = [
  authColors.onBrand,
  authColors.accent,
  authColors.onBrand,
  authColors.successBright,
  authColors.onBrand,
  authColors.accent,
  authColors.onBrand,
  authColors.warningBright,
  authColors.accent,
  authColors.onBrand,
];
/** The confetti is authored on a 160 canvas and fills the 280 hero. */
const FIT = CONFETTI_HERO / 160;

/** One burst of ten pieces and an expanding ring (the `confetti` animation). */
export function Confetti() {
  const progress = useOnce(authBlueMotion.confetti.duration);

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Burst progress={progress} />
      {CONFETTI_COLORS.map((color, index) => (
        <Piece key={index} index={index} color={color} progress={progress} />
      ))}
    </View>
  );
}

function Burst({ progress }: { progress: SharedValue<number> }) {
  const animatedProps = useAnimatedProps(() => {
    const frame = progress.value * 150;
    return {
      r: interpolate(frame, [0, 36], [20, 66], 'clamp') * FIT,
      strokeOpacity: interpolate(frame, [0, 40], [0.8, 0], 'clamp'),
    };
  });

  return (
    <Svg width={CONFETTI_HERO} height={CONFETTI_HERO} style={StyleSheet.absoluteFill}>
      <AnimatedCircle cx={140} cy={140} stroke={authColors.onBrand} strokeWidth={3 * FIT} fill="none" animatedProps={animatedProps} />
    </Svg>
  );
}

function Piece({ index, color, progress }: { index: number; color: string; progress: SharedValue<number> }) {
  const angle = (index / CONFETTI_COLORS.length) * Math.PI * 2 - Math.PI / 2;
  const reach = (54 + (index % 3) * 8) * FIT;
  const x = Math.cos(angle) * reach;
  const y = Math.sin(angle) * reach;
  const size = (5 + (index % 3) * 2) * FIT;
  const square = index % 2 === 1;
  const width = size;
  const height = square ? size * 1.6 : size;

  const style = useAnimatedStyle(() => {
    const frame = progress.value * 150;
    const travel = 1 - Math.pow(1 - Math.min(frame / 40, 1), 3);
    return {
      opacity: interpolate(frame, [0, 6, 70, 100], [0, 1, 1, 0], 'clamp'),
      transform: [
        { translateX: x * travel },
        { translateY: y * travel },
        { rotate: `${Math.min(frame / 60, 1) * 160}deg` },
      ],
    };
  });

  return (
    <Animated.View style={[{ position: 'absolute', left: 140 - width / 2, top: 140 - height / 2 }, style]}>
      <View style={{ width, height, backgroundColor: color, borderRadius: square ? 2 * FIT : size / 2 }} />
    </Animated.View>
  );
}
