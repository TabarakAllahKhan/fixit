import { useEffect, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Ionicons from '@expo/vector-icons/Ionicons';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { PressableScale } from '@/components/home/motion';
import { colors, homeMotion, shadows } from '@/constants/theme';

/*
 * Floating tab dock (Penpot "Home — 01 Active"): a white rounded bar inset from
 * the screen edges, with a brand-soft capsule behind the active tab. It sits in
 * the layout flow below the screens, so scrolled content never goes behind it,
 * and it owns the bottom safe-area inset. Tabs are 48dp+ touch targets.
 */

const ICON_SIZE = 22;

function tabIcon(routeName: string, focused: boolean, color: string): ReactNode {
  switch (routeName) {
    case 'index':
      return <Ionicons name={focused ? 'home' : 'home-outline'} size={ICON_SIZE} color={color} />;
    case 'appliances':
      return <MaterialCommunityIcons name="washing-machine" size={ICON_SIZE} color={color} />;
    case 'diagnoses':
      return <Ionicons name={focused ? 'clipboard' : 'clipboard-outline'} size={ICON_SIZE} color={color} />;
    case 'profile':
      return <Ionicons name={focused ? 'person' : 'person-outline'} size={ICON_SIZE} color={color} />;
    default:
      return null;
  }
}

interface TabItemProps {
  label: string;
  routeName: string;
  focused: boolean;
  accessibilityLabel?: string;
  onPress: () => void;
  onLongPress: () => void;
}

function TabItem({ label, routeName, focused, accessibilityLabel, onPress, onLongPress }: TabItemProps) {
  const reduceMotion = useReducedMotion();
  const capsule = useSharedValue(focused ? 1 : 0);

  useEffect(() => {
    capsule.set(reduceMotion ? (focused ? 1 : 0) : withTiming(focused ? 1 : 0, { duration: homeMotion.dock.fade }));
  }, [focused, reduceMotion, capsule]);

  const capsuleStyle = useAnimatedStyle(() => ({ opacity: capsule.value }));
  const color = focused ? colors.brand : colors.textSecondary;

  return (
    <PressableScale
      accessibilityRole="tab"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected: focused }}
      onPress={onPress}
      onLongPress={onLongPress}
      containerStyle={{ flex: 1, minWidth: 0 }}
      className="h-[52px] items-center justify-center"
    >
      {/* Capsule: animated opacity only; colour and radius come from classes on the nested View. */}
      <Animated.View pointerEvents="none" collapsable={false} style={[StyleSheet.absoluteFill, capsuleStyle]}>
        <View className="flex-1 rounded-2xl bg-brand-soft" />
      </Animated.View>
      {tabIcon(routeName, focused, color)}
      <Text
        className={`mt-0.5 self-stretch px-1.5 text-center text-tab-label ${focused ? 'font-manrope-bold text-brand' : 'font-manrope-semibold text-secondary'}`}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.85}
      >
        {label}
      </Text>
    </PressableScale>
  );
}

export function FloatingTabBar({ state, descriptors, emitter, navigateToTab, insets }: BottomTabBarProps) {
  return (
    <View className="bg-background px-3 pt-2" style={{ paddingBottom: Math.max(insets.bottom, 12) + 8 }}>
      <View
        accessibilityRole="tablist"
        className="h-[68px] flex-row items-center rounded-dock border border-border bg-surface p-2"
        style={shadows.dock}
      >
        {state.routes.map((route, index) => {
          const { options } = descriptors[route.key];
          const focused = index === state.index;
          const label = typeof options.title === 'string' ? options.title : route.name;

          const onPress = () => {
            const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
            if (!focused && !event.defaultPrevented) navigateToTab(route.key);
          };
          const onLongPress = () => {
            emitter.emit({ type: 'tabLongPress', target: route.key });
          };

          return (
            <TabItem
              key={route.key}
              label={label}
              routeName={route.name}
              focused={focused}
              accessibilityLabel={options.tabBarAccessibilityLabel}
              onPress={onPress}
              onLongPress={onLongPress}
            />
          );
        })}
      </View>
    </View>
  );
}
