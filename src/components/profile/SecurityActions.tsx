import { Pressable, Text, View } from 'react-native';
import { LottieIcon } from '@/components/profile/LottieIcon';
import { ProfileIcon } from '@/components/profile/ProfileIcon';
import { authColors, homeBlueShadows } from '@/constants/theme';

interface Props {
  onChangePassword: () => void;
  onSignOut: () => void;
}

export function SecurityActions({ onChangePassword, onSignOut }: Props) {
  return (
    <View>
      <Text
        accessibilityRole="header"
        className="mb-[12px] font-manrope-bold text-[17px] leading-[23px] tracking-[-0.17px] text-auth-text"
      >
        Security & Session
      </Text>
      <View className="rounded-[24px] bg-auth-surface p-[8px]" style={homeBlueShadows.card}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Change password"
          accessibilityHint="Update your account password"
          onPress={onChangePassword}
          className="min-h-[64px] flex-row items-center gap-[12px] rounded-[18px] px-[12px] py-[8px] active:opacity-70"
        >
          <View className="h-[44px] w-[44px] items-center justify-center rounded-[14px] bg-auth-brand-soft">
            <LottieIcon name="lock" size={44} />
          </View>
          <View className="min-w-0 flex-1">
            <Text className="font-manrope-bold text-[15px] leading-[20px] text-auth-text">Change password</Text>
            <Text className="font-manrope-semibold text-[12px] leading-[16px] text-auth-text-muted">
              Update your account password
            </Text>
          </View>
          <ProfileIcon name="chevron" color={authColors.textMuted} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Sign out"
          onPress={onSignOut}
          className="min-h-[64px] flex-row items-center gap-[12px] rounded-b-[18px] border-t border-auth-border px-[12px] py-[8px] active:opacity-70"
        >
          <View className="h-[44px] w-[44px] items-center justify-center rounded-[14px] bg-auth-error-soft">
            <LottieIcon name="signOut" size={44} />
          </View>
          <View className="min-w-0 flex-1">
            <Text className="font-manrope-bold text-[15px] leading-[20px] text-auth-error">Sign out</Text>
            <Text className="font-manrope-semibold text-[12px] leading-[16px] text-auth-text-muted">
              You’ll need to sign in again
            </Text>
          </View>
          <ProfileIcon name="chevron" color={authColors.textMuted} />
        </Pressable>
      </View>
    </View>
  );
}
