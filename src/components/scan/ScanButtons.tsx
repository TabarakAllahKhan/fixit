import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { colors } from '@/constants/theme';

type IconName = keyof typeof Ionicons.glyphMap;

interface ButtonProps {
  label: string;
  onPress: () => void;
  icon?: IconName;
  disabled?: boolean;
  loading?: boolean;
  /** `dark` is for use over the camera preview. */
  tone?: 'light' | 'dark';
}

/** Outlined secondary action, e.g. "Choose from gallery" or "Retake". */
export function ScanSecondaryButton({ label, onPress, icon, disabled = false, loading = false, tone = 'light' }: ButtonProps) {
  const isDisabled = disabled || loading;
  const dark = tone === 'dark';
  const iconColor = dark ? colors.white : colors.primary;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      disabled={isDisabled}
      onPress={onPress}
      className={`min-h-[52px] w-full flex-row items-center justify-center gap-2 rounded-[14px] border px-5 ${
        dark ? 'border-[#FFFFFF38] bg-[#FFFFFF1F]' : 'border-line-strong bg-surface'
      } ${isDisabled ? 'opacity-50' : ''}`}
      style={({ pressed }) => (!isDisabled && pressed ? (dark ? styles.darkPressed : styles.lightPressed) : undefined)}
    >
      {loading ? (
        <ActivityIndicator size="small" color={iconColor} />
      ) : icon ? (
        <Ionicons name={icon} size={18} color={iconColor} />
      ) : null}
      <Text
        className={`font-manrope-semibold text-[15px] leading-5 ${dark ? 'text-surface' : 'text-primary'}`}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/**
 * The always-available way out of the scan flow. Large touch target, plain
 * wording, never disabled.
 */
export function ManualEntryLink({ onPress, tone = 'light' }: { onPress: () => void; tone?: 'light' | 'dark' }) {
  const dark = tone === 'dark';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="I can't find the model sticker. Enter details manually."
      onPress={onPress}
      hitSlop={8}
      className="min-h-[48px] items-center justify-center px-4"
      style={({ pressed }) => (pressed ? styles.linkPressed : undefined)}
    >
      <View className="flex-row items-center gap-1.5">
        <Ionicons name="create-outline" size={16} color={dark ? colors.white : colors.primary} />
        <Text
          className={`font-manrope-semibold text-[15px] leading-5 underline ${dark ? 'text-surface' : 'text-primary'}`}
        >
          I can&apos;t find the model sticker
        </Text>
      </View>
    </Pressable>
  );
}

/** Round camera shutter. Disabled until the preview is ready. */
export function ShutterButton({ onPress, disabled, busy }: { onPress: () => void; disabled: boolean; busy: boolean }) {
  const isDisabled = disabled || busy;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={busy ? 'Taking photo' : 'Take photo'}
      accessibilityState={{ disabled: isDisabled, busy }}
      disabled={isDisabled}
      onPress={onPress}
      className={`h-[72px] w-[72px] items-center justify-center rounded-full border-4 border-white ${
        isDisabled ? 'opacity-50' : ''
      }`}
      style={({ pressed }) => (!isDisabled && pressed ? styles.shutterPressed : undefined)}
    >
      {busy ? <ActivityIndicator color={colors.white} /> : <View className="h-[56px] w-[56px] rounded-full bg-white" />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  lightPressed: { backgroundColor: colors.primarySoft },
  darkPressed: { backgroundColor: 'rgba(255,255,255,0.2)' },
  linkPressed: { opacity: 0.6 },
  shutterPressed: { transform: [{ scale: 0.94 }] },
});
