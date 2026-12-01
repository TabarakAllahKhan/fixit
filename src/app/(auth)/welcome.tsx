import { ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from '@/components/auth/AnimatedView';
import { SoftGlow } from '@/components/auth/SoftGlow';
import { WelcomeActions } from '@/components/auth/WelcomeActions';
import { WelcomeHero } from '@/components/auth/WelcomeHero';
import { colors } from '@/constants/theme';

/** Below this window height the hero and spacing tighten (360 × 640, 375 × 667). */
const SHORT_VIEWPORT = 720;

/**
 * Signed-out landing screen (approved Penpot "Auth — 01 Welcome"). The action
 * bar opens the shared auth form with the chosen tab active.
 */
export default function WelcomeScreen() {
  const router = useRouter();
  const { height } = useWindowDimensions();
  const short = height < SHORT_VIEWPORT;

  return (
    <View className="flex-1 overflow-hidden bg-background">
      <SoftGlow size={376} color={colors.brandSoft} className="-bottom-[88px] -left-[168px]" />
      <SoftGlow size={160} color={colors.accentSoft} className="-right-[57px] -top-[88px]" />
      <SafeAreaView edges={['top', 'bottom', 'left', 'right']} className="flex-1">
        <ScrollView
          className="flex-1"
          contentContainerClassName={`grow justify-between gap-[32px] px-[24px] ${short ? 'pb-[24px] pt-[24px]' : 'pb-[40px] pt-[64px]'}`}
          bounces={false}
          showsVerticalScrollIndicator={false}
        >
          <View className={`w-full max-w-[440px] items-center self-center ${short ? 'gap-[24px]' : 'gap-[40px]'}`}>
            <WelcomeHero short={short} />
            <View className="w-full items-center gap-[16px]">
              <Text
                accessibilityRole="header"
                className={`text-center font-manrope-bold text-primary ${short ? 'text-title-compact' : 'text-headline'}`}
              >
                {"Appliance problems?\nLet's figure them out."}
              </Text>
              <Text className="text-center font-manrope text-body-lg text-secondary">
                Diagnose household appliances with AI.
              </Text>
            </View>
          </View>

          <View className="w-full max-w-[440px] self-center">
            <WelcomeActions onSignUp={() => router.push('/signup')} onLogIn={() => router.push('/login')} />
          </View>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}
