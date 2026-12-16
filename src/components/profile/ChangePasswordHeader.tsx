import { Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppIconImage } from '@/components/auth/AppIconImage';
import { AuthBackdrop } from '@/components/auth/AuthBackdrop';
import { AuthIcon } from '@/components/auth/AuthIcon';
import { Entrance, PressableScale } from '@/components/home/motion';
import { LottieIcon } from '@/components/profile/LottieIcon';
import { authColors, profileBlueMotion, profileBlueShadows } from '@/constants/theme';
import type { PasswordDensity } from '@/lib/password-layout';

interface Props {
  username: string | undefined;
  density: PasswordDensity;
  onBack: () => void;
}

/**
 * Blue Shield header (mockup `password.html`, `.pb-top`): back, title and app
 * icon, then the padlock inside the profile ring. Short screens and the open
 * keyboard get a smaller ring, or only the top bar.
 */
export function ChangePasswordHeader({ username, density, onBack }: Props) {
  const insets = useSafeAreaInsets();
  const motion = profileBlueMotion.entrance;
  const small = density === 'medium';
  const ring = density === 'full' || small;
  const size = small ? 96 : 136;

  return (
    <View
      className={`overflow-hidden px-[24px] ${ring ? (small ? 'pb-[52px]' : 'pb-[64px]') : 'pb-[44px]'}`}
      style={{ paddingTop: insets.top + 2 }}
    >
      <AuthBackdrop glowAt={0.6} midStop={0.45} fadeAt={0.9} glowRadius={[300, 220]} />

      <View className="mt-[8px] h-[44px] flex-row items-center gap-[10px]">
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={onBack}
          className="h-[44px] w-[44px] items-center justify-center rounded-[14px] border border-notify-glass-border bg-notify-glass"
        >
          <AuthIcon name="back" color={authColors.onBrand} size={24} />
        </PressableScale>
        <Text
          accessibilityRole={ring ? undefined : 'header'}
          numberOfLines={1}
          className="min-w-0 flex-1 font-manrope-bold text-[19px] leading-[26px] text-on-brand"
        >
          {ring ? 'Security' : 'Change password'}
        </Text>
        <View
          className="h-[44px] w-[44px] items-center justify-center rounded-[14px] bg-auth-surface"
          style={profileBlueShadows.badge}
        >
          <AppIconImage size={36} radius={10} />
        </View>
      </View>

      {ring ? (
        <>
          <Entrance spec={motion.avatar}>
            <View className="mt-[12px] items-center justify-center self-center" style={{ width: size, height: size }}>
              <View className="absolute inset-[0px]">
                <LottieIcon name="avatarRing" size={size} />
              </View>
              <View
                className={`items-center justify-center rounded-full bg-auth-surface ${
                  small ? 'h-[60px] w-[60px]' : 'h-[84px] w-[84px]'
                }`}
                style={profileBlueShadows.avatar}
              >
                <LottieIcon name="lock" size={small ? 46 : 64} />
              </View>
            </View>
          </Entrance>
          <Entrance spec={motion.identity}>
            <Text
              accessibilityRole="header"
              className="mt-[8px] text-center font-manrope-bold text-[22px] leading-[30px] tracking-[-0.44px] text-on-brand"
            >
              Change password
            </Text>
            {username ? (
              <Text
                numberOfLines={1}
                className="mt-[4px] text-center font-manrope-medium text-[13px] leading-[18px] text-on-brand"
              >
                {`Signed in as ${username}`}
              </Text>
            ) : null}
          </Entrance>
        </>
      ) : null}
    </View>
  );
}
