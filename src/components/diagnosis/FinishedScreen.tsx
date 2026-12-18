import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { ApplianceArt, type ApplianceArtKind } from '@/components/auth/ApplianceArt';
import { AuthBackdrop } from '@/components/auth/AuthBackdrop';
import { AuthIcon } from '@/components/auth/AuthIcon';
import { Entrance, PressableScale } from '@/components/home/motion';
import { RecapStats } from '@/components/diagnosis/RecapStats';
import { LottieIcon } from '@/components/profile/LottieIcon';
import { authColors, authShadows, chatShadows, homeBlueColors, homeBlueShadows } from '@/constants/theme';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { RecapCounts } from '@/lib/diagnosis-chat-actions';

interface Props {
  /** "Washer", "Fridge"…; "Appliance" when the picture is only a guess. */
  kindLabel: string;
  artKind: ApplianceArtKind;
  brand: string;
  /** "WW90T534DAV · Error 4C", or empty. */
  meta: string;
  counts: RecapCounts;
  onClose: () => void;
  onHome: () => void;
  onViewConversation: () => void;
}

/**
 * "Fixed!" screen (mockup screen 5), shown when this visit's confirmation was
 * accepted by the backend. It covers the chat; "View conversation" returns to it.
 */
export function FinishedScreen({ kindLabel, artKind, brand, meta, counts, onClose, onHome, onViewConversation }: Props) {
  const insets = useSafeAreaInsets();

  return (
    <View accessibilityViewIsModal className="absolute inset-[0px] bg-auth-background">
      <View className="overflow-hidden px-[24px] pb-[72px] text-center" style={{ paddingTop: insets.top + 10 }}>
        <AuthBackdrop glowAt={0.4} midStop={0.45} fadeAt={1} glowRadius={[320, 240]} glowOpacity={0.35} glowColor={authColors.online} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close"
          onPress={onClose}
          className="h-[44px] w-[44px] items-center justify-center rounded-full border border-scan-glass-border bg-scan-glass"
          style={({ pressed }) => (pressed ? { opacity: 0.7 } : undefined)}
        >
          <AuthIcon name="back" size={24} color={authColors.onBrand} />
        </Pressable>
        <Entrance spec={{ delay: 0, duration: 400, offset: 8 }}>
          <View className="items-center">
            <View className="mt-[8px] h-[160px] w-[160px]">
              <View className="absolute inset-[0px]">
                <LottieIcon name="chatConfetti" size={160} loop={false} />
              </View>
              <View
                className="absolute inset-[40px] items-center justify-center rounded-full bg-auth-surface"
                style={chatShadows.finishCore}
              >
                <LottieIcon name="chatCheck" size={64} loop={false} />
              </View>
            </View>
            <Text
              accessibilityRole="header"
              className="mt-[4px] text-center font-manrope-bold text-[26px] leading-[32px] tracking-[-0.52px] text-on-brand"
            >
              {kindLabel} fixed!
            </Text>
            <Text className="mt-[6px] text-center font-manrope-medium text-[13.5px] leading-[19px] text-on-brand opacity-[0.92]">
              You confirmed the problem is solved,{'\n'}so this diagnosis is now closed.
            </Text>
          </View>
        </Entrance>
      </View>

      <View className="-mt-[40px] flex-1 rounded-t-[28px] bg-auth-background px-[20px] pt-[20px]" style={{ paddingBottom: Math.max(insets.bottom, 16) }}>
        <View className="rounded-[22px] bg-auth-surface p-[16px]" style={homeBlueShadows.card}>
          <View className="flex-row items-center gap-[10px]">
            <View className="h-[44px] w-[44px] items-center justify-center overflow-hidden rounded-[14px]">
              <Svg width={44} height={44} style={StyleSheet.absoluteFill}>
                <Defs>
                  <LinearGradient id="finTile" x1="0.281" y1="-0.102" x2="0.719" y2="1.102">
                    <Stop offset="0" stopColor={homeBlueColors.tileFrom} />
                    <Stop offset="1" stopColor={homeBlueColors.tileTo} />
                  </LinearGradient>
                </Defs>
                <Rect width={44} height={44} fill="url(#finTile)" />
              </Svg>
              <ApplianceArt kind={artKind} size={38} />
            </View>
            <View className="min-w-0 flex-1">
              <Text numberOfLines={1} className="font-manrope-bold text-[15px] leading-[20px] text-auth-text">
                {brand} {kindLabel.toLowerCase()}
              </Text>
              {meta ? (
                <Text numberOfLines={1} className="font-manrope-semibold text-[12px] leading-[16px] text-auth-text-muted">
                  {meta}
                </Text>
              ) : null}
            </View>
          </View>
          <View className="mt-[14px]">
            <RecapStats fixed counts={counts} />
          </View>
        </View>

        <View className="mt-[16px] gap-[8px]">
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel="Back to home"
            onPress={onHome}
            className="min-h-[52px] items-center justify-center rounded-[16px] bg-auth-brand"
            style={authShadows.cta}
          >
            <Text className="font-manrope-bold text-[15px] leading-[20px] text-on-brand">Back to home</Text>
          </PressableScale>
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel="View conversation"
            onPress={onViewConversation}
            className="min-h-[52px] items-center justify-center rounded-[16px] border-[1.5px] border-chat-field-border bg-auth-surface"
          >
            <Text className="font-manrope-bold text-[15px] leading-[20px] text-auth-brand">View conversation</Text>
          </PressableScale>
        </View>
      </View>
    </View>
  );
}

