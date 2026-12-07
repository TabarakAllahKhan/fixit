import { Text, View } from 'react-native';
import { DiagnosisMoreButton } from '@/components/diagnosis/DiagnosisMoreButton';
import { PressableScale } from '@/components/home/motion';
import { colors, shadows } from '@/constants/theme';
import type { Rect } from '@/lib/diagnosis-deletion';
import { getDiagnosisCardText } from '@/lib/home-presentation';
import type { DiagnosisSummary } from '@/types/home';

interface Props {
  item: DiagnosisSummary;
  onPress: (id: string) => void;
  onMore: (id: string, anchor: Rect) => void;
  menuOpen?: boolean;
}

/** One diagnosis as its own card (title, status pill, details); tapping opens its chat, ⋮ offers delete. */
export function DiagnosisHistoryCard({ item, onPress, onMore, menuOpen }: Props) {
  const text = getDiagnosisCardText(item);
  const open = item.status === 'OPEN';
  const meta = [text.meta, text.date].filter(Boolean).join(' · ');

  // ⋮ is a sibling laid over the card's spacer, never nested inside the card press.
  return (
    <View>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={[text.title, text.status, text.meta, text.date].filter(Boolean).join(', ')}
        accessibilityHint="Opens this diagnosis chat"
        onPress={() => onPress(item.id)}
        className="min-h-[76px] flex-row items-center gap-2 rounded-card border border-border bg-surface py-3.5 pl-4 pr-2"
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
        <View className="w-11" />
      </PressableScale>
      <View pointerEvents="box-none" className="absolute bottom-0 right-[9px] top-0 justify-center">
        <DiagnosisMoreButton
          accessibilityLabel={`More options for ${text.title}`}
          active={menuOpen}
          onPress={(anchor) => onMore(item.id, anchor)}
        />
      </View>
    </View>
  );
}
