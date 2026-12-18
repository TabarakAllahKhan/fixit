import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Image } from 'expo-image';
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { LottieIcon } from '@/components/profile/LottieIcon';
import { chatMotion } from '@/constants/theme';
import type { PhotoReadView } from '@/lib/diagnosis-chat-actions';

const PHOTO_W = 236;
const PHOTO_H = 132;
const clamp = Extrapolation.CLAMP;
const m = chatMotion.photoRead;

/**
 * The photo read card (mockup `photoRead` Remotion composition, 30 fps frames,
 * rebuilt with one Reanimated frame value): a beam sweeps the photo the user
 * sent, then BRAND and MODEL rows spring in. It plays once; "↻" replays it and
 * reduced motion shows the last frame. What was read is only a suggestion: a
 * reading Fix-It was unsure of says so and a missing one says "Not found".
 */
export function PhotoReadCard({ read, photoUri }: { read: PhotoReadView; photoUri: string | null }) {
  const reduceMotion = useReducedMotion();
  const frame = useSharedValue(reduceMotion ? m.frames : 0);
  const [run, setRun] = useState(0);

  useEffect(() => {
    if (reduceMotion) {
      frame.set(m.frames);
      return;
    }
    frame.set(0);
    frame.set(withTiming(m.frames, { duration: (m.frames / chatMotion.fps) * 1000, easing: Easing.linear }));
  }, [frame, reduceMotion, run]);

  return (
    <View className="w-[272px] rounded-[18px] border border-auth-border bg-auth-surface px-[18px] py-[12px]">
      <View className="mb-[8px] flex-row items-center gap-[6px]">
        <LottieIcon name="chatSparkleBrand" size={20} />
        <Text className="font-manrope-bold text-[11px] leading-[14px] tracking-[0.66px] text-auth-brand-pressed">
          READ FROM YOUR PHOTO
        </Text>
        {reduceMotion ? null : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Replay the reading"
            hitSlop={10}
            onPress={() => setRun((value) => value + 1)}
            className="ml-auto h-[24px] justify-center rounded-[8px] bg-auth-brand-soft px-[8px]"
          >
            <Text className="font-manrope-bold text-[11px] leading-[14px] text-auth-brand">↻</Text>
          </Pressable>
        )}
      </View>

      <View style={{ width: PHOTO_W }} className="gap-[6px]">
        {photoUri ? <ScanPhoto frame={frame} uri={photoUri} /> : null}
        <ReadRow frame={frame} at={m.row.brand} done={m.row.tickBrand} label="BRAND" value={read.brand} />
        <ReadRow
          frame={frame}
          at={m.row.model}
          done={m.row.tickModel}
          label="MODEL"
          value={read.model}
          unsure={read.modelUnsure}
          mono
        />
      </View>
    </View>
  );
}

function ScanPhoto({ frame, uri }: { frame: SharedValue<number>; uri: string }) {
  const enter = useAnimatedStyle(() => {
    const t = interpolate(frame.get(), [0, 10], [0, 1], clamp);
    return { opacity: t, transform: [{ scale: 0.92 + 0.08 * t }] };
  });
  const beam = useAnimatedStyle(() => ({
    opacity: interpolate(frame.get(), [...m.beam.fade], [0, 1, 1, 0], clamp),
    transform: [
      {
        translateY: interpolate(frame.get(), [m.beam.from, m.beam.to], [-10, PHOTO_H], clamp),
      },
    ],
  }));

  return (
    <Animated.View collapsable={false} style={enter}>
      <View className="overflow-hidden rounded-[14px]" style={{ width: PHOTO_W, height: PHOTO_H }}>
        <Image source={{ uri }} contentFit="cover" accessibilityIgnoresInvertColors style={{ width: PHOTO_W, height: PHOTO_H }} />
        <View className="absolute inset-[0px] bg-chat-read-shade" pointerEvents="none" />
        <Animated.View collapsable={false} pointerEvents="none" style={[{ position: 'absolute', left: 0, right: 0, top: 0 }, beam]}>
          <View className="h-[22px] border-b-2 border-auth-accent bg-chat-read-box" />
        </Animated.View>
      </View>
    </Animated.View>
  );
}

function ReadRow({
  frame,
  at,
  done,
  label,
  value,
  unsure = false,
  mono = false,
}: {
  frame: SharedValue<number>;
  at: number;
  done: number;
  label: string;
  value: string | null;
  unsure?: boolean;
  mono?: boolean;
}) {
  const row = useAnimatedStyle(() => {
    const t = interpolate(frame.get(), [at, at + 10], [0, 1], clamp);
    return { opacity: t, transform: [{ translateY: (1 - t) * 8 }] };
  });
  const tick = useAnimatedStyle(() => ({
    transform: [{ scale: interpolate(frame.get(), [done, done + 8], [0, 1], clamp) }],
  }));
  const found = value !== null;

  return (
    <Animated.View collapsable={false} style={row}>
      <View className="h-[30px] flex-row items-center gap-[8px] rounded-[10px] border border-auth-border bg-auth-background px-[10px]">
        <Text className="w-[46px] font-manrope-bold text-[10.5px] leading-[14px] tracking-[0.3px] text-auth-text-muted">
          {label}
        </Text>
        <Text
          numberOfLines={1}
          className={`min-w-0 flex-1 font-manrope-bold text-[13px] leading-[18px] ${
            found ? 'text-auth-text' : 'text-auth-text-muted'
          } ${mono ? 'tracking-[0.4px]' : ''}`}
          style={mono && found ? { fontFamily: 'monospace' } : undefined}
        >
          {found ? value : 'Not found'}
        </Text>
        {found ? (
          <Animated.View collapsable={false} style={tick}>
            <View
              accessibilityLabel={unsure ? 'Not sure, check it' : 'Read'}
              className={`h-[18px] w-[18px] items-center justify-center rounded-full ${
                unsure ? 'bg-auth-warning-bright' : 'bg-auth-success'
              }`}
            >
              <Text className="font-manrope-bold text-[11px] leading-[14px] text-on-brand">{unsure ? '?' : '✓'}</Text>
            </View>
          </Animated.View>
        ) : null}
      </View>
    </Animated.View>
  );
}
