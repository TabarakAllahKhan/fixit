import { useCallback } from 'react';
import { StyleSheet, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';
import { AppIconImage } from '@/components/auth/AppIconImage';
import { ApplianceArt, type ApplianceArtKind } from '@/components/auth/ApplianceArt';
import { authBlueMotion, authColors, authShadows } from '@/constants/theme';
import { useLoopingValue } from '@/hooks/useLoopingValue';

export const DIAL_SIZE = 280;
const CENTER = DIAL_SIZE / 2;
const OUTER = 116;
const INNER = 92;

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

const SATELLITES: { kind: ApplianceArtKind; left: number; top: number; delay: number }[] = [
  { kind: 'washer', left: 22, top: 22, delay: authBlueMotion.float.delays[0] },
  { kind: 'fridge', left: 230, top: 118, delay: authBlueMotion.float.delays[1] },
  { kind: 'kettle', left: 38, top: 214, delay: authBlueMotion.float.delays[2] },
];

/**
 * Welcome dial (approved mockup `auth-combined.html`): the radar sweep, a dashed
 * ring, the app icon and three floating appliance pictures. `scale` shrinks the
 * whole dial on short screens.
 */
export function WelcomeHero({ scale }: { scale: number }) {
  return (
    <View className="self-center" style={{ width: DIAL_SIZE * scale, height: DIAL_SIZE * scale }}>
      <View
        className="absolute h-[280px] w-[280px]"
        style={{ left: (CENTER * scale) - CENTER, top: (CENTER * scale) - CENTER, transform: [{ scale }] }}
      >
        <Radar />
        <View className="absolute left-[72px] top-[72px] h-[136px] w-[136px] items-center justify-center rounded-full bg-auth-surface" style={authShadows.dialCore}>
          <AppIconImage size={84} radius={18} />
        </View>
        {SATELLITES.map((satellite) => (
          <Satellite key={satellite.kind} {...satellite} />
        ))}
      </View>
    </View>
  );
}

function Satellite({ kind, left, top, delay }: (typeof SATELLITES)[number]) {
  const progress = useLoopingValue({ half: authBlueMotion.float.half, delay, rest: 0 });
  const floatStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: -authBlueMotion.float.distance * progress.value }],
  }));

  return (
    <Animated.View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[{ position: 'absolute', left, top }, floatStyle]}
    >
      <View className="h-[56px] w-[56px] items-center justify-center rounded-[18px] bg-auth-surface/95" style={authShadows.satellite}>
        <ApplianceArt kind={kind} size={44} />
      </View>
    </Animated.View>
  );
}

/** A linear 0 → 1 cycle while the screen is focused; holds 0 under reduced motion. */
function useCycle(duration: number): SharedValue<number> {
  const reduceMotion = useReducedMotion();
  const progress = useSharedValue(0);

  useFocusEffect(
    useCallback(() => {
      progress.set(0);
      if (reduceMotion) return undefined;
      progress.set(withRepeat(withTiming(1, { duration, easing: Easing.linear }), -1, false));
      return () => cancelAnimation(progress);
    }, [reduceMotion, duration, progress]),
  );

  return progress;
}

/** The dial's radar; `dashed` adds Welcome's outer dashed ring (Home has ticks instead). */
export function Radar({ dashed = true }: { dashed?: boolean } = {}) {
  const sweep = useCycle(authBlueMotion.radar.sweep);
  const pulse = useCycle(authBlueMotion.radar.pulse);

  const clockwise = useAnimatedStyle(() => ({ transform: [{ rotate: `${sweep.value * 360}deg` }] }));
  const counter = useAnimatedStyle(() => ({ transform: [{ rotate: `${-sweep.value * 360}deg` }] }));

  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={StyleSheet.absoluteFill}
    >
      <Svg width={DIAL_SIZE} height={DIAL_SIZE} style={StyleSheet.absoluteFill}>
        <Pulse progress={pulse} offset={0} />
        <Pulse progress={pulse} offset={0.5} />
        <Circle cx={CENTER} cy={CENTER} r={OUTER} stroke={authColors.onBrand} strokeWidth={2} strokeOpacity={0.22} fill="none" />
        <Circle cx={CENTER} cy={CENTER} r={INNER} stroke={authColors.onBrand} strokeWidth={1.5} strokeOpacity={0.14} fill="none" />
        {dashed ? (
          <Circle cx={CENTER} cy={CENTER} r={126} stroke={authColors.onBrand} strokeWidth={1} strokeOpacity={0.3} strokeDasharray="3 3" fill="none" />
        ) : null}
      </Svg>

      <Animated.View style={[StyleSheet.absoluteFill, counter]}>
        <Arc radius={INNER} fraction={0.12} width={3} color={authColors.accent} />
      </Animated.View>

      <Animated.View style={[StyleSheet.absoluteFill, clockwise]}>
        <Arc radius={OUTER} fraction={0.22} width={5} color={authColors.onBrand} />
        <Svg width={DIAL_SIZE} height={DIAL_SIZE} style={StyleSheet.absoluteFill}>
          <Circle cx={CENTER} cy={24} r={12} fill={authColors.onBrand} fillOpacity={0.25} />
          <Circle cx={CENTER} cy={24} r={6} fill={authColors.onBrand} />
        </Svg>
      </Animated.View>
    </View>
  );
}

/** Part of a circle, starting at 12 o'clock and running clockwise. */
function Arc({ radius, fraction, width, color }: { radius: number; fraction: number; width: number; color: string }) {
  const length = 2 * Math.PI * radius;
  return (
    <Svg width={DIAL_SIZE} height={DIAL_SIZE} style={StyleSheet.absoluteFill}>
      <Circle
        cx={CENTER}
        cy={CENTER}
        r={radius}
        stroke={color}
        strokeWidth={width}
        strokeLinecap="round"
        strokeDasharray={[length * fraction, length]}
        transform={`rotate(-90 ${CENTER} ${CENTER})`}
        fill="none"
      />
    </Svg>
  );
}

/** Sonar ring: diameter 132 → 276 while it fades out. */
function Pulse({ progress, offset }: { progress: SharedValue<number>; offset: number }) {
  const animatedProps = useAnimatedProps(() => {
    const phase = (progress.value + offset) % 1;
    return { r: 66 + 72 * phase, strokeOpacity: 0.55 * (1 - phase) };
  });

  return (
    <AnimatedCircle
      cx={CENTER}
      cy={CENTER}
      stroke={authColors.onBrand}
      strokeWidth={2}
      fill="none"
      animatedProps={animatedProps}
    />
  );
}
