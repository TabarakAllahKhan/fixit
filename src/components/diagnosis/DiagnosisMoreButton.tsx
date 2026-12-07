import { useRef, type ComponentRef } from 'react';
import { Pressable, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { colors } from '@/constants/theme';
import type { Rect } from '@/lib/diagnosis-deletion';

interface Props {
  accessibilityLabel: string;
  /** Its menu is open. */
  active?: boolean;
  /** Receives the button's window position so the menu can sit under it. */
  onPress: (anchor: Rect) => void;
}

/** The 44px ⋮ on diagnosis cards and the chat app bar (Penpot "Delete — 01…04"). */
export function DiagnosisMoreButton({ accessibilityLabel, active = false, onPress }: Props) {
  const ref = useRef<ComponentRef<typeof View>>(null);

  return (
    <View ref={ref} collapsable={false}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityState={{ expanded: active }}
        onPress={() => ref.current?.measureInWindow((x, y, width, height) => onPress({ x, y, width, height }))}
        className={`h-11 w-11 items-center justify-center rounded-pill ${active ? 'bg-brand-soft' : ''}`}
        style={({ pressed }) => (pressed ? { opacity: 0.6 } : undefined)}
      >
        <Ionicons name="ellipsis-vertical" size={20} color={active ? colors.brand : colors.textSecondary} />
      </Pressable>
    </View>
  );
}
