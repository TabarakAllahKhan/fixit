import { useEffect } from 'react';
import { Text, TextInput, View, type TextInputProps } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { AuthIcon } from '@/components/auth/AuthIcon';
import { authColors, authShadows } from '@/constants/theme';
import { CODE_LENGTH } from '@/lib/password-reset';

interface Props {
  value: string;
  onChangeText: (value: string) => void;
  onSubmitEditing: () => void;
  onFocus?: TextInputProps['onFocus'];
  error?: string | null;
  editable?: boolean;
}

const BOXES = Array.from({ length: CODE_LENGTH }, (_, index) => index);

/**
 * Six digit boxes of the blue forgot-password sheet (`.code`, approved mockup
 * `forgot.html`). One nearly invisible input covers them, so typing advances by
 * itself, paste and one-time-code autofill fill every box, and screen readers
 * hear a single field.
 */
export function ResetCodeInput({ value, onChangeText, onSubmitEditing, onFocus, error, editable = true }: Props) {
  const hasError = Boolean(error);

  return (
    <View className={`gap-[8px] ${editable ? '' : 'opacity-60'}`}>
      <View className="relative">
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          className="flex-row gap-[8px]"
        >
          {BOXES.map((index) => {
            const digit = value[index];
            const active = editable && !hasError && index === value.length;
            const look = hasError
              ? 'border-auth-error bg-auth-error-soft/30'
              : active
                ? 'border-auth-brand bg-auth-surface'
                : digit
                  ? 'border-auth-border bg-auth-surface'
                  : 'border-transparent bg-auth-background';

            return (
              <View
                key={index}
                className={`h-[56px] flex-1 items-center justify-center rounded-[14px] border-[1.5px] ${look}`}
                style={active ? authShadows.focusRing : undefined}
              >
                {digit ? (
                  <Text
                    className={`font-manrope-bold text-[24px] leading-[32px] ${
                      hasError ? 'text-auth-error' : 'text-auth-text'
                    }`}
                  >
                    {digit}
                  </Text>
                ) : active ? (
                  <Caret />
                ) : null}
              </View>
            );
          })}
        </View>

        {/* No maxLength: it would cut a pasted "482 913" before the spaces are removed. */}
        <TextInput
          value={value}
          onChangeText={onChangeText}
          onSubmitEditing={onSubmitEditing}
          onFocus={onFocus}
          editable={editable}
          selection={{ start: value.length, end: value.length }}
          keyboardType="number-pad"
          returnKeyType="done"
          autoComplete="one-time-code"
          textContentType="oneTimeCode"
          autoCorrect={false}
          caretHidden
          accessibilityLabel="6-digit code"
          accessibilityHint={error ?? undefined}
          className="absolute inset-[0px] opacity-[0.01]"
        />
      </View>

      {error ? (
        <View accessibilityRole="alert" accessibilityLiveRegion="polite" className="mt-[0px] flex-row items-center gap-[6px]">
          <AuthIcon name="alert" color={authColors.error} size={16} />
          <Text className="flex-1 font-manrope-bold text-[12.5px] leading-[17px] text-auth-error">{error}</Text>
        </View>
      ) : null}
    </View>
  );
}

/** The 2 × 24 caret of the current box; blinks like a text caret (1s, two steps), still under reduced motion. */
function Caret() {
  const reduceMotion = useReducedMotion();
  const opacity = useSharedValue(1);

  useEffect(() => {
    if (reduceMotion) return;
    opacity.set(withRepeat(withSequence(withTiming(1, { duration: 500 }), withTiming(0, { duration: 0 }), withTiming(0, { duration: 500 }), withTiming(1, { duration: 0 })), -1));
    return () => cancelAnimation(opacity);
  }, [reduceMotion, opacity]);

  const style = useAnimatedStyle(() => ({ opacity: opacity.value }));

  return (
    <Animated.View style={style}>
      <View className="h-[24px] w-[2px] bg-auth-brand" />
    </Animated.View>
  );
}
