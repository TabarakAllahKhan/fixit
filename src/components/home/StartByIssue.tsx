import type { ReactNode } from 'react';
import { Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { PressableScale } from '@/components/home/motion';
import { colors, shadows } from '@/constants/theme';
import { SYMPTOM_STARTERS, type SymptomStarterKey } from '@/lib/symptom-starters';

interface Props {
  onSelect: (starter: SymptomStarterKey) => void;
}

const FILL = { flex: 1 } as const;
const ICON_SIZE = 20;

const CHIPS: readonly { key: SymptomStarterKey; icon: ReactNode }[] = [
  { key: 'no-power', icon: <Ionicons name="power" size={ICON_SIZE} color={colors.brand} /> },
  { key: 'error-code', icon: <Ionicons name="alert-circle-outline" size={ICON_SIZE} color={colors.brand} /> },
  { key: 'noise', icon: <MaterialCommunityIcons name="waveform" size={ICON_SIZE} color={colors.brand} /> },
  { key: 'temperature', icon: <MaterialCommunityIcons name="thermometer" size={ICON_SIZE} color={colors.brand} /> },
];

/**
 * Four symptom starters that apply to any electrical appliance. Each opens the
 * manual intake with that starter typed into the (editable) symptom field.
 */
export function StartByIssue({ onSelect }: Props) {
  return (
    <View className="gap-3">
      <Text className="font-manrope-bold text-section-title text-primary">Start by common issue</Text>
      {[CHIPS.slice(0, 2), CHIPS.slice(2)].map((row) => (
        <View key={row[0].key} className="flex-row gap-3">
          {row.map(({ key, icon }) => (
            <PressableScale
              key={key}
              accessibilityRole="button"
              accessibilityLabel={SYMPTOM_STARTERS[key].label}
              accessibilityHint="Opens the details form with this issue filled in"
              onPress={() => onSelect(key)}
              containerStyle={FILL}
              className="min-h-[62px] flex-1 flex-row items-center gap-2.5 rounded-card border border-border bg-surface px-3 py-3"
              style={({ pressed }) =>
                pressed ? { backgroundColor: colors.brandSoft, borderColor: colors.brand } : shadows.card
              }
            >
              <View className="h-9 w-9 items-center justify-center rounded-xl bg-brand-soft">{icon}</View>
              <Text className="min-w-0 flex-1 font-manrope-bold text-body leading-[18px] text-primary" numberOfLines={2}>
                {SYMPTOM_STARTERS[key].label}
              </Text>
            </PressableScale>
          ))}
        </View>
      ))}
    </View>
  );
}
