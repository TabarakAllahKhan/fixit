import { useEffect } from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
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
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { AppIconImage } from '@/components/auth/AppIconImage';
import { AuthBackdrop } from '@/components/auth/AuthBackdrop';
import { FocusedStatusBar } from '@/components/auth/FocusedStatusBar';
import { authBlueMotion, authColors, authShadows } from '@/constants/theme';

const HERO = 280;
/** Height of the white card, used to shrink the hero on short screens. */
const CARD_HEIGHT = 345;

const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const AnimatedPath = Animated.createAnimatedComponent(Path);

/**
 * "Account created" (approved mockup `auth-combined.html`, screen 4). Shown for
 * the 900ms hand-off in `useSignupForm`; the progress bar matches it.
 */
export function AccountCreatedView({ username }: { username: string }) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const heroTop = insets.top + 66;
  const cardBottom = Math.max(36, insets.bottom + 2);
  const scale = Math.min(1, Math.max(0.55, (height - heroTop - CARD_HEIGHT - cardBottom) / HERO));

  return (
    <View className="flex-1 overflow-hidden bg-auth-brand">
      <FocusedStatusBar />
      <AuthBackdrop />

      <Text
        className="text-center font-manrope-bold text-[18px] leading-[24px] tracking-[-0.18px] text-on-brand"
        style={{ marginTop: insets.top + 10 }}
      >
        Fix-It
      </Text>

      <View className="absolute left-[0px] right-[0px] items-center" style={{ top: heroTop }}>
        <View className="h-[280px] w-[280px]" style={{ transform: [{ scale }], transformOrigin: 'top' }}>
          <Svg width={HERO} height={HERO} style={StyleSheet.absoluteFill}>
            <Circle cx={140} cy={140} r={126} stroke={authColors.onBrand} strokeOpacity={0.3} strokeDasharray="3 3" fill="none" />
          </Svg>
          <Confetti />
          <View
            className="absolute left-[72px] top-[72px] h-[136px] w-[136px] items-center justify-center rounded-full bg-auth-surface"
            style={authShadows.createdCore}
          >
            <AppIconImage size={84} radius={18} />
          </View>
        </View>
      </View>

      <View
        accessibilityRole="alert"
        accessibilityLiveRegion="polite"
        className="absolute left-[16px] right-[16px] items-center rounded-[30px] bg-auth-surface px-[22px] pb-[26px] pt-[28px]"
        style={[{ bottom: cardBottom }, authShadows.card]}
      >
        <View className="h-[120px] w-[120px] items-center justify-center">
          <View className="h-[80px] w-[80px] items-center justify-center rounded-full bg-auth-success-soft">
            <CheckDraw />
          </View>
        </View>
        <Text
          accessibilityRole="header"
          className="mt-[10px] text-center font-manrope-bold text-[24px] leading-[33px] tracking-[-0.48px] text-auth-text"
        >
          Account created
        </Text>
        <Text className="mt-[6px] text-center font-manrope-medium text-[14px] leading-[19px] text-auth-text-secondary">
          Your Fix-It account is ready.
        </Text>
        <View className="mt-[14px] h-[40px] flex-row items-center gap-[8px] rounded-[14px] bg-auth-background pl-[6px] pr-[14px]">
          <View className="h-[28px] w-[28px] items-center justify-center">
            <Svg width={28} height={28} style={StyleSheet.absoluteFill}>
              <Defs>
                <LinearGradient id="avatar" x1="0" y1="0" x2="1" y2="1">
                  <Stop offset="0" stopColor={authColors.accent} />
                  <Stop offset="0.48" stopColor={authColors.brand} />
                  <Stop offset="1" stopColor={authColors.brandDeep} />
                </LinearGradient>
              </Defs>
              <Rect width={28} height={28} rx={9} fill="url(#avatar)" />
            </Svg>
            <Text className="font-manrope-bold text-[11px] text-on-brand">{username.slice(0, 2).toUpperCase()}</Text>
          </View>
          <Text className="font-manrope-bold text-[14px] text-auth-text">{username}</Text>
        </View>
        <ProgressBar />
        <Text className="mt-[8px] font-manrope-semibold text-[12px] leading-[16px] text-auth-text-muted">
          Taking you in…
        </Text>
      </View>
    </View>
  );
}

/** 0 → 1 once on mount; already 1 under reduced motion. */
function useOnce(duration: number, easing = Easing.linear): SharedValue<number> {
  const reduceMotion = useReducedMotion();
  const progress = useSharedValue(reduceMotion ? 1 : 0);

  useEffect(() => {
    progress.set(reduceMotion ? 1 : withTiming(1, { duration, easing }));
  }, [reduceMotion, duration, easing, progress]);

  return progress;
}

const EASE_OUT = Easing.out(Easing.cubic);

function ProgressBar() {
  const progress = useOnce(authBlueMotion.progress.duration, EASE_OUT);
  const widthStyle = useAnimatedStyle(() => ({ width: `${progress.value * 100}%` }));

  return (
    <View className="mt-[18px] h-[6px] w-full overflow-hidden rounded-[3px] bg-auth-border">
      <Animated.View style={widthStyle}>
        <View className="h-[6px] rounded-[3px] bg-auth-brand" />
      </Animated.View>
    </View>
  );
}

/** Ring draws (frames 0–36), then the tick (24–52), like the `check` animation. */
function CheckDraw() {
  const progress = useOnce(authBlueMotion.check.duration);
  const ring = 2 * Math.PI * 20;
  const tick = 27;

  const ringProps = useAnimatedProps(() => ({
    strokeDashoffset: ring * (1 - interpolate(progress.value, [0, 36 / 52], [0, 1], 'clamp')),
  }));
  const tickProps = useAnimatedProps(() => ({
    strokeDashoffset: tick * (1 - interpolate(progress.value, [24 / 52, 1], [0, 1], 'clamp')),
    opacity: progress.value > 24 / 52 ? 1 : 0,
  }));

  return (
    <Svg width={64} height={64} viewBox="0 0 56 56" fill="none">
      <AnimatedCircle
        cx={28}
        cy={28}
        r={20}
        stroke={authColors.successBright}
        strokeWidth={3.5}
        strokeLinecap="round"
        strokeDasharray={[ring, ring]}
        transform="rotate(-90 28 28)"
        animatedProps={ringProps}
      />
      <AnimatedPath
        d="M19 29 25 35 37 22"
        stroke={authColors.successBright}
        strokeWidth={3.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray={[tick, tick]}
        animatedProps={tickProps}
      />
    </Svg>
  );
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
const FIT = HERO / 160;

/** One burst of ten pieces and an expanding ring (the `confetti` animation). */
function Confetti() {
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
    <Svg width={HERO} height={HERO} style={StyleSheet.absoluteFill}>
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
