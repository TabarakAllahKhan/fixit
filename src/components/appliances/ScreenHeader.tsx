import { Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PressableScale } from '@/components/home/motion';
import { colors } from '@/constants/theme';

interface Props {
  title: string;
  /** Where Back goes when there is nothing to go back to (e.g. a deep link). */
  fallbackHref?: Href;
}

/** Penpot "Appliance" app bar: 44×44 circular back button and a bold title. */
export function ScreenHeader({ title, fallbackHref = '/appliances' }: Props) {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  return (
    <View style={{ paddingTop: insets.top }} className="bg-background">
      <View className="h-14 flex-row items-center gap-3 px-4">
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={() => (router.canGoBack() ? router.back() : router.replace(fallbackHref))}
          className="h-11 w-11 items-center justify-center rounded-pill border border-border bg-surface"
        >
          <Ionicons name="chevron-back" size={22} color={colors.textPrimary} />
        </PressableScale>
        <Text accessibilityRole="header" numberOfLines={1} className="min-w-0 flex-1 font-manrope-bold text-section-title text-primary">
          {title}
        </Text>
      </View>
    </View>
  );
}
