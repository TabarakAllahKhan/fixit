import { Text, View } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import { AuthLogoAnimation } from '@/components/auth/AuthLogoAnimation';
import { emptyMotion } from '@/constants/theme';
import { useLoopingValue } from '@/hooks/useLoopingValue';

const LOGO_SIZE = 68;

/*
 * Saved Appliances empty state (Penpot "Appliances — 02 Saved list empty"): the blinking
 * Visor logo floats gently above the message, centred in the free space. The float is a
 * focus-only UI-thread loop (rests at 0 under reduced motion); the blink is the logo's own.
 */
export function ApplianceEmptyState() {
  const float = useLoopingValue({ half: emptyMotion.float.half, rest: 0 });
  const floatStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: -emptyMotion.float.distance * float.value }],
  }));

  return (
    <View className="flex-1 items-center justify-center gap-4" accessibilityRole="summary">
      <Animated.View style={floatStyle}>
        <AuthLogoAnimation size={LOGO_SIZE} />
      </Animated.View>
      <View className="items-center gap-1 self-stretch">
        <Text className="text-center font-manrope-bold text-card-title text-heading">No appliances saved yet</Text>
        <Text className="text-center font-manrope-medium text-body-sm text-secondary">
          Once you save an appliance, it will appear here so diagnoses can start with the right details.
        </Text>
      </View>
    </View>
  );
}
