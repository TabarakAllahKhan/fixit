import type { ReactNode } from 'react';
import { Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { PressableScale } from '@/components/home/motion';
import { colors } from '@/constants/theme';
import type { ProfileStats } from '@/hooks/useProfileStats';

interface CardProps {
  label: string;
  count: number | null;
  icon: ReactNode;
  onPress: () => void;
}

function StatCard({ label, count, icon, onPress }: CardProps) {
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${count ?? 'not available'}`}
      onPress={onPress}
      containerStyle={{ flex: 1, minWidth: 0 }}
      className="min-h-[104px] gap-0.5 rounded-card border border-border bg-surface p-4"
    >
      <View className="h-6 flex-row items-center justify-between">
        {icon}
        <Ionicons name="chevron-forward" size={16} color={colors.textSecondary} />
      </View>
      <Text className={`font-manrope-bold text-title-compact ${count === null ? 'text-secondary' : 'text-primary'}`}>
        {count ?? '—'}
      </Text>
      <Text className="font-manrope-medium text-caption text-secondary">{label}</Text>
    </PressableScale>
  );
}

interface Props {
  stats: ProfileStats;
  onAppliances: () => void;
  onDiagnoses: () => void;
}

export function ActivityStrip({ stats, onAppliances, onDiagnoses }: Props) {
  return (
    <View className="flex-row gap-4">
      <StatCard
        label="Saved appliances"
        count={stats.appliances}
        icon={<MaterialCommunityIcons name="washing-machine" size={22} color={colors.brand} />}
        onPress={onAppliances}
      />
      <StatCard
        label="Total diagnoses"
        count={stats.diagnoses}
        icon={<Ionicons name="chatbubble-outline" size={22} color={colors.brand} />}
        onPress={onDiagnoses}
      />
    </View>
  );
}
