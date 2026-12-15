import { useCallback, useState } from 'react';
import { ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AuthBackdrop } from '@/components/auth/AuthBackdrop';
import { FocusedStatusBar } from '@/components/auth/FocusedStatusBar';
import { WelcomeHero } from '@/components/auth/WelcomeHero';
import { authBlueMotion } from '@/constants/theme';

/** True once the splash has played, so sign-out or a lost session goes straight to Log in. */
let splashPlayed = false;

/**
 * Signed-out entry (approved mockup `auth-combined.html`, screen 1, without the
 * description and action bar). It acts as the splash screen: it shows for a
 * moment, then replaces itself with Log in. Signed-in users never see it.
 */
export default function WelcomeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const [skip] = useState(() => splashPlayed);
  // 1 on phones about 750dp and taller; smaller dial below that.
  const dialScale = Math.min(1, Math.max(0.7, (height - 440) / 312));

  useFocusEffect(
    useCallback(() => {
      const timer = setTimeout(
        () => {
          splashPlayed = true;
          router.replace('/login');
        },
        skip ? 0 : authBlueMotion.splash.duration,
      );
      return () => clearTimeout(timer);
    }, [router, skip]),
  );

  return (
    <View className="flex-1 overflow-hidden bg-auth-brand">
      <FocusedStatusBar />
      <AuthBackdrop />
      {skip ? null : (
        <ScrollView
          className="flex-1"
          contentContainerClassName="grow"
          contentContainerStyle={{ paddingTop: insets.top + 10, paddingBottom: Math.max(40, insets.bottom + 6) }}
          scrollEnabled={false}
          showsVerticalScrollIndicator={false}
        >
          <View className="w-full max-w-[440px] grow self-center">
            <Text className="text-center font-manrope-bold text-[18px] leading-[24px] tracking-[-0.18px] text-on-brand">
              Fix-It
            </Text>

            <View className="grow justify-center">
              <WelcomeHero scale={dialScale} />

              <View className="mt-[4px] items-center px-[28px]">
                <View className="h-[34px] flex-row items-center gap-[8px] rounded-[12px] border border-auth-surface/30 bg-auth-surface/15 px-[14px]">
                  <View className="h-[14px] w-[14px] items-center justify-center rounded-full bg-auth-online/25">
                    <View className="h-[8px] w-[8px] rounded-full bg-auth-online" />
                  </View>
                  <Text className="font-manrope-bold text-[12.5px] text-on-brand">AI appliance assistant</Text>
                </View>
                <Text
                  accessibilityRole="header"
                  className="mt-[16px] text-center font-manrope-bold text-[28px] leading-[33px] tracking-[-0.56px] text-on-brand"
                >
                  {"Appliance problems?\nLet's figure them out."}
                </Text>
              </View>
            </View>
          </View>
        </ScrollView>
      )}
    </View>
  );
}
