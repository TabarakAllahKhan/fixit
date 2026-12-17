import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { authColors, scanColors } from '@/constants/theme';

type IconName = keyof typeof Ionicons.glyphMap;

interface ButtonProps {
  label: string;
  onPress: () => void;
  icon?: IconName;
  disabled?: boolean;
  loading?: boolean;
}

/** Outlined secondary action, e.g. "Choose from gallery" or "Retake". */
export function ScanSecondaryButton({ label, onPress, icon, disabled = false, loading = false }: ButtonProps) {
  const isDisabled = disabled || loading;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      disabled={isDisabled}
      onPress={onPress}
      className={`min-h-[52px] w-full flex-row items-center justify-center gap-[8px] rounded-[18px] border border-auth-border bg-auth-surface px-[20px] ${
        isDisabled ? 'opacity-50' : ''
      }`}
      style={({ pressed }) => (!isDisabled && pressed ? styles.lightPressed : undefined)}
    >
      {loading ? (
        <ActivityIndicator size="small" color={authColors.brand} />
      ) : icon ? (
        <Ionicons name={icon} size={18} color={authColors.brand} />
      ) : null}
      <Text className="font-manrope-bold text-[15px] leading-[20px] text-auth-text">{label}</Text>
    </Pressable>
  );
}

/** Square gallery button beside the shutter, on the camera preview. */
export function GalleryButton({ onPress, disabled, loading }: { onPress: () => void; disabled: boolean; loading: boolean }) {
  const isDisabled = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Choose from gallery"
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      disabled={isDisabled}
      onPress={onPress}
      className={`min-w-[56px] items-center gap-[4px] ${isDisabled ? 'opacity-50' : ''}`}
      style={({ pressed }) => (!isDisabled && pressed ? styles.linkPressed : undefined)}
    >
      <View className="h-[48px] w-[48px] items-center justify-center rounded-[14px] border-2 border-auth-surface bg-scan-thumb">
        {loading ? (
          <ActivityIndicator size="small" color={authColors.onBrand} />
        ) : (
          <Ionicons name="images-outline" size={22} color={authColors.onBrand} />
        )}
      </View>
      <Text className="font-manrope-bold text-[11px] text-on-brand">Gallery</Text>
    </Pressable>
  );
}

/**
 * The always-available way out of the scan flow. Large touch target, plain
 * wording, never disabled. `dark` is for use over the camera preview.
 */
export function ManualEntryLink({ onPress, tone = 'light' }: { onPress: () => void; tone?: 'light' | 'dark' }) {
  const color = tone === 'dark' ? 'text-on-brand' : 'text-auth-brand';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="I can't find the model sticker. Enter details manually."
      onPress={onPress}
      hitSlop={8}
      className="min-h-[48px] items-center justify-center px-[16px]"
      style={({ pressed }) => (pressed ? styles.linkPressed : undefined)}
    >
      <Text className={`text-center font-manrope-semibold text-[13px] leading-[18px] ${color}`}>
        I can&apos;t find the sticker · <Text className="underline">Enter details</Text>
      </Text>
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
      className={`h-[80px] w-[80px] items-center justify-center rounded-full border-4 border-auth-surface ${
        isDisabled ? 'opacity-50' : ''
      }`}
      style={({ pressed }) => [styles.shutter, !isDisabled && pressed ? styles.shutterPressed : null]}
    >
      {busy ? (
        <ActivityIndicator color={authColors.onBrand} />
      ) : (
        <View className="h-[60px] w-[60px] rounded-full bg-auth-surface" />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  lightPressed: { backgroundColor: authColors.brandSoft },
  linkPressed: { opacity: 0.6 },
  shutter: { backgroundColor: scanColors.glassSoft },
  shutterPressed: { transform: [{ scale: 0.94 }] },
});
