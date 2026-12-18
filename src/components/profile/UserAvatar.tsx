import { Text, View } from 'react-native';
import { Image } from 'expo-image';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { authColors } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { useProfileAvatar } from '@/context/ProfileAvatarContext';
import { getInitials } from '@/lib/home-presentation';

const VARIANTS = {
  /** Profile header: 76dp with a 3dp brand ring. */
  header: { frame: 'h-[76px] w-[76px] border-[3px]', text: 'text-hero-title' },
  /** Beside the user's chat messages. */
  chat: { frame: 'h-7 w-7 border', text: 'text-tab-label' },
} as const;

/** The signed-in user's local photo, or their initials on lime. */
export function UserAvatar({ variant }: { variant: keyof typeof VARIANTS }) {
  const { user } = useAuth();
  const { uri, version } = useProfileAvatar();
  const { frame, text } = VARIANTS[variant];

  if (variant === 'chat') {
    // Mockup `.u-av`: a 28dp rounded square, brand gradient with white initials.
    return (
      <View className="h-[28px] w-[28px] items-center justify-center overflow-hidden rounded-[9px]">
        {uri ? (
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
            <Svg width={28} height={28} style={{ position: 'absolute' }}>
              <Defs>
                {/* CSS linear-gradient(150deg, sky 0, brand 48%, deep 100%) on a square. */}
                <LinearGradient id="chatUserAvatar" x1="0.25" y1="0.067" x2="0.75" y2="0.933">
                  <Stop offset="0" stopColor={authColors.accent} />
                  <Stop offset="0.48" stopColor={authColors.brand} />
                  <Stop offset="1" stopColor={authColors.brandDeep} />
                </LinearGradient>
              </Defs>
              <Rect width={28} height={28} fill="url(#chatUserAvatar)" />
            </Svg>
            <Text className="font-manrope-bold text-[11px] text-on-brand" maxFontSizeMultiplier={1.2}>
              {getInitials(user?.username)}
            </Text>
          </>
        )}
      </View>
    );
  }

  return (
    <View
      className={`items-center justify-center overflow-hidden rounded-pill border-brand ${frame} ${
        uri ? 'bg-brand-soft' : 'bg-accent'
      }`}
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
        <Text className={`font-manrope-bold text-primary ${text}`} maxFontSizeMultiplier={1.2}>
          {getInitials(user?.username)}
        </Text>
      )}
    </View>
  );
}
