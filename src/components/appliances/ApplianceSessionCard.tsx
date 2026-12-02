import { Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { SessionStatePill } from '@/components/appliances/SessionStatePill';
import { PressableScale } from '@/components/home/motion';
import { colors, shadows } from '@/constants/theme';
import { getApplianceSessionCardText } from '@/lib/appliance-diagnoses';
import type { DiagnosisSession } from '@/types/home';

interface Props {
  session: DiagnosisSession;
  onPress: (id: string) => void;
}

/** One session of an appliance: status pill, last activity, symptom, error code. Opens its chat. */
export function ApplianceSessionCard({ session, onPress }: Props) {
  const text = getApplianceSessionCardText(session);

  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={[text.title, text.label, text.meta, text.date].filter(Boolean).join(', ')}
      accessibilityHint="Opens this diagnosis chat"
      onPress={() => onPress(session.id)}
      className="min-h-[76px] flex-row items-center gap-3 rounded-card border border-border bg-surface py-3.5 pl-4 pr-3.5"
      style={({ pressed }) =>
        pressed ? { backgroundColor: colors.surfaceAlt, borderColor: colors.brand } : shadows.card
      }
    >
      <View className="min-w-0 flex-1 gap-2">
        <View className="flex-row items-center justify-between gap-2">
          <SessionStatePill state={text.state} />
          {text.date ? <Text className="font-manrope-semibold text-caption text-secondary">{text.date}</Text> : null}
        </View>
        <Text className="font-manrope-bold text-card-title text-primary" numberOfLines={2}>
          {text.title}
        </Text>
        {text.meta ? <Text className="font-manrope-medium text-body-sm text-secondary">{text.meta}</Text> : null}
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
    </PressableScale>
  );
}
