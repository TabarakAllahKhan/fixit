import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { colors, shadows } from '@/constants/theme';

interface Props {
  label: string;
  loadingLabel: string;
  loading?: boolean;
  disabled?: boolean;
  onPress: () => void;
}

/**
 * Auth CTA (Penpot "auth/primary-button": Default / Pressed / Loading /
 * Disabled). 56dp, 16 radius, 16/24 semibold. Disabled uses ivory + border +
 * text-secondary (4.5:1) instead of a low-contrast grey fill.
 */
export function AuthSubmitButton({ label, loadingLabel, loading = false, disabled = false, onPress }: Props) {
  const isDisabled = disabled || loading;
  const inactive = disabled && !loading;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={loading ? loadingLabel : label}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      disabled={isDisabled}
      onPress={onPress}
      android_ripple={isDisabled ? undefined : { color: colors.brandPressed }}
      className={`min-h-[56px] w-full flex-row items-center justify-center gap-[8px] rounded-field px-[24px] ${
        inactive ? 'border border-border bg-ivory' : 'bg-brand'
      }`}
      style={({ pressed }) => [
        inactive ? undefined : shadows.cta,
        !isDisabled && pressed ? { backgroundColor: colors.brandPressed, transform: [{ scale: 0.985 }] } : undefined,
      ]}
    >
      {loading ? <ActivityIndicator color={colors.textOnBrand} size="small" /> : null}
      <View>
        <Text
          className={`font-manrope-semibold text-body-lg ${inactive ? 'text-secondary' : 'text-on-brand'}`}
        >
          {loading ? loadingLabel : label}
        </Text>
      </View>
      {loading ? null : (
        <Ionicons name="arrow-forward" size={20} color={inactive ? colors.textSecondary : colors.textOnBrand} />
      )}
    </Pressable>
  );
}
