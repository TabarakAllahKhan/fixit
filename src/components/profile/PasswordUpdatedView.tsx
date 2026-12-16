import { Text, View } from 'react-native';
import Animated, {
  interpolate,
  useAnimatedStyle,
  useDerivedValue,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { AuthBackdrop } from '@/components/auth/AuthBackdrop';
import { useOnce } from '@/components/auth/AuthConfetti';
import { AuthIcon } from '@/components/auth/AuthIcon';
import { FocusedStatusBar } from '@/components/auth/FocusedStatusBar';
import { LottieIcon } from '@/components/profile/LottieIcon';
import { authColors, authShadows, passwordMotion } from '@/constants/theme';

/**
 * "Password updated → signing out" (mockup `password.html`, Concept B, screen 3).
 * Shown for the hand-off in `useChangePasswordForm`; the bar fills with it.
 * Frame numbers are the mockup's `updated` composition.
 */
export function PasswordUpdatedView() {
  const progress = useOnce(passwordMotion.handoff.duration);
  const frame = useDerivedValue(() => progress.value * passwordMotion.handoff.frames);

  return (
    <View className="flex-1 items-center justify-center overflow-hidden bg-auth-brand px-[24px]">
      <FocusedStatusBar />
      <AuthBackdrop />

      <View accessibilityRole="alert" accessibilityLiveRegion="polite" className="items-center">
        <Lock frame={frame} />
        <Message frame={frame} />
      </View>

      <View className="mt-[28px] w-full max-w-[432px] flex-row gap-[10px] rounded-[18px] border border-notify-glass-border bg-notify-glass px-[16px] py-[14px]">
        <View className="h-[40px] w-[40px] items-center justify-center rounded-[12px] bg-auth-surface">
          <LottieIcon name="signOut" size={40} />
        </View>
        <Text className="flex-1 font-manrope-semibold text-[13px] leading-[20px] text-on-brand">
          Next you’ll see the sign-in screen. Use your <Text className="font-manrope-bold">new password</Text>. Other
          devices sign out within 15 minutes.
        </Text>
      </View>
    </View>
  );
}

/** The shackle drops shut, then the check pops on the white disc. */
function Lock({ frame }: { frame: SharedValue<number> }) {
  const glow = useAnimatedStyle(() => {
    const value = interpolate(frame.value, [22, 34, 60], [0, 0.5, 0], 'clamp');
    return { opacity: value, transform: [{ scale: 1 + value }] };
  });
  // The 120 canvas is drawn at 120dp, so the SVG offset is the same in dp.
  const shackle = useAnimatedStyle(() => ({
    transform: [{ translateY: interpolate(frame.value, [14, 22, 28], [-10, 1.5, 0], 'clamp') }],
  }));
  const tick = useAnimatedStyle(() => ({
    transform: [{ scale: interpolate(frame.value, [26, 34, 40], [0, 1.18, 1], 'clamp') }],
  }));

  return (
    <View className="h-[120px] w-[120px]">
      <Animated.View style={[{ position: 'absolute', top: 0, left: 0 }, glow]}>
        <View className="h-[120px] w-[120px] rounded-full bg-auth-online" />
      </Animated.View>
      <View className="absolute inset-[12px] rounded-full bg-auth-surface" style={authShadows.tile} />
      <Animated.View style={[{ position: 'absolute', top: 0, left: 0 }, shackle]}>
        <Svg width={120} height={120} viewBox="0 0 120 120">
          <Path
            d="M46 56V46a14 14 0 0 1 28 0v10"
            fill="none"
            stroke={authColors.brand}
            strokeWidth={7}
            strokeLinecap="round"
          />
        </Svg>
      </Animated.View>
      <Svg width={120} height={120} viewBox="0 0 120 120" style={{ position: 'absolute' }}>
        <Rect x={38} y={54} width={44} height={34} rx={9} fill={authColors.brand} />
        <Circle cx={60} cy={69} r={4.5} fill={authColors.onBrand} />
      </Svg>
      <Animated.View style={[{ position: 'absolute', right: 6, bottom: 8 }, tick]}>
        <View className="h-[36px] w-[36px] items-center justify-center rounded-full border-4 border-auth-surface bg-auth-success">
          <AuthIcon name="check" color={authColors.onBrand} size={18} strokeWidth={3.5} />
        </View>
      </Animated.View>
    </View>
  );
}

function Message({ frame }: { frame: SharedValue<number> }) {
  const rise = useAnimatedStyle(() => {
    const value = interpolate(frame.value, [32, 46], [0, 1], 'clamp');
    return { opacity: value, transform: [{ translateY: (1 - value) * 10 }] };
  });
  const bar = useAnimatedStyle(() => {
    const t = interpolate(frame.value, [46, 104], [0, 1], 'clamp');
    const eased = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    return { width: `${eased * 100}%` };
  });

  return (
    <Animated.View style={rise}>
      <View className="items-center">
        <Text
          accessibilityRole="header"
          className="mt-[14px] text-center font-manrope-bold text-[22px] leading-[30px] tracking-[-0.3px] text-on-brand"
        >
          Password updated
        </Text>
        <Text className="mt-[4px] text-center font-manrope-semibold text-[13px] leading-[18px] text-on-brand">
          Signing you out on this device…
        </Text>
        <View className="mt-[16px] h-[6px] w-[220px] overflow-hidden rounded-[3px] bg-notify-glass">
          <Animated.View style={bar}>
            <View className="h-[6px] rounded-[3px] bg-auth-surface" />
          </Animated.View>
        </View>
      </View>
    </Animated.View>
  );
}
