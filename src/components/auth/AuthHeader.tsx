import { Pressable, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AuthLogoAnimation } from '@/components/auth/AuthLogoAnimation';
import { AuthModeSwitcher, type AuthMode } from '@/components/auth/AuthModeSwitcher';
import { colors } from '@/constants/theme';

interface Props {
  mode: AuthMode;
  onModeChange: (mode: AuthMode) => void;
  onBack: () => void;
}

/**
 * Compact auth header (Penpot "header", 56dp): 48dp back target + 36dp
 * micro-mark on the left, Log in / Sign up switcher on the right.
 */
export function AuthHeader({ mode, onModeChange, onBack }: Props) {
  return (
    // 24dp horizontal padding, matching the title and sheet below. The 48dp back
    // target is pulled 12dp left (-ml) so its 24dp chevron box starts on the
    // same 24dp line as "Welcome back" while keeping the full touch target.
    <View className="h-[56px] flex-row items-center justify-between px-[24px]">
      <View className="flex-row items-center gap-[8px]">
        <Pressable
          onPress={onBack}
          accessibilityRole="button"
          accessibilityLabel="Back to welcome"
          android_ripple={{ color: colors.brandSoft, borderless: true }}
          className="-ml-[12px] h-[48px] w-[48px] items-center justify-center rounded-full"
        >
          <Ionicons name="chevron-back" size={24} color={colors.textPrimary} />
        </Pressable>
        <View className="h-[36px] w-[36px]">
          <AuthLogoAnimation size={36} />
        </View>
      </View>
      <AuthModeSwitcher mode={mode} onChange={onModeChange} />
    </View>
  );
}
