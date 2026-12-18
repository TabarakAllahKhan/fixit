import { useState } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import Svg, { Defs, Ellipse, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { authColors } from '@/constants/theme';

const DOT_GAP = 16;
const DOT_OPACITY = 0.13;
/** CSS `linear-gradient(170deg, …)`: direction of the gradient line. */
const ANGLE = (170 * Math.PI) / 180;

/**
 * The mockup's `.blue-bg`: a 170° brand gradient, a sky glow at 38% height and a
 * 16dp dot grid that fades out towards the bottom. Purely decorative.
 */
export function AuthBackdrop({
  glowAt = 0.38,
  midStop = 0.42,
  fadeAt = 0.8,
  glowX = 0.5,
  glowRadius = [294, 224],
  glowOpacity = 0.55,
  glowColor = authColors.accent,
}: {
  /** Horizontal centre of the glow, as a fraction of the width (Notifications: 0.85). */
  glowX?: number;
  /** Horizontal and vertical radius of the glow in dp. */
  glowRadius?: readonly [number, number];
  glowOpacity?: number;
  /** Colour of the glow (the finished chat uses green). */
  glowColor?: string;
  /** Height of the sky glow, as a fraction of the backdrop (Home: 0.62). */
  glowAt?: number;
  /** Where the middle gradient stop sits (Home: 0.4). */
  midStop?: number;
  /** Height where the dot grid has faded out (Home: 0.85). */
  fadeAt?: number;
} = {}) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const { width, height } = size;

  function onLayout({ nativeEvent: { layout } }: LayoutChangeEvent) {
    // Keep the tallest size, so the keyboard does not redraw and squash the art.
    setSize((current) =>
      current.width === layout.width && current.height >= layout.height
        ? current
        : { width: layout.width, height: layout.height },
    );
  }

  const dx = Math.sin(ANGLE);
  const dy = -Math.cos(ANGLE);
  const half = (Math.abs(width * dx) + Math.abs(height * dy)) / 2;

  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      onLayout={onLayout}
      className="absolute inset-[0px] overflow-hidden bg-auth-brand"
    >
      {width > 0 ? (
        <Svg width={width} height={height}>
          <Defs>
            <LinearGradient
              id="authSky"
              gradientUnits="userSpaceOnUse"
              x1={width / 2 - dx * half}
              y1={height / 2 - dy * half}
              x2={width / 2 + dx * half}
              y2={height / 2 + dy * half}
            >
              <Stop offset="0" stopColor={authColors.brandLight} />
              <Stop offset={midStop} stopColor={authColors.brand} />
              <Stop offset="1" stopColor={authColors.brandDeep} />
            </LinearGradient>
            <RadialGradient id="authGlow">
              <Stop offset="0" stopColor={glowColor} stopOpacity={glowOpacity} />
              <Stop offset="1" stopColor={glowColor} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Rect width={width} height={height} fill="url(#authSky)" />
          <Ellipse cx={width * glowX} cy={height * glowAt} rx={glowRadius[0]} ry={glowRadius[1]} fill="url(#authGlow)" />
          {dotRows(width, height, fadeAt).map((row) => (
            <Path key={row.y} d={row.d} fill={authColors.onBrand} fillOpacity={row.opacity} />
          ))}
        </Svg>
      ) : null}
    </View>
  );
}

/** One path per row of dots, each with the opacity of the CSS fade mask. */
function dotRows(width: number, height: number, fadeAt: number) {
  const fadeEnd = height * fadeAt;
  const rows: { y: number; d: string; opacity: number }[] = [];
  for (let y = DOT_GAP / 2; y < fadeEnd; y += DOT_GAP) {
    let d = '';
    for (let x = DOT_GAP / 2; x < width; x += DOT_GAP) d += `M${x - 1} ${y}a1 1 0 1 0 2 0a1 1 0 1 0-2 0`;
    rows.push({ y, d, opacity: DOT_OPACITY * (1 - y / fadeEnd) });
  }
  return rows;
}
