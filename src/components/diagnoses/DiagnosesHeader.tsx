import type { ReactNode } from 'react';
import { Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AnimatedApplianceArt } from '@/components/appliances/AnimatedApplianceArt';
import { DetailsIcon } from '@/components/appliances/DetailsIcon';
import { monoFontFamily } from '@/components/appliances/session-tones';
import { AppIconImage } from '@/components/auth/AppIconImage';
import { AuthBackdrop } from '@/components/auth/AuthBackdrop';
import { PressableScale } from '@/components/home/motion';
import { authColors, authShadows, homeBlueShadows } from '@/constants/theme';
import { formatDiagnosisCount } from '@/lib/appliance-diagnoses';
import type { DiagnosisSpotlight } from '@/lib/diagnosis-overview';

const GLASS = 'h-[44px] w-[44px] items-center justify-center rounded-[14px] border border-notify-glass-border bg-notify-glass';

function LogoTile() {
  return (
    <View className="h-[44px] w-[44px] items-center justify-center rounded-[14px] bg-auth-surface" style={homeBlueShadows.logoTile}>
      <AppIconImage size={36} radius={10} />
    </View>
  );
}

interface Props {
  title: string;
  /** Opens or closes the search field. */
  onSearch: () => void;
  children?: ReactNode;
}

/** The blue top of the Diagnoses tab (mockup `.b-top`). */
export function DiagnosesHeader({ title, onSearch, children }: Props) {
  const insets = useSafeAreaInsets();

  return (
    <View className="overflow-hidden px-[24px] pb-[52px]" style={{ paddingTop: insets.top + 9 }}>
      <AuthBackdrop glowAt={0.1} glowX={0.85} glowRadius={[224, 154]} glowOpacity={0.5} midStop={0.45} fadeAt={1} />
      <View className="flex-row items-center gap-[10px] pt-[8px]">
        <LogoTile />
        <Text
          accessibilityRole="header"
          numberOfLines={1}
          className="min-w-0 flex-1 font-manrope-bold text-[24px] leading-[32px] tracking-[-0.48px] text-on-brand"
        >
          {title}
        </Text>
        <PressableScale accessibilityRole="button" accessibilityLabel="Search diagnoses" onPress={onSearch} className={GLASS}>
          <DetailsIcon name="search" color={authColors.onBrand} size={24} />
        </PressableScale>
      </View>
      {children}
    </View>
  );
}

/** The most recently active appliance (mockup `.spot`). */
export function SpotlightAppliance({ spotlight }: { spotlight: DiagnosisSpotlight }) {
  const { title, modelNumber, kind, total, fixed } = spotlight;

  return (
    <View
      accessible
      accessibilityLabel={[title, modelNumber, formatDiagnosisCount(total), `${fixed} fixed`].filter(Boolean).join(', ')}
      className="mt-[16px] flex-row items-center gap-[14px]"
    >
      <View className="h-[96px] w-[96px] items-center justify-center rounded-[26px] bg-details-art" style={authShadows.tile}>
        <AnimatedApplianceArt kind={kind} size={84} />
      </View>
      <View className="min-w-0 flex-1">
        <Text numberOfLines={2} className="font-manrope-bold text-[20px] leading-[26px] tracking-[-0.2px] text-on-brand">
          {title}
        </Text>
        {modelNumber ? (
          <Text
            numberOfLines={1}
            className="mt-[2px] text-[12.5px] font-bold leading-[17px] text-on-brand/90"
            style={{ fontFamily: monoFontFamily }}
          >
            {modelNumber}
          </Text>
        ) : null}
        <View className="mt-[10px] flex-row flex-wrap gap-[6px]">
          {[formatDiagnosisCount(total), `${fixed} fixed`].map((label) => (
            <View key={label} className="min-h-[28px] justify-center rounded-[10px] border border-notify-glass-border bg-notify-glass px-[10px]">
              <Text className="font-manrope-bold text-[11.5px] leading-[16px] text-on-brand">{label}</Text>
            </View>
          ))}
        </View>
      </View>
    </View>
  );
}
