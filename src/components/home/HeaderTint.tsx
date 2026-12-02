import { View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { colors } from '@/constants/theme';

/**
 * Soft brand-soft wash behind the status bar and greeting that fades into the
 * ivory background and the hero (Penpot "decor / header-tint"). SVG gradients
 * cannot use className, so the stops come from theme tokens.
 */
export function HeaderTint({ height }: { height: number }) {
  return (
    <View pointerEvents="none" className="absolute inset-x-0 top-0" style={{ height }}>
      <Svg width="100%" height="100%" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id="home-header-tint" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={colors.brandSoft} />
            <Stop offset="1" stopColor={colors.background} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#home-header-tint)" />
      </Svg>
    </View>
  );
}
