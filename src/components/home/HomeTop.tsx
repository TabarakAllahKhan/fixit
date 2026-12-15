import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Line } from 'react-native-svg';
import { AppIconImage } from '@/components/auth/AppIconImage';
import { AuthBackdrop } from '@/components/auth/AuthBackdrop';
import { Radar } from '@/components/auth/WelcomeHero';
import { Entrance, PressableScale } from '@/components/home/motion';
import { BellSolid } from '@/components/notifications/BellSolid';
import { authColors, homeBlueColors, homeBlueMotion, homeBlueShadows, authShadows } from '@/constants/theme';
import { formatBadgeCount } from '@/lib/notifications';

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
  /** Unread notifications; the bell shows this number when above zero. */
  unreadCount: number;
  onDiagnose: () => void;
  onOpenNotifications: () => void;
}

/**
 * Blue Home header (approved mockup `home-combined.html`): logo and bell, the
 * greeting and the diagnose dial. The dial opens the scan screen, which also
 * offers manual entry.
 */
export function HomeTop({ topInset, greeting, unreadCount, onDiagnose, onOpenNotifications }: Props) {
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
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              unreadCount > 0
                ? `Notifications, ${unreadCount} new`
                : 'Notifications'
            }
            onPress={onOpenNotifications}
            className="h-[44px] w-[44px] items-center justify-center"
            style={({ pressed }) => (pressed ? { opacity: 0.7 } : undefined)}
          >
            <BellSolid size={26} />
            {unreadCount > 0 ? (
              // The mockup's `.count-badge`: an 18dp red pill with a 2dp ring in the header blue.
              <View className="absolute right-[0px] top-[2px] min-w-[22px] items-center justify-center rounded-full bg-auth-brand p-[2px]">
                <View className="h-[18px] min-w-[18px] items-center justify-center rounded-full bg-notify-badge px-[5px]">
                  <Text className="font-manrope-bold text-[10.5px] leading-[14px] text-on-brand">
                    {formatBadgeCount(unreadCount)}
                  </Text>
                </View>
              </View>
            ) : null}
          </Pressable>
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
