import { Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { colors } from '@/constants/theme';

const WARNING = 'Stop using this appliance and keep it unplugged. A qualified technician should inspect it.';
const KEEP_CHATTING = 'You can keep chatting for safe next steps.';

/**
 * Persistent safety banner for a session whose backend verdict is
 * TECHNICIAN_REQUIRED (Penpot "Diagnosis Chat" 03 and 03b). While the session is
 * open the chat stays usable; the backend keeps enforcing its safety
 * restrictions. A closed session keeps the warning without the chat invitation.
 */
export function TechnicianRequiredBanner({ open }: { open: boolean }) {
  return (
    <View className="px-4 pb-1 pt-3">
      <View
        accessibilityRole="alert"
        accessibilityLabel={`Technician required. ${WARNING}`}
        className="flex-row items-start gap-3 rounded-card border border-error bg-error-soft px-4 py-3"
      >
        <Ionicons name="warning-outline" size={22} color={colors.errorStrong} />
        <View className="min-w-0 flex-1 gap-1">
          <Text className="font-manrope-bold text-card-title text-error-strong">Technician required</Text>
          <Text className="font-manrope-medium text-body-sm text-primary">{WARNING}</Text>
          {open ? <Text className="font-manrope-medium text-body-sm text-primary">{KEEP_CHATTING}</Text> : null}
        </View>
      </View>
    </View>
  );
}
