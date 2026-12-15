import { useEffect } from 'react';
import { Text, View } from 'react-native';
import Animated, {
  Easing,
  interpolate,
  useAnimatedProps,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';
import { authColors, homeBlueMotion } from '@/constants/theme';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const AnimatedPath = Animated.createAnimatedComponent(Path);
const RING_LENGTH = 2 * Math.PI * 20;
const TICK_LENGTH = 27;

/** The mockup's `check` draw-on at 72dp; it draws once and stays (static under reduced motion). */
function CheckDrawOnce() {
  const reduceMotion = useReducedMotion();
  const progress = useSharedValue(reduceMotion ? 1 : 0);

  useEffect(() => {
    if (reduceMotion) return;
    progress.set(withTiming(1, { duration: homeBlueMotion.promiseCheck.duration, easing: Easing.out(Easing.cubic) }));
  }, [reduceMotion, progress]);

  const ringProps = useAnimatedProps(() => ({
    strokeDashoffset: RING_LENGTH * (1 - interpolate(progress.value, [0, 36 / 52], [0, 1], 'clamp')),
  }));
  const tickProps = useAnimatedProps(() => ({
    strokeDashoffset: TICK_LENGTH * (1 - interpolate(progress.value, [24 / 52, 1], [0, 1], 'clamp')),
  }));

  return (
    <Svg width={72} height={72} viewBox="0 0 56 56" fill="none">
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

/** "All caught up" state (mockup `.caught`): nothing is waiting on the user. */
export function CaughtUp() {
  return (
    <View className="items-center px-[8px] pt-[32px]">
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        className="h-[96px] w-[96px] items-center justify-center rounded-full bg-auth-success-soft"
      >
        <CheckDrawOnce />
      </View>
      <Text accessibilityRole="header" className="mt-[14px] font-manrope-bold text-[19px] leading-[26px] tracking-[-0.19px] text-auth-text">
        You’re all caught up
      </Text>
      <Text className="mt-[6px] text-center font-manrope-medium text-[13.5px] leading-[20px] text-auth-text-secondary">
        No unfinished chats and no appliance that needs a technician.
      </Text>

      <View className="mt-[18px] w-full gap-[8px]">
        <WatchRow tone="live" mark="…" text="We remind you when you leave a diagnosis unfinished." />
        <WatchRow tone="tech" mark="!" text="We tell you right away if an appliance needs a technician." />
      </View>
    </View>
  );
}

function WatchRow({ tone, mark, text }: { tone: 'live' | 'tech'; mark: string; text: string }) {
  return (
    <View className="flex-row items-center gap-[10px] rounded-[16px] border border-auth-border bg-auth-surface px-[14px] py-[12px]">
      <View
        className={`h-[30px] w-[30px] items-center justify-center rounded-[10px] ${
          tone === 'live' ? 'bg-auth-brand-soft' : 'bg-auth-error-soft'
        }`}
      >
        <Text
          className={`font-manrope-bold text-[13px] leading-[17px] ${tone === 'live' ? 'text-auth-brand' : 'text-auth-error'}`}
        >
          {mark}
        </Text>
      </View>
      <Text className="min-w-0 flex-1 font-manrope-semibold text-[13px] leading-[18px] text-auth-text">{text}</Text>
    </View>
  );
}
