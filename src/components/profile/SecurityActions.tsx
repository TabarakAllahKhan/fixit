import { Pressable, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { colors } from '@/constants/theme';

interface Props {
  onChangePassword: () => void;
  onSignOut: () => void;
}

export function SecurityActions({ onChangePassword, onSignOut }: Props) {
  return (
    <View className="gap-2">
      <Text accessibilityRole="header" className="font-manrope-bold text-body-sm text-secondary">
        Security & Session
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Change password"
        accessibilityHint="Update your account password"
        onPress={onChangePassword}
        className="min-h-[64px] flex-row items-center gap-4 rounded-card border border-border bg-surface px-4 py-2 active:opacity-70"
      >
        <Ionicons name="lock-closed-outline" size={24} color={colors.brand} />
        <View className="min-w-0 flex-1">
          <Text className="font-manrope-bold text-card-title text-primary">Change password</Text>
          <Text className="font-manrope-medium text-caption text-secondary">Update your account password</Text>
        </View>
        <Ionicons name="chevron-forward" size={20} color={colors.textSecondary} />
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Sign out"
        onPress={onSignOut}
        className="min-h-[56px] flex-row items-center gap-4 rounded-card border border-border bg-surface px-4 active:opacity-70"
      >
        <Ionicons name="log-out-outline" size={24} color={colors.errorStrong} />
        <Text className="flex-1 font-manrope-bold text-card-title text-error-strong">Sign out</Text>
      </Pressable>
    </View>
  );
}
