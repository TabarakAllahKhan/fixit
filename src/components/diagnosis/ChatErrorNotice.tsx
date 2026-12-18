import { Pressable, Text, View } from 'react-native';
import { AuthIcon } from '@/components/auth/AuthIcon';
import { authColors } from '@/constants/theme';

interface Props {
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}

/** Inline chat error: blue-theme error text on its soft fill (4.9:1 on `#FDE8E6`). */
export function ChatErrorNotice({ message, actionLabel, onAction }: Props) {
  return (
    <View accessibilityRole="alert" className="flex-row items-start gap-[8px] rounded-[16px] bg-auth-error-soft p-[12px]">
      <View className="mt-[1px]">
        <AuthIcon name="alert" size={18} color={authColors.error} />
      </View>
      <View className="min-w-0 flex-1">
        <Text className="font-manrope-semibold text-[13px] leading-[18px] text-auth-error">{message}</Text>
        {actionLabel && onAction ? (
          <Pressable
            accessibilityRole="button"
            onPress={onAction}
            className="min-h-[44px] self-start justify-center"
            style={({ pressed }) => (pressed ? { opacity: 0.7 } : undefined)}
          >
            <Text className="font-manrope-bold text-[13px] leading-[18px] text-auth-brand">{actionLabel}</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}
