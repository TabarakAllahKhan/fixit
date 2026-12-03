import { useEffect } from 'react';
import { Pressable, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { colors, micMotion } from '@/constants/theme';

export type MicState = 'idle' | 'listening' | 'denied';

interface Props {
  state: MicState;
  disabled?: boolean;
  onPress: () => void;
}

const FRAMES: Record<MicState, string> = {
  idle: 'bg-brand-soft',
  listening: 'border-[3px] border-accent bg-brand',
  denied: 'border border-border-input bg-background',
};

/** The 44×44 composer microphone (Penpot "Diagnosis Chat"). */
export function MicButton({ state, disabled = false, onPress }: Props) {
  const listening = state === 'listening';

  return (
    <View className="h-11 w-11">
      {listening ? <Pulse /> : null}
      {/* Base styles come from className; `style` carries only the pressed state. */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={listening ? 'Stop dictation' : 'Dictate your message'}
        accessibilityState={{ disabled, selected: listening }}
        disabled={disabled}
        onPress={onPress}
        className={`h-11 w-11 items-center justify-center rounded-pill ${FRAMES[state]} ${disabled ? 'opacity-40' : ''}`}
        style={({ pressed }) => (pressed ? { opacity: 0.7 } : undefined)}
      >
        <Ionicons
          name={state === 'denied' ? 'mic-off-outline' : 'mic-outline'}
          size={22}
          color={listening ? colors.accent : state === 'denied' ? colors.textSecondary : colors.brand}
        />
      </Pressable>
    </View>
  );
}

/** Lime ring behind the button, mounted only while listening. */
function Pulse() {
  const reduceMotion = useReducedMotion();
  const progress = useSharedValue(0);

  useEffect(() => {
    if (reduceMotion) return undefined;
    progress.set(0);
    progress.set(
      withRepeat(withTiming(1, { duration: micMotion.pulse.duration, easing: Easing.out(Easing.quad) }), -1),
    );
    return () => cancelAnimation(progress);
  }, [reduceMotion, progress]);

  const ring = useAnimatedStyle(() => {
    if (reduceMotion) return { opacity: micMotion.rest.opacity, transform: [{ scale: micMotion.rest.scale }] };
    const value = progress.get();
    return {
      opacity: micMotion.pulse.opacityFrom * (1 - value),
      transform: [{ scale: 1 + (micMotion.pulse.scaleTo - 1) * value }],
    };
  });

  // The Animated.View carries only styles; the nested View takes className.
  return (
    <Animated.View
      pointerEvents="none"
      style={[{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }, ring]}
    >
      <View className="flex-1 rounded-pill bg-accent" />
    </Animated.View>
  );
}
