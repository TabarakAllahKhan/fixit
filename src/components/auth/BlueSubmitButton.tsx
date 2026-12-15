import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { authColors, authShadows } from '@/constants/theme';

interface Props {
  label: string;
  loadingLabel: string;
  loading?: boolean;
  onPress: () => void;
}

/** CTA of the blue auth sheet (`.au-sheet .submit`): 56dp, 18 radius. */
export function BlueSubmitButton({ label, loadingLabel, loading = false, onPress }: Props) {
  return (
    <View className="rounded-[18px]" style={authShadows.cta}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={loading ? loadingLabel : label}
        accessibilityState={{ disabled: loading, busy: loading }}
        disabled={loading}
        onPress={onPress}
        android_ripple={{ color: authColors.brandPressed }}
        className="h-[56px] w-full flex-row items-center justify-center gap-[8px] overflow-hidden rounded-[18px] bg-auth-brand px-[20px]"
        style={({ pressed }) =>
          pressed && !loading ? { backgroundColor: authColors.brandPressed, transform: [{ scale: 0.985 }] } : undefined
        }
      >
        {loading ? <ActivityIndicator color={authColors.onBrand} size="small" /> : null}
        <Text className="font-manrope-bold text-[16px] text-on-brand">{loading ? loadingLabel : label}</Text>
      </Pressable>
    </View>
  );
}
