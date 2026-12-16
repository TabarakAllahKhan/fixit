import { Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AuthBackdrop } from '@/components/auth/AuthBackdrop';
import { Entrance, PressableScale } from '@/components/home/motion';
import { LottieIcon } from '@/components/profile/LottieIcon';
import { ProfileAvatar } from '@/components/profile/ProfileAvatar';
import { ProfileIcon } from '@/components/profile/ProfileIcon';
import { authColors, profileBlueMotion, profileBlueShadows } from '@/constants/theme';

interface Props {
  username: string;
  error: string | null;
  onEditPhoto: () => void;
}

/**
 * Blue Profile header (approved mockup `profile.html`, `.vp-top`): title, the
 * avatar inside a Lottie ring with its camera badge, the FIXIT ACCOUNT pill and
 * the username, on the brand gradient with the large faint ring.
 */
export function ProfileHeader({ username, error, onEditPhoto }: Props) {
  const insets = useSafeAreaInsets();
  const motion = profileBlueMotion.entrance;

  return (
    <View className="overflow-hidden px-[24px] pb-[72px]" style={{ paddingTop: insets.top + 2 }}>
      <AuthBackdrop glowAt={0.58} midStop={0.45} fadeAt={0.9} glowRadius={[252, 182]} />
      <View
        pointerEvents="none"
        className="absolute -right-[170px] -top-[90px] h-[300px] w-[300px] rounded-full border-[24px] border-profile-ring"
      />

      <Entrance spec={motion.bar}>
        <View className="mt-[8px] h-[44px] items-center justify-center">
          <Text accessibilityRole="header" className="font-manrope-bold text-[17px] leading-[23px] text-on-brand">
            Profile
          </Text>
        </View>
      </Entrance>

      <Entrance spec={motion.avatar}>
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel="Change profile photo"
          onPress={onEditPhoto}
          containerStyle={{ alignSelf: 'center', marginTop: 16 }}
          className="h-[136px] w-[136px]"
        >
          <View className="absolute inset-[0px]">
            <LottieIcon name="avatarRing" size={136} />
          </View>
          <ProfileAvatar />
          <View
            className="absolute bottom-[10px] right-[10px] h-[44px] w-[44px] items-center justify-center rounded-full border-[3px] border-auth-surface bg-auth-brand"
            style={profileBlueShadows.badge}
          >
            <ProfileIcon name="camera" size={18} color={authColors.onBrand} />
          </View>
        </PressableScale>
      </Entrance>

      <Entrance spec={motion.identity}>
        <View className="items-center">
          <View className="mt-[16px] h-[28px] flex-row items-center gap-[4px] rounded-full border border-profile-eyebrow-border bg-profile-eyebrow pl-[4px] pr-[12px]">
            <LottieIcon name="sparkle" size={24} />
            <Text className="font-manrope-bold text-[11px] leading-[15px] tracking-[1.32px] text-on-brand">
              FIXIT ACCOUNT
            </Text>
          </View>
          <Text
            accessibilityRole="header"
            numberOfLines={2}
            className="mt-[8px] text-center font-manrope-bold text-[26px] leading-[36px] tracking-[-0.52px] text-on-brand"
          >
            {username}
          </Text>
          {error ? (
            <Text
              accessibilityLiveRegion="polite"
              className="mt-[8px] overflow-hidden rounded-full bg-auth-error-soft px-[12px] py-[4px] text-center font-manrope-semibold text-[13px] leading-[18px] text-auth-error"
            >
              {error}
            </Text>
          ) : null}
        </View>
      </Entrance>
    </View>
  );
}
