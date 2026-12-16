import { Text, View } from 'react-native';
import { Image } from 'expo-image';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { profileBlueColors, profileBlueShadows } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { useProfileAvatar } from '@/context/ProfileAvatarContext';
import { getInitials } from '@/lib/home-presentation';

const SIZE = 100;

/**
 * The blue Profile avatar (mockup `.avatar-lg`): the local photo, or the initials
 * on a white-to-blue disc. Same sources as `UserAvatar`.
 */
export function ProfileAvatar() {
  const { user } = useAuth();
  const { uri, version } = useProfileAvatar();

  return (
    <View
      className="absolute inset-[18px] items-center justify-center overflow-hidden rounded-full bg-auth-brand-soft"
      style={profileBlueShadows.avatar}
    >
      {uri ? (
        // The path never changes per user, so caching is off and `version` remounts.
        <Image
          key={version}
          source={{ uri }}
          cachePolicy="none"
          contentFit="cover"
          style={{ width: '100%', height: '100%' }}
          accessibilityIgnoresInvertColors
        />
      ) : (
        <>
          <Svg width={SIZE} height={SIZE} style={{ position: 'absolute' }}>
            <Defs>
              {/* CSS `radial-gradient(circle at 35% 30%, #fff, #dbe8ff 70%)`: farthest corner is 95.5 away. */}
              <RadialGradient id="profileAvatar" gradientUnits="userSpaceOnUse" cx={35} cy={30} r={95.5}>
                <Stop offset="0" stopColor={profileBlueColors.avatarFrom} />
                <Stop offset="0.7" stopColor={profileBlueColors.avatarTo} />
                <Stop offset="1" stopColor={profileBlueColors.avatarTo} />
              </RadialGradient>
            </Defs>
            <Rect width={SIZE} height={SIZE} fill="url(#profileAvatar)" />
          </Svg>
          <Text
            className="font-manrope-bold text-[40px] leading-[55px] tracking-[-0.8px] text-auth-brand-deep"
            maxFontSizeMultiplier={1.2}
          >
            {getInitials(user?.username)}
          </Text>
        </>
      )}
    </View>
  );
}
