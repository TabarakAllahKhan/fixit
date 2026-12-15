import { StyleSheet, Text, View } from 'react-native';
import Svg, { Line, Path } from 'react-native-svg';
import { AppIconImage } from '@/components/auth/AppIconImage';
import { AuthBackdrop } from '@/components/auth/AuthBackdrop';
import { Radar } from '@/components/auth/WelcomeHero';
import { Entrance, PressableScale } from '@/components/home/motion';
import { authColors, homeBlueColors, homeBlueMotion, homeBlueShadows, authShadows } from '@/constants/theme';

const DIAL = 280;
/** Eight tick marks around the dial (mockup `.ticks`). */
const TICKS = [
  [140, 6, 140, 16],
  [140, 264, 140, 274],
  [6, 140, 16, 140],
  [264, 140, 274, 140],
  [45, 45, 52, 52],
  [235, 45, 228, 52],
  [45, 235, 52, 228],
  [235, 235, 228, 228],
] as const;

interface Props {
  /** Space for the status bar and notch. */
  topInset: number;
  greeting: string;
  onDiagnose: () => void;
}

/**
 * Blue Home header (approved mockup `home-combined.html`): logo and bell, the
 * greeting and the diagnose dial. The dial opens the scan screen, which also
 * offers manual entry.
 */
export function HomeTop({ topInset, greeting, onDiagnose }: Props) {
  return (
    <View className="overflow-hidden px-[24px] pb-[64px]" style={{ paddingTop: topInset }}>
      <AuthBackdrop glowAt={0.62} midStop={0.4} fadeAt={0.85} />

      <Entrance spec={homeBlueMotion.entrance.bar}>
        <View className="flex-row items-center gap-[8px] pt-[8px]">
          <View
            className="h-[44px] w-[44px] items-center justify-center rounded-[14px] bg-auth-surface"
            style={homeBlueShadows.logoTile}
          >
            <AppIconImage size={36} radius={7} />
          </View>
          <Text className="flex-1 font-manrope-bold text-[20px] leading-[27px] tracking-[-0.4px] text-on-brand">Fixit</Text>
          <View
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            className="h-[44px] w-[44px] items-center justify-center"
          >
            <BellSolid />
          </View>
        </View>
      </Entrance>

      <Entrance spec={homeBlueMotion.entrance.greeting}>
        <View className="mt-[24px]">
          <Text className="font-manrope-semibold text-[14px] leading-[19px] text-on-brand/85">{greeting}</Text>
          <Text
            accessibilityRole="header"
            className="mt-[4px] font-manrope-bold text-[28px] leading-[38px] tracking-[-0.56px] text-on-brand"
          >
            Let’s find the fault.
          </Text>
        </View>
      </Entrance>

      <Entrance spec={homeBlueMotion.entrance.dial}>
        <View className="mt-[8px] h-[280px] w-[280px] self-center">
          <Svg width={DIAL} height={DIAL} viewBox="0 0 280 280" style={StyleSheet.absoluteFill} pointerEvents="none">
            {TICKS.map(([x1, y1, x2, y2]) => (
              <Line
                key={`${x1}-${y1}`}
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke={authColors.onBrand}
                strokeOpacity={homeBlueColors.tickOpacity}
                strokeWidth={1}
                strokeLinecap="round"
              />
            ))}
          </Svg>
          <Radar dashed={false} />
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel="Start a diagnosis"
            accessibilityHint="Opens the sticker scanner, where you can also type the details"
            onPress={onDiagnose}
            containerStyle={{ position: 'absolute', left: 72, top: 72, width: 136, height: 136 }}
            className="h-[136px] w-[136px] items-center justify-center gap-[4px] rounded-full bg-auth-surface"
            style={authShadows.dialCore}
          >
            <View className="rounded-[10px]" style={homeBlueShadows.dialIcon}>
              <AppIconImage size={48} radius={10} />
            </View>
            <Text className="font-manrope-bold text-[15px] leading-[20px] text-auth-text">Diagnose</Text>
          </PressableScale>
        </View>
      </Entrance>
    </View>
  );
}

/** The mockup's solid white bell (`#i-bell-solid`), 26dp. */
function BellSolid() {
  return (
    <Svg width={26} height={26} viewBox="0 0 24 24">
      <Path
        fill={authColors.onBrand}
        d="M12 2.6a1.5 1.5 0 0 1 1.5 1.5v.5a5.6 5.6 0 0 1 4.1 5.4v3.6l1.8 2.7a1 1 0 0 1-.8 1.6H5.4a1 1 0 0 1-.8-1.6l1.8-2.7V10a5.6 5.6 0 0 1 4.1-5.4v-.5A1.5 1.5 0 0 1 12 2.6Z"
      />
      <Path fill={authColors.onBrand} d="M9.3 19.4h5.4a2.7 2.7 0 0 1-5.4 0Z" />
    </Svg>
  );
}
