import { useEffect, useState } from 'react';
import { Pressable, Text, TextInput, View, type TextStyle } from 'react-native';
import Animated, {
  Easing,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { StatusGlyph } from '@/components/appliances/DetailsIcon';
import { SESSION_TONES } from '@/components/appliances/session-tones';
import { authColors, detailsMotion, fontFamily, homeBlueShadows } from '@/constants/theme';
import { SESSION_STATE_LABEL, type SessionStateKey } from '@/lib/appliance-diagnoses';

const AnimatedTextInput = Animated.createAnimatedComponent(TextInput);
const M = detailsMotion;
const ms = (frames: number) => (frames * 1000) / M.fps;
const ease = Easing.out(Easing.cubic);

const LABEL = 'font-manrope-bold text-[10.5px] leading-[14px] tracking-[0.63px] text-auth-text-muted';
const VALUE = 'mt-[3px] font-manrope-bold text-[17px] leading-[23px] text-auth-text';

/** `VALUE` for the counting number. */
const COUNT_STYLE: TextStyle = {
  marginTop: 3,
  height: 23,
  padding: 0,
  fontFamily: fontFamily.bold,
  fontSize: 17,
  lineHeight: 23,
  color: authColors.textPrimary,
  fontVariant: ['tabular-nums'],
};

interface Props {
  saved: string;
  total: number;
  last: string;
  /** States of the latest diagnoses, newest first. */
  recent: SessionStateKey[];
  accessibilityLabel: string;
}

/**
 * The mockup's `applianceStats` composition on the UI thread: Saved and Last
 * activity slide up, the total counts up, a divider draws and the latest results
 * pop in. "↻" replays it.
 */
export function ApplianceStatsCard({ saved, total, last, recent, accessibilityLabel }: Props) {
  const reduceMotion = useReducedMotion();
  const [play, setPlay] = useState(0);
  const count = useSharedValue(reduceMotion ? total : 0);
  const line = useSharedValue(reduceMotion ? 1 : 0);

  useEffect(() => {
    if (reduceMotion) {
      count.set(total);
      line.set(1);
      return;
    }
    count.set(0);
    line.set(0);
    count.set(withDelay(ms(M.count.from), withTiming(total, { duration: ms(M.count.to - M.count.from), easing: ease })));
    line.set(withDelay(ms(M.line.from), withTiming(1, { duration: ms(M.line.to - M.line.from), easing: ease })));
  }, [count, line, play, reduceMotion, total]);

  const lineStyle = useAnimatedStyle(() => ({ transform: [{ scaleX: line.get() }] }));
  const countProps = useAnimatedProps<{ text: string; defaultValue: string }>(() => {
    const text = String(Math.round(count.get()));
    return { text, defaultValue: text };
  });

  return (
    <View className="min-h-[112px] rounded-[22px] bg-auth-surface px-[16px] pb-[9px] pt-[14px]" style={homeBlueShadows.card}>
      <View accessible accessibilityLabel={accessibilityLabel}>
        <View className="flex-row gap-[10px]">
          <Stat at={M.saved} play={play} label="SAVED">
            <Text numberOfLines={1} className={VALUE}>
              {saved}
            </Text>
          </Stat>
          <Stat at={M.total} play={play} label="DIAGNOSES">
            <AnimatedTextInput
              animatedProps={countProps}
              // NativeWind does not style an animated TextInput, so the type comes from the theme here.
              style={COUNT_STYLE}
              editable={false}
              pointerEvents="none"
              underlineColorAndroid="transparent"
              accessible={false}
            />
          </Stat>
          <Stat at={M.last} play={play} label="LAST ACTIVITY">
            <Text numberOfLines={1} className={VALUE}>
              {last}
            </Text>
          </Stat>
        </View>

        <Animated.View style={[{ transformOrigin: 'left center' }, lineStyle]}>
          <View className="mb-[10px] mt-[12px] h-[1px] bg-auth-border" />
        </Animated.View>

        <View className="min-h-[26px] flex-row items-center gap-[6px]">
          <Text className={`mr-[4px] ${LABEL}`}>{recent.length ? 'LATEST RESULTS' : 'NO RESULTS YET'}</Text>
          {recent.map((state, index) => (
            <Result key={index} state={state} index={index} play={play} />
          ))}
        </View>
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Replay the summary animation"
        onPress={() => setPlay((value) => value + 1)}
        hitSlop={10}
        className="absolute bottom-[14px] right-[14px] h-[24px] items-center justify-center rounded-[8px] bg-auth-brand-soft px-[8px]"
        style={({ pressed }) => (pressed ? { opacity: 0.6 } : undefined)}
      >
        <Text className="font-manrope-bold text-[11px] leading-[14px] text-auth-brand">↻</Text>
      </Pressable>
    </View>
  );
}

function Stat({ at, play, label, children }: { at: number; play: number; label: string; children: React.ReactNode }) {
  const reduceMotion = useReducedMotion();
  const progress = useSharedValue(reduceMotion ? 1 : 0);

  useEffect(() => {
    if (reduceMotion) {
      progress.set(1);
      return;
    }
    progress.set(0);
    progress.set(withDelay(ms(at), withTiming(1, { duration: ms(M.statFrames), easing: ease })));
  }, [at, play, progress, reduceMotion]);

  const style = useAnimatedStyle(() => ({
    opacity: progress.get(),
    transform: [{ translateY: (1 - progress.get()) * M.statRise }],
  }));

  return (
    <Animated.View style={[{ flex: 1, minWidth: 0 }, style]}>
      <Text numberOfLines={1} className={LABEL}>
        {label}
      </Text>
      {children}
    </Animated.View>
  );
}

function Result({ state, index, play }: { state: SessionStateKey; index: number; play: number }) {
  const reduceMotion = useReducedMotion();
  const pop = useSharedValue(reduceMotion ? 1 : 0);
  const tone = SESSION_TONES[state];

  useEffect(() => {
    if (reduceMotion) {
      pop.set(1);
      return;
    }
    pop.set(0);
    pop.set(withDelay(ms(M.dot.from + index * M.dot.stagger), withSpring(1, M.dot.spring)));
  }, [index, play, pop, reduceMotion]);

  const style = useAnimatedStyle(() => ({ opacity: Math.min(1, pop.get()), transform: [{ scale: pop.get() }] }));

  return (
    <Animated.View style={style}>
      <View
        accessibilityLabel={SESSION_STATE_LABEL[state]}
        className={`h-[26px] w-[26px] items-center justify-center rounded-full ${tone.soft}`}
      >
        <StatusGlyph state={state} color={tone.mark} size={12} />
      </View>
    </Animated.View>
  );
}
