import { useEffect } from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, {
  Easing,
  interpolate,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSpring,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';
import { AuthBackdrop } from '@/components/auth/AuthBackdrop';
import { CONFETTI_HERO, Confetti, useOnce } from '@/components/auth/AuthConfetti';
import { BlueSubmitButton } from '@/components/auth/BlueSubmitButton';
import { FocusedStatusBar } from '@/components/auth/FocusedStatusBar';
import { authBlueMotion, authColors, authShadows } from '@/constants/theme';

const CORE = 136;
/** Approximate height of the white card, used to shrink the hero on short screens. */
const CARD_HEIGHT = 250;
const DOTS = Array.from({ length: 8 }, (_, index) => index);
const AnimatedPath = Animated.createAnimatedComponent(Path);

/**
 * Forgot password, step "Done" (approved mockup `forgot.html`, screen 5). Nothing
 * here signs the user in; the only action goes back to Log in.
 */
export function ResetDoneView({ onLeave }: { onLeave: () => void }) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const heroTop = insets.top + 96;
  const cardBottom = Math.max(36, insets.bottom + 2);
  const scale = Math.min(1, Math.max(0.55, (height - heroTop - CARD_HEIGHT - cardBottom) / CONFETTI_HERO));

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
          <Svg width={CONFETTI_HERO} height={CONFETTI_HERO} style={StyleSheet.absoluteFill}>
            <Circle cx={140} cy={140} r={126} stroke={authColors.onBrand} strokeOpacity={0.3} strokeDasharray="3 3" fill="none" />
          </Svg>
          <Confetti />
          <View
            className="absolute left-[72px] top-[72px] h-[136px] w-[136px] overflow-hidden rounded-full bg-auth-surface"
            style={authShadows.createdCore}
          >
            <ResetDoneArt />
          </View>
        </View>
      </View>

      <View
        accessibilityRole="alert"
        accessibilityLiveRegion="polite"
        className="absolute left-[16px] right-[16px] rounded-[30px] bg-auth-surface px-[22px] pb-[22px] pt-[26px]"
        style={[{ bottom: cardBottom }, authShadows.card]}
      >
        <Text
          accessibilityRole="header"
          className="text-center font-manrope-bold text-[26px] leading-[34px] tracking-[-0.52px] text-auth-text"
        >
          Password reset
        </Text>
        <Text className="mt-[6px] text-center font-manrope-medium text-[14px] leading-[19px] text-auth-text-secondary">
          Your password has been changed.
        </Text>
        <View className="mt-[16px] rounded-[14px] bg-auth-background px-[14px] py-[12px]">
          <Text className="text-center font-manrope-semibold text-[15px] leading-[20px] text-auth-text">
            Log in with your new password to continue.
          </Text>
        </View>
        <View className="mt-[18px]">
          <BlueSubmitButton label="Back to log in" loadingLabel="Back to log in" onPress={onLeave} />
        </View>
      </View>
    </View>
  );
}

/** Manual easings, so they can run inside worklets. */
function easeInOutCubic(t: number): number {
  'worklet';
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}
function easeOutCubic(t: number): number {
  'worklet';
  return 1 - Math.pow(1 - t, 3);
}

/**
 * The `resetDone` composition (30 fps, 70 frames): eight password dots slide
 * into the centre (f6–30), a badge springs in (f28) and a check draws (f36–56).
 * Plays once; shows the last frame under reduced motion.
 */
function ResetDoneArt() {
  const reduceMotion = useReducedMotion();
  const progress = useOnce(authBlueMotion.resetDone.duration, Easing.linear);
  const badge = useSharedValue(reduceMotion ? 1 : 0);

  useEffect(() => {
    if (reduceMotion) {
      badge.set(1);
      return;
    }
    badge.set(
      withDelay(
        (authBlueMotion.resetDone.badgeAt / 30) * 1000,
        withSpring(1, { damping: 10, stiffness: 170, mass: 1 }),
      ),
    );
  }, [reduceMotion, badge]);

  const badgeStyle = useAnimatedStyle(() => ({ transform: [{ scale: badge.value }] }));
  const draw = useAnimatedProps(() => {
    const { drawStart, drawEnd, frames } = authBlueMotion.resetDone;
    const t = interpolate(progress.value * frames, [drawStart, drawEnd], [0, 1], 'clamp');
    return { strokeDashoffset: 50 * (1 - easeOutCubic(t)) };
  });

  return (
    <View style={{ width: CORE, height: CORE }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {DOTS.map((index) => (
        <Dot key={index} index={index} progress={progress} />
      ))}
      <Animated.View
        style={[
          {
            position: 'absolute',
            left: CORE / 2 - 40,
            top: CORE / 2 - 40,
            width: 80,
            height: 80,
            borderRadius: 40,
            backgroundColor: authColors.brandTint,
            alignItems: 'center',
            justifyContent: 'center',
          },
          badgeStyle,
        ]}
      >
        <Svg width={40} height={30} viewBox="-2 -2 36 26">
          <AnimatedPath
            d="M0 12L10 22L32 0"
            fill="none"
            stroke={authColors.brandDeep}
            strokeWidth={4}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray={[50, 50]}
            animatedProps={draw}
          />
        </Svg>
      </Animated.View>
    </View>
  );
}

function Dot({ index, progress }: { index: number; progress: SharedValue<number> }) {
  const centre = CORE / 2;
  const start = centre + (index - 3.5) * 13;

  const style = useAnimatedStyle(() => {
    const { gatherStart, gatherEnd, frames } = authBlueMotion.resetDone;
    const gather = easeInOutCubic(interpolate(progress.value * frames, [gatherStart, gatherEnd], [0, 1], 'clamp'));
    return {
      opacity: 1 - interpolate(gather, [0.75, 1], [0, 1], 'clamp'),
      transform: [{ translateX: (centre - start) * gather }],
    };
  });

  return (
    <Animated.View style={[{ position: 'absolute', left: start - 4, top: centre - 4, width: 8, height: 8 }, style]}>
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: authColors.textPrimary }} />
    </Animated.View>
  );
}
