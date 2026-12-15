import { useEffect } from 'react';
import { View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';
import { authColors, notificationMotion } from '@/constants/theme';

const BODY =
  'M12 2.6a1.5 1.5 0 0 1 1.5 1.5v.5a5.6 5.6 0 0 1 4.1 5.4v3.6l1.8 2.7a1 1 0 0 1-.8 1.6H5.4a1 1 0 0 1-.8-1.6l1.8-2.7V10a5.6 5.6 0 0 1 4.1-5.4v-.5A1.5 1.5 0 0 1 12 2.6Z';
const CLAPPER = 'M9.3 19.4h5.4a2.7 2.7 0 0 1-5.4 0Z';

/** The mockup's solid white bell (`#i-bell-solid`, 24-unit icon). */
export function BellSolid({ size, color = authColors.onBrand }: { size: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path fill={color} d={BODY} />
      <Path fill={color} d={CLAPPER} />
    </Svg>
  );
}

/** Dot centre in the 56dp tile (mockup `bellSolid`): 13dp red with a 2.6dp white ring. */
const DOT = { size: 15.6, left: 32.2, top: 8.2 } as const;
/** The bell swings around the top of its knob: 16dp above the tile's centre. */
const PIVOT_OFFSET = -16;

/**
 * Header bell of the Notifications screen (mockup `bellSolid` Lottie, 56dp): the
 * bell swings once and the red dot pops in after it. Plays once; under reduced
 * motion it shows the final frame. The dot only shows while something is new.
 */
export function SwingingBell({ showDot }: { showDot: boolean }) {
  const reduceMotion = useReducedMotion();
  const angle = useSharedValue(0);
  const dotScale = useSharedValue(reduceMotion ? 1 : 0);

  useEffect(() => {
    if (reduceMotion) return;
    const { swing, dot } = notificationMotion;
    angle.set(
      withSequence(
        ...swing.frames.map((frames, index) =>
          withTiming(swing.degrees[index], { duration: frames * swing.frameMs, easing: Easing.inOut(Easing.sin) }),
        ),
      ),
    );
    dotScale.set(
      withDelay(
        dot.startFrame * swing.frameMs,
        withSequence(
          withTiming(dot.peakScale, { duration: (dot.peakFrame - dot.startFrame) * swing.frameMs }),
          withTiming(1, { duration: (dot.endFrame - dot.peakFrame) * swing.frameMs }),
        ),
      ),
    );
  }, [reduceMotion, angle, dotScale]);

  const swingStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: PIVOT_OFFSET }, { rotate: `${angle.value}deg` }, { translateY: -PIVOT_OFFSET }],
  }));
  const dotStyle = useAnimatedStyle(() => ({ transform: [{ scale: dotScale.value }] }));

  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" className="h-[56px] w-[56px]">
      <Animated.View collapsable={false} style={[{ width: 56, height: 56 }, swingStyle]}>
        <View className="absolute left-[8px] top-[8px]">
          <BellSolid size={40} />
        </View>
      </Animated.View>
      {showDot ? (
        <Animated.View
          pointerEvents="none"
          style={[{ position: 'absolute', left: DOT.left, top: DOT.top, width: DOT.size, height: DOT.size }, dotStyle]}
        >
          <Svg width={DOT.size} height={DOT.size}>
            <Circle
              cx={DOT.size / 2}
              cy={DOT.size / 2}
              r={6.5}
              fill={authColors.error}
              stroke={authColors.onBrand}
              strokeWidth={2.6}
            />
          </Svg>
        </Animated.View>
      ) : null}
    </View>
  );
}
