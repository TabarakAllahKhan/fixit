import { View } from 'react-native';
import Svg, { Circle, Defs, RadialGradient, Stop } from 'react-native-svg';

interface Props {
  /** Diameter in dp (Penpot ellipse size before blur). */
  size: number;
  color: string;
  className?: string;
}

/**
 * Decorative blurred glow from the Penpot boards ("decor / soft-glow-*").
 * Native views cannot blur, so the blur is a radial gradient fading to
 * transparent. Pass the position via className (absolute offsets).
 */
export function SoftGlow({ size, color, className }: Props) {
  const id = `glow-${color.replace('#', '')}-${size}`;
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className={`absolute ${className ?? ''}`}
    >
      <Svg width={size} height={size}>
        <Defs>
          <RadialGradient id={id} cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor={color} stopOpacity={1} />
            <Stop offset="0.55" stopColor={color} stopOpacity={0.7} />
            <Stop offset="1" stopColor={color} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Circle cx={size / 2} cy={size / 2} r={size / 2} fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}
