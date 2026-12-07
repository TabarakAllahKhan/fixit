import { Text, View } from 'react-native';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { PressableScale } from '@/components/home/motion';
import { colors } from '@/constants/theme';

/** Penpot "Delete — 10": the open session no longer exists. No retry. */
export function DiagnosisUnavailable({ onBack }: { onBack: () => void }) {
  return (
    <View className="flex-1 items-center justify-center gap-4 px-8 pb-24">
      <View className="h-16 w-16 items-center justify-center rounded-pill bg-brand-soft">
        <MaterialCommunityIcons name="file-remove-outline" size={28} color={colors.brand} />
      </View>
      <Text accessibilityRole="header" className="text-center font-manrope-bold text-section-title text-primary">
        This diagnosis is no longer available
      </Text>
      <Text className="text-center font-manrope-medium text-body text-secondary">
        It may have been deleted. You can pick another one from your diagnoses.
      </Text>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel="Back to diagnoses"
        onPress={onBack}
        containerStyle={{ alignSelf: 'stretch' }}
        className="h-[52px] items-center justify-center rounded-pill bg-brand"
      >
        <Text className="font-manrope-bold text-card-title text-on-brand">Back to diagnoses</Text>
      </PressableScale>
    </View>
  );
}
