import { Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { PressableScale } from '@/components/home/motion';
import { colors, shadows } from '@/constants/theme';
import { getDiagnosisCardText } from '@/lib/home-presentation';
import type { DiagnosisSummary } from '@/types/home';

interface Props {
  item: DiagnosisSummary;
  onPress: (id: string) => void;
}

/** One diagnosis as its own card (title, status pill, details); tapping opens its chat. */
export function DiagnosisHistoryCard({ item, onPress }: Props) {
  const text = getDiagnosisCardText(item);
  const open = item.status === 'OPEN';
  const meta = [text.meta, text.date].filter(Boolean).join(' · ');

  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={[text.title, text.status, text.meta, text.date].filter(Boolean).join(', ')}
      accessibilityHint="Opens this diagnosis chat"
      onPress={() => onPress(item.id)}
      className="min-h-[76px] flex-row items-center gap-3 rounded-card border border-border bg-surface px-4 py-3.5"
      style={({ pressed }) =>
        pressed ? { backgroundColor: colors.surfaceAlt, borderColor: colors.brand } : shadows.card
      }
    >
      <View className="min-w-0 flex-1 gap-2">
        <Text className="font-manrope-bold text-body text-primary" numberOfLines={1}>
          {text.title}
        </Text>
        <View className="flex-row items-center gap-2">
          <View className={`shrink-0 rounded-pill px-2 py-1 ${open ? 'bg-accent' : 'bg-brand-soft'}`}>
            <Text
              className={`font-manrope-bold text-status ${open ? 'text-primary' : 'text-brand'}`}
              numberOfLines={1}
            >
              {text.status}
            </Text>
          </View>
          {meta ? (
            <Text className="min-w-0 flex-1 font-manrope text-caption text-secondary" numberOfLines={1}>
              {meta}
            </Text>
          ) : null}
        </View>
      </View>
      <Ionicons name="arrow-forward" size={18} color={colors.textSecondary} />
    </PressableScale>
  );
}
