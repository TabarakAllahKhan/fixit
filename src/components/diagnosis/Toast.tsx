import { Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSegments } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Entrance } from '@/components/home/motion';
import { colors, shadows, tabDock, toastMotion } from '@/constants/theme';

/** Penpot "Delete — 09": 16 above the dock, or above the bottom inset without one. */
export function Toast({ message }: { message: string }) {
  const insets = useSafeAreaInsets();
  const segments: string[] = useSegments();
  const dock = segments.includes('(tabs)') ? tabDock.height + tabDock.bottom(insets.bottom) : insets.bottom;

  return (
    <View pointerEvents="none" className="absolute left-4 right-4" style={{ bottom: dock + 16 }}>
      <Entrance spec={toastMotion.enter}>
        <View
          accessibilityLiveRegion="polite"
          className="min-h-14 flex-row items-center gap-3 rounded-card bg-heading px-4 py-3"
          style={shadows.menu}
        >
          <Ionicons name="checkmark-circle-outline" size={22} color={colors.accent} />
          <Text className="shrink font-manrope-semibold text-body text-on-brand">{message}</Text>
        </View>
      </Entrance>
    </View>
  );
}
