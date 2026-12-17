import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { AuthIcon } from '@/components/auth/AuthIcon';
import { authColors, authShadows } from '@/constants/theme';

interface Props {
  label: string;
  loadingLabel: string;
  loading?: boolean;
  /** Greyed out and inert (the mockup's `.submit.off`: no shadow, pale fill). */
  disabled?: boolean;
  /** Arrow after the label ("Start diagnosis →"). */
  arrow?: boolean;
  onPress: () => void;
}

/** CTA of the blue auth sheet (`.au-sheet .submit`): 56dp, 18 radius. */
export function BlueSubmitButton({ label, loadingLabel, loading = false, disabled = false, arrow = false, onPress }: Props) {
  const off = disabled && !loading;

  return (
    <View className="rounded-[18px]" style={off ? undefined : authShadows.cta}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={loading ? loadingLabel : label}
        accessibilityState={{ disabled: loading || disabled, busy: loading }}
        disabled={loading || disabled}
        onPress={onPress}
        android_ripple={off ? undefined : { color: authColors.brandPressed }}
        className={`h-[56px] w-full flex-row items-center justify-center gap-[8px] overflow-hidden rounded-[18px] px-[20px] ${
          off ? 'bg-auth-brand-off' : 'bg-auth-brand'
        }`}
        style={({ pressed }) =>
          pressed && !loading && !off ? { backgroundColor: authColors.brandPressed, transform: [{ scale: 0.985 }] } : undefined
        }
      >
        {loading ? <ActivityIndicator color={authColors.onBrand} size="small" /> : null}
        <Text className="font-manrope-bold text-[16px] text-on-brand">{loading ? loadingLabel : label}</Text>
        {arrow && !loading ? <AuthIcon name="arrow" color={authColors.onBrand} /> : null}
      </Pressable>
    </View>
  );
}
