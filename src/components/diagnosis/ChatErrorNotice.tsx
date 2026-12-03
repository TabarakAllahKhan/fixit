import { Pressable, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { colors } from '@/constants/theme';

interface Props {
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}

/** Inline chat error (Penpot "Chat — 04"): AA-contrast error text on a soft fill. */
export function ChatErrorNotice({ message, actionLabel, onAction }: Props) {
  return (
    <View accessibilityRole="alert" className="flex-row items-start gap-2 rounded-card bg-error-soft p-3">
      <Ionicons name="alert-circle-outline" size={18} color={colors.errorStrong} />
      <View className="min-w-0 flex-1">
        <Text className="font-manrope-semibold text-body-sm text-error-strong">{message}</Text>
        {actionLabel && onAction ? (
          <Pressable
            accessibilityRole="button"
            onPress={onAction}
            className="min-h-11 self-start justify-center"
            style={({ pressed }) => (pressed ? { opacity: 0.7 } : undefined)}
          >
            <Text className="font-manrope-bold text-body-sm text-brand">{actionLabel}</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}
