import { Fragment, type ReactNode } from 'react';
import { Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { PressableScale } from '@/components/home/motion';
import { authColors, authShadows, homeBlueShadows } from '@/constants/theme';

/*
 * Blue floating dock (approved mockup `home-combined.html`, `.tabbar`): a white
 * rounded bar inset 16dp from the screen edges with the raised scan button in
 * the middle. It sits in the layout flow below the screens and owns the bottom
 * safe-area inset. The scan button opens the sticker scanner.
 */

const ICON = 24;

function TabIcon({ routeName, color, active }: { routeName: string; color: string; active: boolean }): ReactNode {
  const props = {
    width: ICON,
    height: ICON,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: color,
    strokeWidth: active ? 2.2 : 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  };
  switch (routeName) {
    case 'index':
      return (
        <Svg {...props}>
          <Path d="M4 10.8 12 4l8 6.8" />
          <Path d="M6.5 9.6V20h11V9.6" />
          <Path d="M12 20v-5.5" />
        </Svg>
      );
    case 'appliances':
      return (
        <Svg {...props}>
          <Rect x={5} y={3.5} width={14} height={17} rx={2.5} />
          <Path d="M5 8.5h14" />
          <Circle cx={12} cy={14.2} r={3.2} />
        </Svg>
      );
    case 'diagnoses':
      return (
        <Svg {...props}>
          <Path d="M4 12a8 8 0 1 0 2.4-5.7" />
          <Path d="M4 4.5v3.6h3.6" />
          <Path d="M12 8v4.3l2.8 1.7" />
        </Svg>
      );
    case 'profile':
      return (
        <Svg {...props}>
          <Circle cx={12} cy={8} r={3.6} />
          <Path d="M5 20c1.2-3.6 4-5.2 7-5.2s5.8 1.6 7 5.2" />
        </Svg>
      );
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
  const color = focused ? authColors.brand : authColors.textMuted;

  return (
    <PressableScale
      accessibilityRole="tab"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected: focused }}
      onPress={onPress}
      onLongPress={onLongPress}
      containerStyle={{ minWidth: 56 }}
      className="min-h-[48px] min-w-[56px] items-center justify-center gap-[4px]"
    >
      <TabIcon routeName={routeName} color={color} active={focused} />
      <Text
        className={`font-manrope-semibold text-[11px] leading-[15px] ${focused ? 'text-auth-brand' : 'text-auth-text-muted'}`}
        numberOfLines={1}
      >
        {label}
      </Text>
    </PressableScale>
  );
}

/** The raised scan button: 60dp, brand gradient, white ring (`.tab-fab`). */
function ScanButton({ onPress }: { onPress: () => void }) {
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel="Scan sticker"
      accessibilityHint="Opens the sticker scanner"
      onPress={onPress}
      containerStyle={{ marginTop: -32 }}
      className="h-[60px] w-[60px] items-center justify-center rounded-[20px] bg-auth-surface"
      style={authShadows.cta}
    >
      <View className="h-[52px] w-[52px] items-center justify-center overflow-hidden rounded-[16px]">
        <Svg width={52} height={52} style={{ position: 'absolute' }}>
          <Defs>
            <LinearGradient id="dockFab" x1="0.158" y1="-0.092" x2="0.842" y2="1.092">
              <Stop offset="0" stopColor={authColors.accent} />
              <Stop offset="0.48" stopColor={authColors.brand} />
              <Stop offset="1" stopColor={authColors.brandDeep} />
            </LinearGradient>
          </Defs>
          <Rect width={52} height={52} fill="url(#dockFab)" />
        </Svg>
        <View>
          <Svg
            width={ICON}
            height={ICON}
            viewBox="0 0 24 24"
            fill="none"
            stroke={authColors.onBrand}
            strokeWidth={1.8}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <Path d="M4 9V6.5A2.5 2.5 0 0 1 6.5 4H9" />
            <Path d="M15 4h2.5A2.5 2.5 0 0 1 20 6.5V9" />
            <Path d="M20 15v2.5a2.5 2.5 0 0 1-2.5 2.5H15" />
            <Path d="M9 20H6.5A2.5 2.5 0 0 1 4 17.5V15" />
            <Path d="M4 12h16" />
          </Svg>
        </View>
      </View>
    </PressableScale>
  );
}

export function FloatingTabBar({ state, descriptors, emitter, navigateToTab, insets }: BottomTabBarProps) {
  const router = useRouter();
  // The scan button sits between the second and third tab.
  const scanAfter = Math.floor(state.routes.length / 2) - 1;

  return (
    <View className="bg-auth-background px-[16px] pt-[8px]" style={{ paddingBottom: Math.max(insets.bottom, 12) + 8 }}>
      <View
        accessibilityRole="tablist"
        className="h-[72px] flex-row items-center justify-around rounded-[28px] bg-auth-surface/95 px-[8px]"
        style={[homeBlueShadows.dock]}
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
            <Fragment key={route.key}>
              <TabItem
                label={label}
                routeName={route.name}
                focused={focused}
                accessibilityLabel={options.tabBarAccessibilityLabel}
                onPress={onPress}
                onLongPress={onLongPress}
              />
              {index === scanAfter ? <ScanButton onPress={() => router.push('/scan')} /> : null}
            </Fragment>
          );
        })}
      </View>
    </View>
  );
}
