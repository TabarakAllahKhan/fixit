import { Pressable, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { HomeMessageCard } from '@/components/home/HomeMessageCard';
import { DiagnosisHistoryCard } from '@/components/home/DiagnosisHistoryCard';
import { Entrance } from '@/components/home/motion';
import { colors, homeMotion, shadows } from '@/constants/theme';
import type { HomeSection } from '@/hooks/useHomeData';
import type { Rect } from '@/lib/diagnosis-deletion';
import { PAST_DIAGNOSES_LIMIT } from '@/lib/past-diagnoses';
import type { DiagnosisSummary } from '@/types/home';

interface Props {
  /** Loading and error state of the diagnosis list (shared with the Active card). */
  section: HomeSection<DiagnosisSummary>;
  /** Previous diagnoses only: the active session is excluded by the caller. */
  items: DiagnosisSummary[];
  onSelect: (id: string) => void;
  onSeeAll: () => void;
  onRetry: () => void;
  onMore: (id: string, anchor: Rect) => void;
  /** Session whose ⋮ menu is open. */
  menuId?: string | null;
}

const SKELETON_ROWS = Array.from({ length: PAST_DIAGNOSES_LIMIT }, (_, index) => index);

/** Up to two previous diagnoses; "See all" opens the Diagnoses tab. */
export function PastDiagnosisSection({ section, items, onSelect, onSeeAll, onRetry, onMore, menuId }: Props) {
  return (
    <View className="gap-2">
      <View className="min-h-11 flex-row items-center justify-between">
        <Text className="font-manrope-bold text-section-title text-primary">Past diagnoses</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="See all diagnoses"
          onPress={onSeeAll}
          hitSlop={8}
          className="min-h-11 min-w-11 items-end justify-center pl-4"
          style={({ pressed }) => (pressed ? { opacity: 0.6 } : undefined)}
        >
          <Text className="font-manrope-semibold text-body-sm text-brand">See all</Text>
        </Pressable>
      </View>

      {section.loading && (
        <View accessibilityRole="progressbar" accessibilityLabel="Loading past diagnoses" className="gap-3">
          {SKELETON_ROWS.map((index) => (
            <View
              key={index}
              className="min-h-[76px] justify-center gap-2 rounded-card border border-border bg-surface px-4 py-3.5"
              style={shadows.card}
            >
              <View className="h-3 w-3/4 rounded bg-border" />
              <View className="h-2.5 w-1/2 rounded bg-border" />
            </View>
          ))}
        </View>
      )}

      {!section.loading && section.error && (
        <HomeMessageCard
          title="Couldn’t load your history"
          body={section.error}
          clampBody
          action={{
            label: 'Retry',
            accessibilityLabel: 'Retry diagnosis history',
            onPress: onRetry,
            variant: 'link',
          }}
        />
      )}

      {!section.loading && !section.error && items.length === 0 && (
        <HomeMessageCard
          title="No past diagnoses yet"
          body="Finished diagnoses will be listed here."
          icon={<Ionicons name="time-outline" size={20} color={colors.brand} />}
        />
      )}

      {!section.loading && !section.error && items.length > 0 && (
        <View className="gap-3">
          {items.map((item) => (
            <Entrance key={item.id} spec={homeMotion.cardReveal}>
              <DiagnosisHistoryCard item={item} onPress={onSelect} onMore={onMore} menuOpen={menuId === item.id} />
            </Entrance>
          ))}
        </View>
      )}
    </View>
  );
}
