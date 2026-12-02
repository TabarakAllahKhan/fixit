import { Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { PressableScale } from '@/components/home/motion';
import { colors, shadows } from '@/constants/theme';

interface Props {
  body?: string;
  onBack: () => void;
}

/** Deleted or foreign appliance (the backend answers both with the same 404). Penpot "06 Unavailable". */
export function ApplianceUnavailable({
  body = 'It may have been deleted. Its diagnoses are removed with it.',
  onBack,
}: Props) {
  return (
    <View className="flex-1 items-center justify-center gap-3 px-8 pb-24">
      <View className="h-[72px] w-[72px] items-center justify-center rounded-pill bg-brand-soft">
        <Ionicons name="cube-outline" size={34} color={colors.brand} />
      </View>
      <Text className="text-center font-manrope-bold text-hero-title text-primary" accessibilityRole="header">
        This appliance is no longer available
      </Text>
      <Text className="text-center font-manrope-medium text-body text-secondary">{body}</Text>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel="Back to appliances"
        onPress={onBack}
        containerStyle={{ marginTop: 12 }}
        className="h-[52px] min-w-[260px] items-center justify-center rounded-pill bg-brand px-6"
        style={shadows.cta}
      >
        <Text className="font-manrope-bold text-card-title text-on-brand">Back to appliances</Text>
      </PressableScale>
    </View>
  );
}
