import { useState } from 'react';
import { Text, View } from 'react-native';
import { AnimatedApplianceArt } from '@/components/appliances/AnimatedApplianceArt';
import { SESSION_TONES } from '@/components/appliances/session-tones';
import { AuthIcon } from '@/components/auth/AuthIcon';
import { PressableScale } from '@/components/home/motion';
import { authColors, detailsShadows, homeBlueShadows } from '@/constants/theme';
import { getApplianceCardText } from '@/lib/appliance-card';
import { getApplianceStatusLabel, type ApplianceOverview } from '@/lib/appliance-overview';

interface Props {
  item: ApplianceOverview;
  /** False while the diagnoses are unknown; no status is claimed then. */
  known: boolean;
  onPress: () => void;
}

/** One illustrated card of the two-column grid (mockup `.dev`). */
export function ApplianceGridCard({ item, known, onPress }: Props) {
  const [pressed, setPressed] = useState(false);
  const { appliance, status, kind } = item;
  const { title, detail } = getApplianceCardText(appliance);
  const statusLabel = known ? getApplianceStatusLabel(status) : 'Details';
  const active = known && status === 'progress';
  const tone = !known || status === 'none' ? 'text-auth-text-muted' : SESSION_TONES[status].label;

  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${detail}${known ? `, ${statusLabel}` : ''}`}
      onPress={onPress}
      // The brand outline shows only while the card is being pressed.
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      // Both cards of a row take the taller one's height.
      containerStyle={{ flex: 1 }}
      className="min-h-[200px] flex-1 rounded-[24px] bg-auth-surface p-[16px]"
      style={pressed ? detailsShadows.current : homeBlueShadows.card}
    >
      <Text numberOfLines={2} className={`font-manrope-bold text-[15px] leading-[19px] text-auth-text ${active ? 'pr-[24px]' : ''}`}>
        {title}
      </Text>
      <Text numberOfLines={2}className="mt-[2px] font-manrope-semibold text-[12px] leading-[16px] text-auth-text-muted">
        {detail}
      </Text>

      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        className="my-[4px] flex-1 items-center justify-center"
      >
        <AnimatedApplianceArt kind={kind} size={84} />
      </View>

      <View className="h-[36px] flex-row items-center justify-between gap-[4px] rounded-[12px] bg-auth-background pl-[10px] pr-[4px]">
        <Text
          numberOfLines={1}
          // Shrinks on narrow cards or large system fonts instead of cutting the word off.
          adjustsFontSizeToFit
          minimumFontScale={0.7}
          className={`min-w-0 flex-1 font-manrope-bold text-[12px] leading-[16px] ${tone}`}>
          {/* The card is narrow; the full label stays in the accessibility label. */}
          {known && status === 'technician' ? 'Technician' : statusLabel}
        </Text>
        <View className="h-[28px] w-[28px] items-center justify-center rounded-[9px] bg-auth-brand">
          <AuthIcon name="arrow" color={authColors.onBrand} size={16} />
        </View>
      </View>

      {active ? (
        <View className="absolute right-[12px] top-[12px] h-[24px] w-[24px] items-center justify-center rounded-full bg-auth-brand-soft">
          <View className="h-[8px] w-[8px] rounded-full bg-auth-brand" />
        </View>
      ) : null}
    </PressableScale>
  );
}
