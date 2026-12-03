import Svg, { Circle, Rect } from 'react-native-svg';
import { logoColors } from '@/constants/theme';

/**
 * The V2 rev 5 micro-mark (assets/brand/fixit-micro-mark.svg) in a circular
 * 28dp crop for chat sender rows (Penpot "Diagnosis Chat"). Geometry is
 * unchanged; only the rounded-square container becomes a circle.
 */
export function FixitAvatar() {
  return (
    <Svg width={28} height={28} viewBox="0 0 100 100" accessibilityElementsHidden importantForAccessibility="no">
      <Circle cx={50} cy={50} r={50} fill={logoColors.container} />
      <Rect x={17.5} y={21.25} width={65} height={50} rx={7.5} fill={logoColors.body} />
      <Rect x={25} y={68.75} width={10} height={10} rx={2.5} fill={logoColors.body} />
      <Rect x={65} y={68.75} width={10} height={10} rx={2.5} fill={logoColors.body} />
      <Rect x={26.25} y={30} width={47.5} height={32.5} rx={16.25} fill={logoColors.visor} />
      <Rect x={36.25} y={38.75} width={8.75} height={15} rx={4.38} fill={logoColors.eyes} />
      <Rect x={55} y={38.75} width={8.75} height={15} rx={4.38} fill={logoColors.eyes} />
    </Svg>
  );
}
