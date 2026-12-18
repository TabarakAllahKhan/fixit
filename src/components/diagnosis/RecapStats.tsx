import { useEffect } from 'react';
import { Text, TextInput, View } from 'react-native';
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';
import { authColors, chatMotion } from '@/constants/theme';
import type { RecapCounts } from '@/lib/diagnosis-chat-actions';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const AnimatedTextInput = Animated.createAnimatedComponent(TextInput);
const clamp = Extrapolation.CLAMP;
const easeOut = Easing.out(Easing.cubic);
const SIZE = 88;
const STROKE = 7;
const R = (SIZE - STROKE) / 2;
const CIRCUMFERENCE = 2 * Math.PI * R;
const m = chatMotion.recap;

interface Props {
  fixed: boolean;
  counts: RecapCounts;
  /** Changing this replays the animation. */
  runKey?: number;
}

/**
 * The finished-chat summary (mockup `recap` Remotion composition, 30 fps
 * frames): the outcome ring fills, then messages, safe checks and photos count
 * up. Plays once; reduced motion shows the last frame.
 */
export function RecapStats({ fixed, counts, runKey = 0 }: Props) {
  const reduceMotion = useReducedMotion();
  const frame = useSharedValue(reduceMotion ? m.frames : 0);

  useEffect(() => {
    if (reduceMotion) {
      frame.set(m.frames);
      return;
    }
    frame.set(0);
    frame.set(withTiming(m.frames, { duration: (m.frames / chatMotion.fps) * 1000, easing: Easing.linear }));
  }, [frame, reduceMotion, runKey]);

  const color = fixed ? authColors.success : authColors.warning;
  const ringProps = useAnimatedProps(() => ({
    strokeDashoffset:
      CIRCUMFERENCE * (1 - easeOut(interpolate(frame.get(), [m.ring.from, m.ring.to], [0, 1], clamp))),
  }));
  const core = useAnimatedStyle(() => ({
    transform: [{ scale: 0.6 + 0.4 * interpolate(frame.get(), [m.pop, m.pop + 10], [0, 1], clamp) }],
  }));

  return (
    <View
      accessible
      accessibilityLabel={`${fixed ? 'Fixed' : 'Not fixed'}. ${counts.messages} messages, ${counts.checks} safe checks tried, ${counts.photos} ${counts.photos === 1 ? 'photo' : 'photos'} shared.`}
      className="h-[112px] flex-row items-center gap-[18px]"
    >
      <View style={{ width: SIZE, height: SIZE }}>
        <Svg width={SIZE} height={SIZE} style={{ position: 'absolute' }}>
          <Circle cx={SIZE / 2} cy={SIZE / 2} r={R} fill="none" stroke={authColors.border} strokeWidth={STROKE} />
          <AnimatedCircle
            cx={SIZE / 2}
            cy={SIZE / 2}
            r={R}
            fill="none"
            stroke={color}
            strokeWidth={STROKE}
            strokeLinecap="round"
            strokeDasharray={CIRCUMFERENCE}
            animatedProps={ringProps}
            transform={`rotate(-90 ${SIZE / 2} ${SIZE / 2})`}
          />
        </Svg>
        <Animated.View collapsable={false} style={[{ position: 'absolute', top: 10, right: 10, bottom: 10, left: 10 }, core]}>
          <View
            className={`flex-1 items-center justify-center rounded-full ${fixed ? 'bg-auth-success-soft' : 'bg-auth-warning-soft'}`}
          >
            <Text
              className={`font-manrope-bold text-[22px] leading-[22px] ${fixed ? 'text-auth-success' : 'text-auth-warning'}`}
            >
              {fixed ? '✓' : '!'}
            </Text>
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.8}
              className={`mt-[2px] px-[4px] font-manrope-bold text-[9px] leading-[12px] ${
                fixed ? 'text-auth-success' : 'text-auth-warning'
              }`}
            >
              {fixed ? 'FIXED' : 'NOT FIXED'}
            </Text>
          </View>
        </Animated.View>
      </View>

      <View className="min-w-0 flex-1 gap-[2px]">
        <Count frame={frame} at={m.counts[0]} value={counts.messages} label="messages" />
        <Count frame={frame} at={m.counts[1]} value={counts.checks} label="safe checks tried" />
        <Count frame={frame} at={m.counts[2]} value={counts.photos} label={counts.photos === 1 ? 'photo shared' : 'photos shared'} />
      </View>
    </View>
  );
}

function Count({ frame, at, value, label }: { frame: SharedValue<number>; at: number; value: number; label: string }) {
  const row = useAnimatedStyle(() => {
    const t = interpolate(frame.get(), [at, at + 10], [0, 1], clamp);
    return { opacity: t, transform: [{ translateX: (1 - t) * 12 }] };
  });
  const number = useAnimatedProps(() => {
    const t = easeOut(interpolate(frame.get(), [at, at + m.countFrames], [0, 1], clamp));
    return { text: String(Math.round(t * value)) } as never;
  });

  return (
    <Animated.View collapsable={false} style={row}>
      <View className="h-[30px] flex-row items-baseline gap-[8px] border-b border-dashed border-auth-border">
        <AnimatedTextInput
          editable={false}
          pointerEvents="none"
          defaultValue={String(value)}
          animatedProps={number}
          accessibilityElementsHidden
          importantForAccessibility="no"
          className="w-[28px] p-0 font-manrope-bold text-[20px] leading-[26px] text-auth-text"
          style={{ fontVariant: ['tabular-nums'] }}
        />
        <Text className="font-manrope-semibold text-[12px] leading-[16px] text-auth-text-muted">{label}</Text>
      </View>
    </Animated.View>
  );
}
