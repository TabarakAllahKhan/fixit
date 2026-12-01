import { Pressable, Text, View } from 'react-native';
import { colors, shadows } from '@/constants/theme';

interface Props {
  onSignUp: () => void;
  onLogIn: () => void;
}

/**
 * Bottom pill action bar (Penpot "auth/welcome-actions", 64dp): Sign up
 * (brand) and Log in (brand-soft), each a 48dp target.
 */
export function WelcomeActions({ onSignUp, onLogIn }: Props) {
  return (
    <View
      className="w-full flex-row gap-[8px] rounded-sheet border border-border bg-surface p-[8px]"
      style={shadows.actionBar}
    >
      <Pressable
        onPress={onSignUp}
        accessibilityRole="button"
        accessibilityLabel="Sign up"
        android_ripple={{ color: colors.brandPressed }}
        className="h-[48px] flex-1 items-center justify-center overflow-hidden rounded-[24px] bg-brand"
        style={({ pressed }) => (pressed ? { backgroundColor: colors.brandPressed } : undefined)}
      >
        <Text className="font-manrope-semibold text-body-lg text-on-brand">Sign up</Text>
      </Pressable>
      <Pressable
        onPress={onLogIn}
        accessibilityRole="button"
        accessibilityLabel="Log in"
        android_ripple={{ color: colors.border }}
        className="h-[48px] flex-1 items-center justify-center overflow-hidden rounded-[24px] bg-brand-soft"
        style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
      >
        <Text className="font-manrope-semibold text-body-lg text-brand-pressed">Log in</Text>
      </Pressable>
    </View>
  );
}
