import { View } from 'react-native';
import Animated, { interpolate, useAnimatedStyle } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { colors, homeMotion } from '@/constants/theme';
import { useLoopingValue } from '@/hooks/useLoopingValue';

/*
 * Hero scanner motif (Penpot "decor / scanner-frame", 104 × 104). Geometry in dp:
 * a 72 × 72 plate inset 16 from the outer tile. Three layers: the static tile
 * and barcode, corner brackets that glow, and a hairline lime laser that sweeps
 * the plate. SVG props cannot use className, so fills come from theme tokens.
 */
const SIZE = 104;
const PLATE_TOP = 16;
const PLATE_HEIGHT = 72;
const BEAM_WIDTH = 60;
const BEAM_HEIGHT = 14;

// Runs inside useAnimatedStyle on the UI thread, so it must be a worklet.
function beamTop(progress: number): number {
  'worklet';
  return (
    PLATE_TOP +
    (homeMotion.beam.from + (homeMotion.beam.to - homeMotion.beam.from) * progress) * PLATE_HEIGHT -
    BEAM_HEIGHT / 2
  );
}

const glowRestProgress = (homeMotion.glow.rest - homeMotion.glow.from) / (homeMotion.glow.to - homeMotion.glow.from);

export function ScannerMotif() {
  const beam = useLoopingValue({ half: homeMotion.beam.half, rest: homeMotion.beam.rest.progress });
  const glow = useLoopingValue({
    half: homeMotion.glow.half,
    delay: homeMotion.glow.delay,
    rest: glowRestProgress,
  });

  const beamStyle = useAnimatedStyle(() => ({
    opacity: interpolate(beam.value, homeMotion.beam.inputRange, homeMotion.beam.outputRange),
    transform: [{ translateY: beamTop(beam.value) }],
  }));
  const glowStyle = useAnimatedStyle(() => ({
    opacity: homeMotion.glow.from + (homeMotion.glow.to - homeMotion.glow.from) * glow.value,
  }));

  return (
    <View className="h-[104px] w-[104px]">
      <Svg width={SIZE} height={SIZE} viewBox="0 0 104 104" fill="none">
        <Rect x={0.5} y={0.5} width={103} height={103} rx={24} fill={colors.brandPressed} />
        <Rect x={16} y={16} width={72} height={72} rx={16} fill={colors.brand} />
        <Path
          d="M34 40v24M40 40v24M47 40v24M53 40v24M60 40v24M66 40v24M72 40v24"
          stroke={colors.white}
          strokeOpacity={0.14}
          strokeWidth={2}
          strokeLinecap="round"
        />
      </Svg>

      <View pointerEvents="none" className="absolute left-0 top-0">
        <Animated.View style={glowStyle}>
          <Svg width={SIZE} height={SIZE} viewBox="0 0 104 104" fill="none">
            <Path
              d="M16 34v-2a16 16 0 0 1 16-16h2M70 16h2a16 16 0 0 1 16 16v2M88 70v2a16 16 0 0 1-16 16h-2M34 88h-2a16 16 0 0 1-16-16v-2"
              stroke={colors.accent}
              strokeWidth={2.5}
              strokeLinecap="round"
            />
          </Svg>
        </Animated.View>
      </View>

      <View pointerEvents="none" className="absolute left-[22px] top-0">
        <Animated.View style={beamStyle}>
          <Svg width={BEAM_WIDTH} height={BEAM_HEIGHT} viewBox={`0 0 ${BEAM_WIDTH} ${BEAM_HEIGHT}`}>
            <Defs>
              <LinearGradient id="home-beam-line" x1="0" y1="0" x2="1" y2="0">
                <Stop offset="0" stopColor={colors.accent} stopOpacity={0} />
                <Stop offset="0.5" stopColor={colors.accent} stopOpacity={1} />
                <Stop offset="1" stopColor={colors.accent} stopOpacity={0} />
              </LinearGradient>
              <LinearGradient id="home-beam-glow" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={colors.accent} stopOpacity={0} />
                <Stop offset="0.5" stopColor={colors.accent} stopOpacity={0.22} />
                <Stop offset="1" stopColor={colors.accent} stopOpacity={0} />
              </LinearGradient>
            </Defs>
            <Rect x={0} y={0} width={BEAM_WIDTH} height={BEAM_HEIGHT} fill="url(#home-beam-glow)" />
            <Rect x={0} y={6.25} width={BEAM_WIDTH} height={1.5} rx={0.75} fill="url(#home-beam-line)" />
          </Svg>
        </Animated.View>
      </View>
    </View>
  );
}
