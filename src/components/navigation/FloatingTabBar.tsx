import { Fragment, type ReactNode } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { PressableScale } from '@/components/home/motion';
import { authColors, authShadows, homeBlueShadows, tabDock } from '@/constants/theme';

/*
 * Blue floating dock (approved mockups in `mockups/home-blue`, `.tabbar` in
 * `styles.css`): a white rounded bar inset 28dp from the sides and 16dp from the
 * bottom, icon-only 44dp tabs, and the raised scan button in a fixed 64dp middle
 * column. It floats over the screens on a clear wrapper (tab screens pad their
 * content with `useTabDockSpace`) and owns the bottom safe-area inset. The scan button opens the sticker scanner.
 */

const TAB_ICON = 24;
const SCAN_ICON = 26;
/** The scan button's gradient area: 56dp less its 4dp white ring. */
const SCAN_FILL = 48;

function TabIcon({ routeName, color, active }: { routeName: string; color: string; active: boolean }): ReactNode {
  const props = {
    width: TAB_ICON,
    height: TAB_ICON,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: color,
    strokeWidth: active ? 2 : 1.7,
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
          <Path d="M6.8 4h10.4A2.8 2.8 0 0 1 20 6.8v7.4a2.8 2.8 0 0 1-2.8 2.8H12l-4 3.4V17H6.8A2.8 2.8 0 0 1 4 14.2V6.8A2.8 2.8 0 0 1 6.8 4z" />
          <Path d="M8.4 10.5h.01M12 10.5h.01M15.6 10.5h.01" strokeWidth={2.4} />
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
      className={`h-[44px] w-[44px] items-center justify-center rounded-[14px] ${focused ? 'bg-auth-brand-soft' : ''}`}
    >
      <TabIcon routeName={routeName} color={color} active={focused} />
    </PressableScale>
  );
}

/** The raised scan button: 56dp, brand gradient inside a 4dp white ring (`.tab-fab`). */
function ScanButton({ onPress }: { onPress: () => void }) {
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel="Scan sticker"
      accessibilityHint="Opens the sticker scanner"
      onPress={onPress}
      className="h-[56px] w-[56px] rounded-[20px] border-[4px] border-auth-surface bg-auth-surface"
      style={authShadows.cta}
    >
      <View className="h-[48px] w-[48px] items-center justify-center overflow-hidden rounded-[16px]">
        <Svg width={SCAN_FILL} height={SCAN_FILL} style={{ position: 'absolute' }}>
          <Defs>
            <LinearGradient id="dockFab" x1="0.158" y1="-0.092" x2="0.842" y2="1.092">
              <Stop offset="0" stopColor={authColors.accent} />
              <Stop offset="0.48" stopColor={authColors.brand} />
              <Stop offset="1" stopColor={authColors.brandDeep} />
            </LinearGradient>
          </Defs>
          <Rect width={SCAN_FILL} height={SCAN_FILL} fill="url(#dockFab)" />
        </Svg>
        <View>
          <Svg
            width={SCAN_ICON}
            height={SCAN_ICON}
            viewBox="0 0 24 24"
            fill="none"
            stroke={authColors.onBrand}
            strokeWidth={2}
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
    <View
      pointerEvents="box-none"
      className="absolute inset-x-0 bottom-0 px-[28px] pt-[8px]"
      style={{ paddingBottom: tabDock.bottom(insets.bottom) }}
    >
      <View
        accessibilityRole="tablist"
        className="h-[64px] flex-row items-center rounded-dock bg-auth-surface/[0.94] px-[8px]"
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
              <View className="flex-1 items-center">
                <TabItem
                  label={label}
                  routeName={route.name}
                  focused={focused}
                  accessibilityLabel={options.tabBarAccessibilityLabel}
                  onPress={onPress}
                  onLongPress={onLongPress}
                />
              </View>
              {index === scanAfter ? (
                <View className="-mt-[24px] w-[64px] items-center">
                  <ScanButton onPress={() => router.push('/scan')} />
                </View>
              ) : null}
            </Fragment>
          );
        })}
      </View>
    </View>
  );
}
