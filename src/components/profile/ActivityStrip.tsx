import { useCallback, useEffect } from 'react';
import { Text, TextInput, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import Animated, {
  Easing,
  useAnimatedProps,
  useAnimatedStyle,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { scheduleOnUI } from 'react-native-worklets';
import { PressableScale } from '@/components/home/motion';
import { authColors, profileBlueMotion } from '@/constants/theme';
import type { ProfileStats } from '@/hooks/useProfileStats';
import {
  ACTIVITY_FRAMES,
  countStart,
  shimmerX,
  spinnerDegrees,
  tileAt,
} from '@/lib/profile-activity-motion';

/*
 * The mockup's Remotion composition (`remotion-activity.js`) on the UI thread.
 * One shared value is the frame clock of a tile; every visual is a function of
 * it (`lib/profile-activity-motion.ts`). Animated views carry only animated
 * styles; colours and spacing sit on plain views.
 */

const M = profileBlueMotion.activity;
const FRAME_MS = 1000 / M.fps;
const RING = 40;
const STROKE = 4;
const RADIUS = (RING - STROKE) / 2;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
const AnimatedTextInput = Animated.createAnimatedComponent(TextInput);
const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const linear = Easing.linear;

type Kind = 'appliances' | 'diagnoses';

function Glyph({ kind, color }: { kind: Kind; color: string }) {
  const stroke = { fill: 'none', stroke: color, strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24">
      {kind === 'appliances' ? (
        <>
          <Rect {...stroke} x={5} y={3.5} width={14} height={17} rx={2.5} />
          <Path {...stroke} d="M5 8.5h14" />
          <Circle {...stroke} cx={12} cy={14.2} r={3.2} />
        </>
      ) : (
        <Path {...stroke} d="M4.5 6.5h15v9h-8l-4 3.5v-3.5h-3z" />
      )}
    </Svg>
  );
}

interface TileProps {
  kind: Kind;
  label: string;
  /** Null means "not known" (loading or failed): never shown as 0. */
  count: number | null;
  /** Start offset in frames (mockup: 0 and 6). */
  delay: number;
  color: string;
  onPress: () => void;
}

function StatTile({ kind, label, count, delay, color, onPress }: TileProps) {
  const reduceMotion = useReducedMotion();
  const frame = useSharedValue(reduceMotion ? ACTIVITY_FRAMES : 0);
  /** Position inside the shimmer cycle while loading, in frames. */
  const cycle = useSharedValue(0);
  /** 0 to 1 over the loading window; at 1 an unknown number shows "—". */
  const loadClock = useSharedValue(0);
  /** The number to count to, or -1 while unknown. */
  const target = useSharedValue(count ?? -1);

  // Runs on the UI thread. On the JS thread a `get()` right after a `set()`
  // still returns the old value, which left the count frozen at 0.
  const run = useCallback(
    (reset: boolean) => {
      scheduleOnUI(() => {
        'worklet';
        const known = target.get() >= 0;
        if (reduceMotion) {
          // The final frame: no shimmer, an unknown number shows "—".
          frame.set(ACTIVITY_FRAMES);
          loadClock.set(1);
          return;
        }
        if (reset) {
          frame.set(0);
          cycle.set(0);
          loadClock.set(0);
        }
        const end = known ? ACTIVITY_FRAMES : countStart(delay);
        frame.set(withTiming(end, { duration: Math.max(0, end - frame.get()) * FRAME_MS, easing: linear }));
        if (!known) {
          cycle.set(withRepeat(withTiming(M.shimmerFrames, { duration: M.shimmerFrames * FRAME_MS, easing: linear }), M.loadingCycles));
          loadClock.set(withTiming(1, { duration: M.loadingCycles * M.shimmerFrames * FRAME_MS, easing: linear }));
        }
      });
    },
    [cycle, delay, frame, loadClock, reduceMotion, target],
  );

  // Opening Profile plays the card again, as the mockup does when it opens.
  useFocusEffect(
    useCallback(() => {
      run(true);
    }, [run]),
  );

  // Numbers that arrive later continue from the current frame, without a restart.
  useEffect(() => {
    target.set(count ?? -1);
    run(false);
  }, [count, run, target]);

  const enterStyle = useAnimatedStyle(() => {
    const { enter } = tileAt(frame.get(), 0, delay);
    return { opacity: Math.min(1, enter), transform: [{ translateY: (1 - enter) * 16 }] };
  });

  /** False while the shimmer shows: before the count starts, or while the number is still unknown. */
  // A shared value, not a helper function: Reanimated does not track the shared
  // values read inside a function that a style calls, so the style never updates.
  const showsNumber = useDerivedValue(() => {
    const known = target.get() >= 0;
    if (known) return !tileAt(frame.get(), 0, delay).loading;
    return loadClock.get() >= 1;
  });

  const spinnerStyle = useAnimatedStyle(() => ({
    opacity: showsNumber.get() ? 0 : 1,
    transform: [{ rotate: `${spinnerDegrees(cycle.get())}deg` }],
  }));
  const ringStyle = useAnimatedStyle(() => ({ opacity: showsNumber.get() ? 1 : 0 }));
  const ringProps = useAnimatedProps(() => {
    const known = target.get() >= 0;
    const progress = known ? tileAt(frame.get(), target.get(), delay).progress : 0;
    return { strokeDashoffset: CIRCUMFERENCE * (1 - progress) };
  });

  const skeletonStyle = useAnimatedStyle(() => ({ opacity: showsNumber.get() ? 0 : 1 }));
  const shimmerStyle = useAnimatedStyle(() => ({ transform: [{ translateX: shimmerX(cycle.get()) }] }));
  const numberStyle = useAnimatedStyle(() => {
    const known = target.get() >= 0;
    const { scale } = tileAt(frame.get(), 0, delay);
    return { opacity: showsNumber.get() ? 1 : 0, transform: [{ scale: known ? scale : 1 }] };
  });
  const numberProps = useAnimatedProps<{ text: string; defaultValue: string }>(() => {
    const known = target.get() >= 0;
    const text = known ? String(tileAt(frame.get(), target.get(), delay).value) : '—';
    return { text, defaultValue: text };
  });

  return (
    <Animated.View collapsable={false} style={[{ flex: 1, minWidth: 0 }, enterStyle]}>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${count ?? 'not available'}`}
        onPress={onPress}
        containerStyle={{ flex: 1 }}
        className="h-[80px] flex-row items-center gap-[10px] rounded-[18px] border border-auth-border bg-auth-surface px-[10px]"
      >
        <View className="h-[40px] w-[40px]">
          <Animated.View style={[{ position: 'absolute', width: RING, height: RING }, spinnerStyle]}>
            <View
              className="h-[40px] w-[40px] rounded-full border-[4px] border-auth-border"
              style={{ borderTopColor: color }}
            />
          </Animated.View>
          <Animated.View style={[{ position: 'absolute', width: RING, height: RING }, ringStyle]}>
            <Svg width={RING} height={RING} viewBox={`0 0 ${RING} ${RING}`} style={{ transform: [{ rotate: '-90deg' }] }}>
              <Circle cx={RING / 2} cy={RING / 2} r={RADIUS} fill="none" stroke={authColors.border} strokeWidth={STROKE} />
              <AnimatedCircle
                cx={RING / 2}
                cy={RING / 2}
                r={RADIUS}
                fill="none"
                stroke={color}
                strokeWidth={STROKE}
                strokeLinecap="round"
                strokeDasharray={CIRCUMFERENCE}
                animatedProps={ringProps}
              />
            </Svg>
          </Animated.View>
          <View className="absolute inset-[7px] items-center justify-center rounded-full bg-auth-brand-soft">
            <Glyph kind={kind} color={color} />
          </View>
        </View>

        <View className="min-w-0 flex-1">
          <View className="h-[30px]">
            <Animated.View style={[{ position: 'absolute', top: 2, left: 0 }, skeletonStyle]}>
              <View className="h-[24px] w-[36px] overflow-hidden rounded-[6px] bg-profile-skeleton">
                <Animated.View style={[{ position: 'absolute', top: 0, bottom: 0, left: 0, width: 24 }, shimmerStyle]}>
                  <Svg width={24} height={24}>
                    <Defs>
                      <LinearGradient id="activityShimmer" x1="0" y1="0" x2="1" y2="0">
                        <Stop offset="0" stopColor={authColors.surface} stopOpacity={0} />
                        <Stop offset="0.5" stopColor={authColors.surface} stopOpacity={0.9} />
                        <Stop offset="1" stopColor={authColors.surface} stopOpacity={0} />
                      </LinearGradient>
                    </Defs>
                    <Rect width={24} height={24} fill="url(#activityShimmer)" />
                  </Svg>
                </Animated.View>
              </View>
            </Animated.View>
            <Animated.View style={[{ transformOrigin: 'left center' }, numberStyle]}>
              <AnimatedTextInput
                animatedProps={numberProps}
                className="h-[30px] p-0 font-manrope-bold text-[26px] leading-[30px] tracking-[-0.5px] text-auth-text"
                style={{ fontVariant: ['tabular-nums'], textAlignVertical: 'center' }}
                editable={false}
                pointerEvents="none"
                underlineColorAndroid="transparent"
                accessible={false}
              />
            </Animated.View>
          </View>
          <Text className="font-manrope-semibold text-[11.5px] leading-[14px] text-auth-text-muted" numberOfLines={1}>
            {label}
          </Text>
        </View>

        <Text
          accessibilityElementsHidden
          importantForAccessibility="no"
          className="absolute right-[10px] top-[8px] font-manrope-bold text-[16px] leading-[16px] text-auth-text-muted"
        >
          ›
        </Text>
      </PressableScale>
    </Animated.View>
  );
}

interface Props {
  stats: ProfileStats;
  onAppliances: () => void;
  onDiagnoses: () => void;
}

/** "Your activity": saved appliances and total diagnoses, each opening its tab. */
export function ActivityStrip({ stats, onAppliances, onDiagnoses }: Props) {
  return (
    <View className="h-[88px] flex-row items-center gap-[12px]">
      <StatTile
        kind="appliances"
        label="Saved appliances"
        count={stats.appliances}
        delay={0}
        color={authColors.brand}
        onPress={onAppliances}
      />
      <StatTile
        kind="diagnoses"
        label="Total diagnoses"
        count={stats.diagnoses}
        delay={M.stagger}
        color={authColors.brandDeep}
        onPress={onDiagnoses}
      />
    </View>
  );
}
