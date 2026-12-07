import { Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { SessionStatePill } from '@/components/appliances/SessionStatePill';
import { DiagnosisMoreButton } from '@/components/diagnosis/DiagnosisMoreButton';
import { PressableScale } from '@/components/home/motion';
import { colors, shadows } from '@/constants/theme';
import { getApplianceSessionCardText } from '@/lib/appliance-diagnoses';
import type { Rect } from '@/lib/diagnosis-deletion';
import type { DiagnosisSession } from '@/types/home';

interface Props {
  session: DiagnosisSession;
  onPress: (id: string) => void;
  /** History only: shows ⋮ in place of the chevron. */
  onMore?: (id: string, anchor: Rect) => void;
  menuOpen?: boolean;
}

/** One session of an appliance: status pill, last activity, symptom, error code. Opens its chat. */
export function ApplianceSessionCard({ session, onPress, onMore, menuOpen }: Props) {
  const text = getApplianceSessionCardText(session);

  // ⋮ is a sibling laid over the card's spacer, never nested inside the card press.
  return (
    <View>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={[text.title, text.label, text.meta, text.date].filter(Boolean).join(', ')}
        accessibilityHint="Opens this diagnosis chat"
        onPress={() => onPress(session.id)}
        className={`min-h-[76px] flex-row items-center rounded-card border border-border bg-surface py-3.5 pl-4 ${
          onMore ? 'gap-2 pr-2' : 'gap-3 pr-3.5'
        }`}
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
        {onMore ? <View className="w-11" /> : <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />}
      </PressableScale>
      {onMore ? (
        <View pointerEvents="box-none" className="absolute bottom-0 right-[9px] top-0 justify-center">
          <DiagnosisMoreButton
            accessibilityLabel={`More options for ${text.title}`}
            active={menuOpen}
            onPress={(anchor) => onMore(session.id, anchor)}
          />
        </View>
      ) : null}
    </View>
  );
}
