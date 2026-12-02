import { Pressable, Text, View } from 'react-native';
import { AuthLogoAnimation } from '@/components/auth/AuthLogoAnimation';
import { capitalizeUsername, getInitials } from '@/lib/home-presentation';
import type { PublicUser } from '@/types/auth';

interface Props {
  user: PublicUser | null;
  greeting: string;
  onOpenProfile: () => void;
}

/** Single-row brand header. The avatar opens the dedicated Profile route. */
export function HomeHeader({ user, greeting, onOpenProfile }: Props) {
  return (
    <View className="min-h-11 flex-row items-center justify-between gap-3">
      <View className="min-w-0 flex-1 flex-row items-center gap-3">
        <View className="shrink-0">
          <AuthLogoAnimation size={36} speed={0.58} loop />
        </View>
        <View className="min-w-0 flex-1 gap-0.5">
          <Text className="font-manrope-semibold text-eyebrow text-brand">{greeting}</Text>
          <Text className="font-manrope-bold text-username text-primary" numberOfLines={1}>
            {capitalizeUsername(user?.username)}
          </Text>
        </View>
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Open profile"
        onPress={onOpenProfile}
        className="h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 border-brand bg-background"
        style={({ pressed }) => (pressed ? { opacity: 0.8 } : undefined)}
        hitSlop={6}
      >
        <View className="h-[34px] w-[34px] items-center justify-center rounded-full bg-brand-soft">
          <Text className="font-manrope-bold text-label text-brand">{getInitials(user?.username)}</Text>
        </View>
      </Pressable>
    </View>
  );
}
