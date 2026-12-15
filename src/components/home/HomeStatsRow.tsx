import { useCallback, useEffect } from 'react';
import { TextInput, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import Animated, {
  Easing,
  useAnimatedProps,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { Entrance } from '@/components/home/motion';
import { homeBlueMotion, homeBlueShadows } from '@/constants/theme';
import type { HomeStats } from '@/lib/home-stats';

const AnimatedTextInput = Animated.createAnimatedComponent(TextInput);

interface AnimatedCountProps {
  /** Undefined while loading or when the list failed: shown as "—", never as 0. */
  value: number | undefined;
  className: string;
}

/** Counts to the real value on Home focus/reload; static under reduced motion. */
function AnimatedCount({ value, className }: AnimatedCountProps) {
  const reduceMotion = useReducedMotion();
  const count = useSharedValue(reduceMotion ? (value ?? 0) : 0);

  const replay = useCallback(() => {
    if (reduceMotion || value === undefined) {
      count.set(value ?? 0);
      return;
    }

    count.set(0);
    count.set(withDelay(
      homeBlueMotion.entrance.stats.delay,
      withTiming(value, {
        duration: homeBlueMotion.entrance.stats.duration,
        easing: Easing.out(Easing.cubic),
      }),
    ));
  }, [count, reduceMotion, value]);

  useEffect(() => {
    replay();
  }, [replay]);

  useFocusEffect(
    useCallback(() => {
      replay();
    }, [replay]),
  );

  const animatedProps = useAnimatedProps<{ text: string; defaultValue: string }>(
    () => {
      const text = value === undefined ? '—' : String(Math.round(count.value));
      return { text, defaultValue: text };
    },
    [value],
  );

  return (
    <AnimatedTextInput
      animatedProps={animatedProps}
      className={`w-full min-w-0 p-0 text-center ${className}`}
      style={{ fontVariant: ['tabular-nums'], textAlignVertical: 'center' }}
      editable={false}
      pointerEvents="none"
      underlineColorAndroid="transparent"
    />
  );
}

interface Props {
  /** Null while loading or when the list failed: shown as "—", never as 0. */
  stats: HomeStats | null;
}

/** Diagnoses / Fixed / Sent to a technician (approved mockup `home-combined.html`). */
export function HomeStatsRow({ stats }: Props) {
  return (
    <Entrance spec={homeBlueMotion.entrance.stats}>
      <View accessibilityRole="summary" className="mt-[16px] flex-row gap-[8px]">
        <View
          className="flex-1 items-center justify-center rounded-[24px] bg-auth-surface px-[12px] py-[16px]"
          style={homeBlueShadows.card}
        >
          <AnimatedCount
            value={stats?.total}
            className="font-manrope-bold text-[22px] leading-[30px] tracking-[-0.44px] text-auth-text"
          />
          <Text className="text-center font-manrope-semibold text-[11px] leading-[16px] text-auth-text-muted">
            Diagnoses
          </Text>
        </View>

        <View
          className="flex-1 items-center justify-center rounded-[24px] bg-auth-surface px-[12px] py-[16px]"
          style={homeBlueShadows.card}
        >
          <AnimatedCount
            value={stats?.fixed}
            className="font-manrope-bold text-[22px] leading-[30px] tracking-[-0.44px] text-auth-text"
          />
          <Text
            numberOfLines={1}
            className="w-full text-center font-manrope-semibold text-[11px] leading-[16px] text-auth-text-muted"
          >
            Fixed
          </Text>
        </View>

        <View
          className="flex-1 items-center justify-center rounded-[24px] bg-auth-surface px-[12px] py-[16px]"
          style={homeBlueShadows.card}
        >
          <AnimatedCount
            value={stats?.technician}
            className="font-manrope-bold text-[22px] leading-[30px] tracking-[-0.44px] text-auth-text"
          />
          <Text className="text-center font-manrope-semibold text-[11px] leading-[16px] text-auth-text-muted">
            Sent to a technician
          </Text>
        </View>
      </View>
    </Entrance>
  );
}
