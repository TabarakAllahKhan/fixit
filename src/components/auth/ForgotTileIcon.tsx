import { StyleSheet, View } from 'react-native';
import { useEffect } from 'react';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { authBlueMotion, authColors } from '@/constants/theme';

export type ForgotTileKind = 'lock' | 'mail' | 'key';

/** The mockup draws these on a 56 canvas and shows them at 48 (`.au-title .tile .lottie`). */
const CANVAS = 56;
const SIZE = 48;
const K = SIZE / CANVAS;

interface LayerProps {
  /** 0 → 1 over the whole animation. */
  progress: SharedValue<number>;
  /** Frames of the source animation (60 fps). */
  frames: number;
}

/**
 * The `lock`, `mail` and `key` animations of the approved forgot-password
 * mockup, rebuilt from their Lottie keyframes. Each one loops while its step
 * is open (as in the mockup) and rests on its first frame under reduced motion.
 */
export function ForgotTileIcon({ kind }: { kind: ForgotTileKind }) {
  const frames = authBlueMotion.tile[kind].frames;
  const reduceMotion = useReducedMotion();
  const progress = useSharedValue(0);

  // The mockup's lottie-web players loop (`loop: !reduce`); under reduced motion the first frame stays.
  useEffect(() => {
    if (reduceMotion) {
      progress.set(0);
      return;
    }
    progress.set(withRepeat(withTiming(1, { duration: (frames / 60) * 1000, easing: Easing.linear }), -1, false));
    return () => cancelAnimation(progress);
  }, [reduceMotion, frames, progress]);

  const layer = { progress, frames };

  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.box}>
      {kind === 'lock' ? <Lock {...layer} /> : null}
      {kind === 'mail' ? <Mail {...layer} /> : null}
      {kind === 'key' ? <Key {...layer} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({ box: { width: SIZE, height: SIZE } });

/** The mockup's keyframe ease (`EASE` in lottie-anims.js: out 0.6,0 / in 0.3,1). */
const KEYFRAME_EASE = Easing.bezier(0.6, 0, 0.3, 1).factory();

/** Value at `frame` between keyframes, eased per segment like Lottie. */
function kf(frame: number, times: number[], values: number[]): number {
  'worklet';
  if (frame <= times[0]) return values[0];
  for (let i = 1; i < times.length; i++) {
    if (frame <= times[i]) {
      const t = (frame - times[i - 1]) / (times[i] - times[i - 1]);
      return values[i - 1] + (values[i] - values[i - 1]) * KEYFRAME_EASE(t);
    }
  }
  return values[values.length - 1];
}

/** Current frame of the source animation. */
function frameOf({ progress, frames }: LayerProps): number {
  'worklet';
  return progress.value * frames;
}

function Lock(props: LayerProps) {
  const shackle = useAnimatedStyle(() => ({
    transform: [
      {
        translateY:
          kf(frameOf(props), [0, 30, 50, 80, 92, 150], [0, 0, -5, -5, 0, 0]) * K,
      },
    ],
  }));
  const glow = useAnimatedStyle(() => ({
    opacity: kf(frameOf(props), [0, 92, 100, 130, 150], [0, 0, 0.18, 0, 0]),
  }));

  return (
    <>
      <Animated.View style={[StyleSheet.absoluteFill, glow]}>
        <Svg width={SIZE} height={SIZE} viewBox="0 0 56 56">
          <Circle cx={28} cy={30} r={22} fill={authColors.brand} />
        </Svg>
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, shackle]}>
        <Svg width={SIZE} height={SIZE} viewBox="0 0 56 56" fill="none">
          <Path
            d="M20 26V19L22 14.5L28 12L34 14.5L36 19V26"
            stroke={authColors.brand}
            strokeWidth={3.5}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
      </Animated.View>
      <View style={StyleSheet.absoluteFill}>
        <Svg width={SIZE} height={SIZE} viewBox="0 0 56 56">
          <Rect x={15} y={25} width={26} height={20} rx={6} fill={authColors.brand} />
          <Circle cx={28} cy={34} r={2.5} fill={authColors.surface} />
          <Rect x={26.75} y={35.5} width={2.5} height={5} rx={1} fill={authColors.surface} />
        </Svg>
      </View>
    </>
  );
}

function Mail(props: LayerProps) {
  const envelope = useAnimatedStyle(() => ({
    transform: [{ translateY: kf(frameOf(props), [0, 20, 40, 120], [0, -3, 0, 0]) * K }],
  }));
  // The new-mail dot pops (0 → 125% → 100%) around its own centre at (43, 18).
  const dot = useAnimatedStyle(() => ({
    transform: [{ scale: kf(frameOf(props), [0, 24, 36, 46, 120], [0, 0, 1.25, 1, 1]) }],
  }));

  return (
    <>
      <Animated.View style={[StyleSheet.absoluteFill, envelope]}>
        <Svg width={SIZE} height={SIZE} viewBox="0 0 56 56" fill="none">
          <Rect
            x={11}
            y={19}
            width={34}
            height={24}
            rx={5}
            stroke={authColors.brand}
            strokeWidth={3.2}
            strokeLinejoin="round"
          />
          <Path
            d="M13 22L28 33L43 22"
            stroke={authColors.brand}
            strokeWidth={3.2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
      </Animated.View>
      <Animated.View
        style={[
          { position: 'absolute', left: (43 - 8) * K, top: (18 - 8) * K, width: 16 * K, height: 16 * K },
          dot,
        ]}
      >
        <Svg width={16 * K} height={16 * K} viewBox="35 10 16 16">
          <Circle cx={43} cy={18} r={6} fill={authColors.accent} stroke={authColors.surface} strokeWidth={2.4} />
        </Svg>
      </Animated.View>
    </>
  );
}

function Key(props: LayerProps) {
  // Turns -32° and back around the canvas centre; the sky glow swells while it is turned.
  const key = useAnimatedStyle(() => ({
    transform: [
      { rotate: `${kf(frameOf(props), [0, 30, 60, 84, 140], [0, -32, -32, 0, 0])}deg` },
    ],
  }));
  const glow = useAnimatedStyle(() => ({
    opacity: kf(frameOf(props), [0, 40, 70, 140], [0, 0.22, 0, 0]),
  }));

  return (
    <>
      <Animated.View style={[StyleSheet.absoluteFill, glow]}>
        <Svg width={SIZE} height={SIZE} viewBox="0 0 56 56">
          <Circle cx={28} cy={28} r={23} fill={authColors.accent} />
        </Svg>
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, key]}>
        <Svg width={SIZE} height={SIZE} viewBox="0 0 56 56" fill="none">
          <Circle cx={19} cy={28} r={7} stroke={authColors.brand} strokeWidth={3.2} />
          <Path
            d="M26 28H45M38 28V34M43 28V33"
            stroke={authColors.brand}
            strokeWidth={3.2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
      </Animated.View>
    </>
  );
}
