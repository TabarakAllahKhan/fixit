import { Text, View } from 'react-native';
import { Image } from 'expo-image';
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
