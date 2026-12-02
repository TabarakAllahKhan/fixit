import { Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { colors } from '@/constants/theme';

/**
 * Persistent safety banner for a session whose backend verdict is
 * TECHNICIAN_REQUIRED (Penpot "Chat — 08"). The chat stays usable: the backend
 * keeps enforcing its safety restrictions on every further message.
 */
export function TechnicianRequiredBanner() {
  return (
    <View
      accessibilityRole="alert"
      accessibilityLabel="Technician required. Stop using this appliance and keep it unplugged. A qualified technician should inspect it."
      className="mx-6 mt-2 flex-row items-start gap-3 rounded-card border border-error bg-error-soft p-4"
    >
      <Ionicons name="warning-outline" size={22} color={colors.errorStrong} />
      <View className="min-w-0 flex-1 gap-1">
        <Text className="font-manrope-bold text-card-title text-error-strong">Technician required</Text>
        <Text className="font-manrope-medium text-body-sm text-primary">
          Stop using this appliance and keep it unplugged. A qualified technician should inspect it. You can keep
          chatting for safe next steps.
        </Text>
      </View>
    </View>
  );
}
