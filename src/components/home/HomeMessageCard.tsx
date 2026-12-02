import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { colors, shadows } from '@/constants/theme';

interface Action {
  label: string;
  accessibilityLabel: string;
  onPress: () => void;
  /** `button` is the full-width pill (empty states); `link` is a text link (errors). */
  variant: 'button' | 'link';
}

interface Props {
  title: string;
  body: string;
  /** Limits the body to two lines (used for server error messages). */
  clampBody?: boolean;
  /** Icon badge shown beside the copy (approved Home 02 empty cards). */
  icon?: ReactNode;
  action?: Action;
}

/** Card for a Home section's empty or error state. */
export function HomeMessageCard({ title, body, clampBody, icon, action }: Props) {
  return (
    <View className="gap-3 rounded-card border border-border bg-surface p-4" style={shadows.card}>
      <View className="flex-row items-start gap-3">
        {icon ? (
          <View className="h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-soft">
            {icon}
          </View>
        ) : null}
        <View className="min-w-0 flex-1 gap-1">
          <Text className="font-manrope-bold text-card-title text-primary">{title}</Text>
          <Text
            className="font-manrope text-body-sm text-secondary"
            numberOfLines={clampBody ? 2 : undefined}
          >
            {body}
          </Text>
        </View>
      </View>

      {action?.variant === 'button' ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={action.accessibilityLabel}
          onPress={action.onPress}
          className="h-11 flex-row items-center justify-center gap-2 rounded-pill bg-brand-soft px-4"
          style={({ pressed }) => (pressed ? { opacity: 0.7 } : undefined)}
        >
          <Ionicons name="add" size={18} color={colors.brand} />
          <Text className="font-manrope-bold text-body text-brand">{action.label}</Text>
        </Pressable>
      ) : null}

      {action?.variant === 'link' ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={action.accessibilityLabel}
          onPress={action.onPress}
          hitSlop={8}
          className="min-h-11 self-start justify-center"
          style={({ pressed }) => (pressed ? { opacity: 0.6 } : undefined)}
        >
          <Text className="font-manrope-bold text-body-sm text-brand">{action.label}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
