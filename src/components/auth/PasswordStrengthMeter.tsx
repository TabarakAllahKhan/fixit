import { useEffect } from 'react';
import { Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { AuthIcon } from '@/components/auth/AuthIcon';
import { authBlueMotion, authColors } from '@/constants/theme';
import { passwordStrength } from '@/lib/password-strength';

const TONES = {
  'Too short': { fill: 'bg-auth-error', text: 'text-auth-error' },
  Okay: { fill: 'bg-auth-warning', text: 'text-auth-warning' },
  Good: { fill: 'bg-auth-brand', text: 'text-auth-brand' },
  Strong: { fill: 'bg-auth-success', text: 'text-auth-success' },
} as const;

/** Sign-up password meter (the mockup's `strength` composition, signup mode). */
export function PasswordStrengthMeter({ password }: { password: string }) {
  const { segments, label, lengthOk } = passwordStrength(password);
  const tone = TONES[label];

  return (
    <View className="mt-[10px] min-h-[74px]">
      <View className="flex-row gap-[5px]">
        {[0, 1, 2, 3].map((index) => (
          <Segment key={index} filled={index < segments} fill={tone.fill} />
        ))}
      </View>
      <View className="mt-[6px] flex-row justify-between">
        <Text
          className={`font-manrope-bold text-[12px] leading-[16px] ${segments === 0 ? 'text-auth-text-muted' : tone.text}`}
        >
          {label}
        </Text>
        <Text className="font-manrope-bold text-[12px] leading-[16px] text-auth-text-muted">
          {`${password.length} / 72 characters`}
        </Text>
      </View>
      <View className="mt-[8px] h-[22px] flex-row items-center gap-[8px]">
        <View
          className={`h-[18px] w-[18px] items-center justify-center rounded-full ${
            lengthOk ? 'bg-auth-success' : 'border-2 border-auth-border bg-auth-surface'
          }`}
        >
          {lengthOk ? <AuthIcon name="check" color={authColors.onBrand} size={12} strokeWidth={3.5} /> : null}
        </View>
        <Text
          className={`font-manrope-semibold text-[12.5px] ${lengthOk ? 'text-auth-success' : 'text-auth-text-muted'}`}
        >
          8 to 72 characters
        </Text>
      </View>
    </View>
  );
}

function Segment({ filled, fill }: { filled: boolean; fill: string }) {
  const reduceMotion = useReducedMotion();
  const progress = useSharedValue(filled ? 1 : 0);

  useEffect(() => {
    const target = filled ? 1 : 0;
    progress.set(reduceMotion ? target : withTiming(target, { duration: authBlueMotion.meter.duration }));
  }, [filled, reduceMotion, progress]);

  const widthStyle = useAnimatedStyle(() => ({ width: `${progress.value * 100}%` }));

  return (
    <View className="h-[6px] flex-1 overflow-hidden rounded-[3px] bg-auth-border">
      <Animated.View style={widthStyle}>
        <View className={`h-[6px] rounded-[3px] ${fill}`} />
      </Animated.View>
    </View>
  );
}
