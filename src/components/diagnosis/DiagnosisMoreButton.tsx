import { useRef, type ComponentRef } from 'react';
import { Pressable, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ChatIcon } from '@/components/diagnosis/ChatIcon';
import { authColors, colors } from '@/constants/theme';
import type { Rect } from '@/lib/diagnosis-deletion';

interface Props {
  accessibilityLabel: string;
  /** Its menu is open. */
  active?: boolean;
  /** `header`: the blue chat's bordered 44dp square with three dots (mockup `.hb`). */
  variant?: 'default' | 'header';
  /** Receives the button's window position so the menu can sit under it. */
  onPress: (anchor: Rect) => void;
}

/** The 44px ⋮ on diagnosis cards and the chat app bar (Penpot "Delete — 01…04"). */
export function DiagnosisMoreButton({ accessibilityLabel, active = false, variant = 'default', onPress }: Props) {
  const ref = useRef<ComponentRef<typeof View>>(null);

  return (
    <View ref={ref} collapsable={false}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityState={{ expanded: active }}
        onPress={() => ref.current?.measureInWindow((x, y, width, height) => onPress({ x, y, width, height }))}
        className={
          variant === 'header'
            ? `h-[44px] w-[44px] items-center justify-center rounded-[14px] border ${
                active ? 'border-auth-brand bg-auth-brand-soft' : 'border-auth-border bg-auth-surface'
              }`
            : `h-11 w-11 items-center justify-center rounded-pill ${active ? 'bg-brand-soft' : ''}`
        }
        style={({ pressed }) => (pressed ? { opacity: 0.6 } : undefined)}
      >
        {variant === 'header' ? (
          <ChatIcon name="more" color={active ? authColors.brand : authColors.textPrimary} />
        ) : (
          <Ionicons name="ellipsis-vertical" size={20} color={active ? colors.brand : colors.textSecondary} />
        )}
      </Pressable>
    </View>
  );
}
