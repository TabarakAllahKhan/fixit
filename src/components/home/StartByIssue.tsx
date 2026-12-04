import type { ReactNode } from 'react';
import { Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { PressableScale } from '@/components/home/motion';
import { colors } from '@/constants/theme';
import { SYMPTOM_STARTERS, type SymptomStarterKey } from '@/lib/symptom-starters';

interface Props {
  onSelect: (starter: SymptomStarterKey) => void;
}

const FILL = { flex: 1 } as const;
const ICON_SIZE = 18;
const ARROW_SIZE = 18;

const CELLS: readonly { key: SymptomStarterKey; caption: string; icon: ReactNode }[] = [
  {
    key: 'no-power',
    caption: 'Power & fuse',
    icon: <Ionicons name="power" size={ICON_SIZE} color={colors.brand} />,
  },
  {
    key: 'error-code',
    caption: 'Display alert',
    icon: <Ionicons name="alert-circle-outline" size={ICON_SIZE} color={colors.brand} />,
  },
  {
    key: 'noise',
    caption: 'Motor & drum',
    icon: <MaterialCommunityIcons name="pulse" size={ICON_SIZE} color={colors.brand} />,
  },
  {
    key: 'temperature',
    caption: 'Temp & coil',
    icon: <MaterialCommunityIcons name="thermometer" size={ICON_SIZE} color={colors.brand} />,
  },
];

/**
 * Four symptom starters that apply to any electrical appliance, shown as one
 * divided 2×2 card (approved Penpot "Home — 06 Common issue grid"). Each opens
 * the manual intake with that starter typed into the (editable) symptom field.
 */
export function StartByIssue({ onSelect }: Props) {
  return (
    <View className="gap-3">
      <Text className="font-manrope-bold text-section-title text-primary">Start by common issue</Text>
      {/* The 1px gaps over `bg-border` draw the inner dividers. */}
      <View className="gap-px overflow-hidden rounded-card border border-border bg-border">
        {[CELLS.slice(0, 2), CELLS.slice(2)].map((row) => (
          <View key={row[0].key} className="flex-row gap-px">
            {row.map(({ key, caption, icon }) => (
              <PressableScale
                key={key}
                accessibilityRole="button"
                accessibilityLabel={SYMPTOM_STARTERS[key].label}
                accessibilityHint="Opens the details form with this issue filled in"
                onPress={() => onSelect(key)}
                containerStyle={FILL}
                className="min-h-[112px] flex-1 gap-3 bg-surface p-4"
                style={({ pressed }) => (pressed ? { backgroundColor: colors.brandSoft } : null)}
              >
                <View className="flex-row items-start justify-between">
                  <View className="h-8 w-8 items-center justify-center rounded border border-border bg-background">
                    {icon}
                  </View>
                  <MaterialCommunityIcons name="arrow-top-right" size={ARROW_SIZE} color={colors.textMuted} />
                </View>
                <View>
                  <Text className="font-manrope-bold text-body text-primary">{SYMPTOM_STARTERS[key].label}</Text>
                  <Text className="font-manrope text-caption text-secondary">{caption}</Text>
                </View>
              </PressableScale>
            ))}
          </View>
        ))}
      </View>
    </View>
  );
}
