import { useEffect } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  interpolateColor,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { authMotion, colors, fontFamily, shadows, switcherLabel } from '@/constants/theme';

export type AuthMode = 'login' | 'signup';

interface Props {
  mode: AuthMode;
  onChange: (mode: AuthMode) => void;
}

const SEGMENT_WIDTH = 88;
const EASE_OUT = Easing.out(Easing.cubic);

const SEGMENTS: { mode: AuthMode; label: string; index: 0 | 1 }[] = [
  { mode: 'login', label: 'Log in', index: 0 },
  { mode: 'signup', label: 'Sign up', index: 1 },
];

/**
 * Compact Log in / Sign up pill (Penpot "auth/mode-switcher-compact",
 * 176 × 48). Tapping only reports the new mode to the parent (local state, no
 * navigation). The white pill slides with a non-bouncy 240ms cubic ease-out
 * on the UI thread, and the label colors cross-fade with the same progress so
 * nothing snaps. Reduced motion: instant switch.
 */
export function AuthModeSwitcher({ mode, onChange }: Props) {
  const reduceMotion = useReducedMotion();
  const position = useSharedValue(mode === 'login' ? 0 : 1);

  useEffect(() => {
    const target = mode === 'login' ? 0 : 1;
    position.set(
      reduceMotion ? target : withTiming(target, { duration: authMotion.switcher.duration, easing: EASE_OUT }),
    );
  }, [mode, reduceMotion, position]);

  const pillStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: position.value * SEGMENT_WIDTH }],
  }));

  return (
    <View accessibilityRole="tablist" className="h-[48px] w-[176px] flex-row rounded-pill bg-brand-soft">
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, pillStyle]}>
        <View className="h-[48px] w-[88px] rounded-pill border border-brand bg-surface" style={shadows.segment} />
      </Animated.View>
      {SEGMENTS.map((segment) => {
        const active = segment.mode === mode;
        return (
          <Pressable
            key={segment.mode}
            accessibilityRole="tab"
            accessibilityLabel={segment.label}
            accessibilityState={{ selected: active }}
            onPress={() => {
              if (!active) onChange(segment.mode);
            }}
            className="h-[48px] w-[88px] items-center justify-center rounded-pill"
          >
            <SegmentLabel label={segment.label} index={segment.index} active={active} position={position} />
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * Animated label: text-primary when the pill is over it, brand-pressed when
 * not. Animated text cannot take className, so type comes from theme tokens.
 */
function SegmentLabel({
  label,
  index,
  active,
  position,
}: {
  label: string;
  index: 0 | 1;
  active: boolean;
  position: SharedValue<number>;
}) {
  const colorStyle = useAnimatedStyle(() => {
    // 1 when the pill sits on this segment, 0 when it is on the other one.
    const onThis = index === 0 ? 1 - position.value : position.value;
    return { color: interpolateColor(onThis, [0, 1], [colors.brandPressed, colors.textPrimary]) };
  });

  return (
    <Animated.Text
      style={[
        switcherLabel,
        { fontFamily: active ? fontFamily.bold : fontFamily.medium },
        colorStyle,
      ]}
    >
      {label}
    </Animated.Text>
  );
}
