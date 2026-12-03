import { Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { HeaderTint } from '@/components/home/HeaderTint';
import { PressableScale } from '@/components/home/motion';
import { UserAvatar } from '@/components/profile/UserAvatar';
import { colors } from '@/constants/theme';

const TINT_HEIGHT = 180;

interface Props {
  username: string;
  error: string | null;
  onEditPhoto: () => void;
}

/** Centred identity block on the same brand-soft wash as Home. */
export function ProfileHeader({ username, error, onEditPhoto }: Props) {
  const insets = useSafeAreaInsets();

  return (
    <View className="items-center gap-2 px-6 pb-4" style={{ paddingTop: insets.top + 12 }}>
      <HeaderTint height={insets.top + TINT_HEIGHT} />
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel="Change profile photo"
        onPress={onEditPhoto}
        className="h-[76px] w-[76px]"
      >
        <UserAvatar variant="header" />
        <View className="absolute -bottom-0.5 -right-0.5 h-7 w-7 items-center justify-center rounded-pill border-2 border-surface bg-accent">
          <Ionicons name="camera-outline" size={16} color={colors.textPrimary} />
        </View>
      </PressableScale>
      <Text accessibilityRole="header" numberOfLines={2} className="text-center font-manrope-bold text-title-compact text-primary">
        {username}
      </Text>
      <View className="rounded-pill border border-border bg-surface px-3 py-1">
        <Text className="font-manrope-bold text-eyebrow text-brand">FIXIT ACCOUNT</Text>
      </View>
      {error ? (
        <Text accessibilityLiveRegion="polite" className="text-center font-manrope-semibold text-body-sm text-error-strong">
          {error}
        </Text>
      ) : null}
    </View>
  );
}
