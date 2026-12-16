import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { ApplianceArtLoop } from '@/components/appliances/AnimatedApplianceArt';
import { monoFontFamily, SESSION_TONES } from '@/components/appliances/session-tones';
import { AppIconImage } from '@/components/auth/AppIconImage';
import { ApplianceArt, type ApplianceArtKind } from '@/components/auth/ApplianceArt';
import { AuthBackdrop } from '@/components/auth/AuthBackdrop';
import { AuthIcon } from '@/components/auth/AuthIcon';
import { Halo } from '@/components/home/Halo';
import { PressableScale } from '@/components/home/motion';
import { LottieIcon } from '@/components/profile/LottieIcon';
import { authColors, detailsShadows, homeBlueMotion, homeBlueShadows } from '@/constants/theme';
import { useLoopingValue } from '@/hooks/useLoopingValue';
import { SESSION_STATE_LABEL, type SessionStateKey } from '@/lib/appliance-diagnoses';

/**
 * The blue top of Appliance details (mockup `.b-top.ad-top`): back, title and
 * app icon, with the appliance hero below when there is one.
 */
export function DetailsHeader({ children }: { children?: ReactNode }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  return (
    <View className="overflow-hidden px-[24px] pb-[60px]" style={{ paddingTop: insets.top + 9 }}>
      <AuthBackdrop glowAt={0.1} glowX={0.85} glowRadius={[224, 154]} glowOpacity={0.5} midStop={0.45} fadeAt={1} />
      <View className="flex-row items-center gap-[10px] pt-[8px]">
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/appliances'))}
          className="h-[44px] w-[44px] items-center justify-center rounded-[14px] border border-notify-glass-border bg-notify-glass"
        >
          <AuthIcon name="back" color={authColors.onBrand} size={24} />
        </PressableScale>
        <Text
          accessibilityRole="header"
          numberOfLines={1}
          className="min-w-0 flex-1 font-manrope-bold text-[20px] leading-[27px] tracking-[-0.4px] text-on-brand"
        >
          Appliance
        </Text>
        <View
          className="h-[44px] w-[44px] items-center justify-center rounded-[14px] bg-auth-surface"
          style={homeBlueShadows.logoTile}
        >
          <AppIconImage size={36} radius={10} />
        </View>
      </View>
      {children}
    </View>
  );
}

interface HeroProps {
  kind: ApplianceArtKind;
  brand: string;
  modelNumber: string | null;
  /** Newest diagnosis's state; "none" without diagnoses; omitted when they did not load. */
  status?: SessionStateKey | 'none';
}

/** Big appliance picture, brand, model tag and the newest diagnosis's status. */
export function DetailsHero({ kind, brand, modelNumber, status }: HeroProps) {
  return (
    <View className="mt-[14px] items-center">
      <View className="h-[148px] w-[148px] items-center justify-center rounded-[40px] bg-details-art" style={detailsShadows.art}>
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <ApplianceArt kind={kind} size={128} />
          <ApplianceArtLoop kind={kind} size={128} />
        </View>
        {kind === 'washer' ? (
          // Centred on the door glass (50%, 58% of the tile).
          <View className="absolute left-[41px] top-[53px] h-[66px] w-[66px] overflow-hidden rounded-full">
            <LottieIcon name="washerSpin" size={66} />
          </View>
        ) : null}
        {kind === 'kettle' ? (
          <View className="absolute left-[30px] top-[-18px]">
            <LottieIcon name="steam" size={48} />
          </View>
        ) : null}
      </View>

      <Text
        accessibilityRole="header"
        numberOfLines={1}
        className="mt-[20px] font-manrope-bold text-[26px] leading-[36px] tracking-[-0.52px] text-on-brand"
      >
        {brand}
      </Text>

      {modelNumber ? (
        <View className="mt-[6px] h-[28px] max-w-full justify-center rounded-[9px] border border-details-tag-border bg-notify-glass px-[10px]">
          <Text
            numberOfLines={1}
            className="text-[12.5px] font-bold leading-[17px] tracking-[0.5px] text-on-brand"
            style={{ fontFamily: monoFontFamily }}
          >
            {modelNumber}
          </Text>
        </View>
      ) : (
        <Text className="mt-[6px] font-manrope-semibold text-[13px] leading-[18px] text-on-brand/85">
          No model number saved
        </Text>
      )}

      {status === 'none' ? (
        <View className="mt-[12px] h-[28px] justify-center rounded-full border border-details-tag-border bg-notify-glass px-[12px]">
          <Text className="font-manrope-bold text-[12px] leading-[16px] text-on-brand">No diagnoses yet</Text>
        </View>
      ) : status ? (
        <StatusPill state={status} />
      ) : null}
    </View>
  );
}

function StatusPill({ state }: { state: SessionStateKey }) {
  const tone = SESSION_TONES[state];
  return (
    <View className="mt-[12px] h-[28px] flex-row items-center gap-[6px] rounded-full bg-auth-surface px-[12px]">
      {state === 'progress' ? <BreathingMark /> : <View className="h-[7px] w-[7px] rounded-full" style={{ backgroundColor: tone.mark }} />}
      <Text className={`font-manrope-bold text-[12px] leading-[16px] ${tone.label}`}>{SESSION_STATE_LABEL[state]}</Text>
    </View>
  );
}

/** The approved breathing dot; only mounted for work in progress. */
function BreathingMark() {
  const progress = useLoopingValue({ half: homeBlueMotion.halo.half, rest: 0 });
  return (
    <View className="h-[7px] w-[7px] items-center justify-center">
      <Halo progress={progress} size={7} />
      <View className="h-[7px] w-[7px] rounded-full bg-auth-brand" />
    </View>
  );
}

/** The mockup's status-bar fade, so scrolled content never sits under the clock. */
export function StatusBarFade() {
  const insets = useSafeAreaInsets();
  return (
    <View pointerEvents="none" className="absolute left-[0px] right-[0px] top-[0px]" style={{ height: insets.top + 7 }}>
      <Svg width="100%" height="100%" style={StyleSheet.absoluteFill} preserveAspectRatio="none">
        <Defs>
          <LinearGradient id="detailsStatusFade" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0.75" stopColor={authColors.brandLight} stopOpacity={1} />
            <Stop offset="1" stopColor={authColors.brandLight} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#detailsStatusFade)" />
      </Svg>
    </View>
  );
}
