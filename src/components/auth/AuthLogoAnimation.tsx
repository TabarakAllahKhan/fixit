import { useEffect } from 'react';
import { View } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { G, Path, Rect } from 'react-native-svg';
import { logoColors, logoMicroMaxSize, logoMotion } from '@/constants/theme';

const AnimatedRect = Animated.createAnimatedComponent(Rect);

/*
 * Geometry of the approved V2 rev 5 logo (Penpot "Brand Assets"; no control
 * panel, re-centred with 14.8-unit top/bottom padding) in a 100 × 100 icon
 * space; identical to assets/brand/*.svg. Layer names follow the Penpot
 * layers. `micro` is the text-free micro-mark used at ≤ `logoMicroMaxSize` (36dp).
 */
const GEOMETRY = {
  full: {
    body: { x: 21.4, y: 14.8, width: 57.2, height: 33, radius: 6.6 },
    feet: { xs: [28, 63.2], y: 78.6, width: 8.8, height: 6.6, radius: 2.2 },
    visor: { x: 28, y: 19.2, width: 44, height: 24.2 },
    eyes: { xs: [39, 54.4], y: 25.8, width: 6.6, height: 11 },
  },
  micro: {
    body: { x: 17.5, y: 21.25, width: 65, height: 50, radius: 7.5 },
    feet: { xs: [25, 65], y: 68.75, width: 10, height: 10, radius: 2.5 },
    visor: { x: 26.25, y: 30, width: 47.5, height: 32.5 },
    eyes: { xs: [36.25, 55], y: 38.75, width: 8.75, height: 15 },
  },
} as const;

type Geometry = (typeof GEOMETRY)[keyof typeof GEOMETRY];

const CONTAINER_RADIUS = 22.5;

/*
 * "fixit" outlined from Manrope ExtraBold 800 (−2% tracking) with dotless i's,
 * placed in icon space (ink 22.72–77.27 × 51.1–73.24). The i-dots are separate
 * layers so they can animate on their own.
 */
const WORDMARK = {
  letters:
    'M25.25 72.92V56.95Q25.25 56.34 25.27 55.57Q25.31 54.8 25.51 54Q25.73 53.22 26.32 52.59Q27.05 51.76 27.92 51.44Q28.79 51.14 29.62 51.12Q30.43 51.1 31 51.1H32.99V54.37H31.16Q30.21 54.37 29.74 54.85Q29.29 55.34 29.29 56V72.92ZM22.72 60.01V56.9H32.99V60.01ZM35.5 72.92V56.9H39.54V72.92ZM41.6 72.92L47.32 64.83 41.71 56.9H46.46L49.67 61.64L52.82 56.9H57.57L51.96 64.83L57.72 72.92H52.97L49.67 68L46.35 72.92ZM59.77 72.92V56.9H63.82V72.92ZM77.27 72.92Q75.61 73.24 74.01 73.2Q72.41 73.17 71.15 72.64Q69.91 72.11 69.25 70.93Q68.66 69.84 68.62 68.7Q68.59 67.57 68.59 66.13V52.44H72.64V65.88Q72.64 66.83 72.66 67.58Q72.68 68.33 72.97 68.77Q73.5 69.62 74.67 69.69Q75.85 69.77 77.27 69.58ZM65.86 60.01V56.9H77.27V60.01Z',
  dots: { xs: [35.5, 59.77], y: 51.1, width: 4.04, height: 3.56, radius: 0.89 },
} as const;

function geometryFor(micro: boolean): Geometry {
  'worklet';
  return micro ? GEOMETRY.micro : GEOMETRY.full;
}

/** Visor-head rise offset (icon units) for entrance progress 0 → 1. */
function bodyOffset(progress: number): number {
  'worklet';
  return logoMotion.body.offset * (1 - progress);
}

function visorFrame(g: Geometry, progress: number, body: number) {
  'worklet';
  const height = g.visor.height * progress;
  return {
    y: g.visor.y + (g.visor.height - height) / 2 + bodyOffset(body),
    height,
    rx: height / 2,
  };
}

function eyeFrame(g: Geometry, index: 0 | 1, progress: number, blink: number, glance: number, body: number) {
  'worklet';
  const scale = (logoMotion.eyes.fromScale + (1 - logoMotion.eyes.fromScale) * progress) * blink;
  const height = Math.max(0, g.eyes.height * scale);
  return {
    x: g.eyes.xs[index] + glance,
    y: g.eyes.y + (g.eyes.height - height) / 2 + bodyOffset(body),
    height,
    rx: Math.min(g.eyes.width / 2, height / 2),
    opacity: Math.min(1, progress * 5),
  };
}

/** One blink (close → hold → open) after `gap` ms; value is the eyes' scaleY. */
function blinkAfter(gap: number) {
  const { closedScale, close, hold, open } = logoMotion.blink;
  return withDelay(
    gap,
    withSequence(
      withTiming(closedScale, { duration: close, easing: Easing.in(Easing.quad) }),
      withTiming(closedScale, { duration: hold }),
      withTiming(1, { duration: open, easing: Easing.out(Easing.quad) }),
    ),
  );
}

interface Props {
  /** Rendered logo size (square) in density-independent pixels. */
  size?: number;
  /** Playback-rate multiplier for the ≈1.0s entrance (1 = approved timing). */
  speed?: number;
  /**
   * @deprecated The Lottie logo looped on Home. The SVG logo plays its
   * entrance once (CLAUDE.md: no decorative infinite loops); use `thinking`
   * for a real loading state. Accepted so existing call sites keep compiling.
   */
  loop?: boolean;
  /**
   * @deprecated The V2 logo carries the wordmark inside the icon, so there is
   * no separate lockup any more. Both values render the app icon.
   */
  variant?: 'icon' | 'lockup';
  /** @deprecated Only applied to the retired lockup wordmark; ignored. */
  tone?: 'light' | 'dark';
  /** Eyes glance side to side and blink more often while the AI is working. */
  thinking?: boolean;
}

/**
 * Animated Fixit logo, V2 rev 5 "Visor head with integrated wordmark"
 * (react-native-svg + Reanimated). All motion runs on the UI thread;
 * reduced-motion users see the static final frame with open eyes. At
 * ≤ `logoMicroMaxSize` (36dp) the text-free micro-mark is drawn instead,
 * because the wordmark is not legible there.
 */
export function AuthLogoAnimation({ size = 128, speed = 1, thinking = false }: Props) {
  const reduceMotion = useReducedMotion();
  const micro = size <= logoMicroMaxSize;
  const geo: Geometry = micro ? GEOMETRY.micro : GEOMETRY.full;
  const start = reduceMotion ? 1 : 0;

  const container = useSharedValue(start);
  const body = useSharedValue(start);
  const visor = useSharedValue(start);
  const eyes = useSharedValue(start);
  const wordmark = useSharedValue(start);
  const dotLeft = useSharedValue(start);
  const dotRight = useSharedValue(start);
  const glance = useSharedValue(0);
  /** Eye scaleY for blinking (1 = open). */
  const blink = useSharedValue(1);

  // Render props mirrored into shared values so the animated worklets read
  // them on the UI thread (dependency arrays are web-only in Reanimated).
  const microValue = useSharedValue(micro);
  const sizeValue = useSharedValue(size);
  useEffect(() => {
    microValue.set(micro);
    sizeValue.set(size);
  }, [micro, size, microValue, sizeValue]);

  // Entrance: runs once on mount. Typing, validation or loading state in the
  // parent never restarts it because none of them change these inputs.
  useEffect(() => {
    const values = [container, body, visor, eyes, wordmark, dotLeft, dotRight];
    if (reduceMotion) {
      for (const value of values) {
        cancelAnimation(value);
        value.value = 1;
      }
      return;
    }
    const rate = speed > 0 ? speed : 1;
    const t = (ms: number) => ms / rate;
    const easeOut = Easing.out(Easing.cubic);
    const m = logoMotion;

    container.value = withDelay(t(m.container.delay), withTiming(1, { duration: t(m.container.duration), easing: easeOut }));
    body.value = withDelay(t(m.body.delay), withSpring(1, m.body.spring));
    visor.value = withDelay(t(m.visor.delay), withTiming(1, { duration: t(m.visor.duration), easing: easeOut }));
    eyes.value = withDelay(t(m.eyes.delay), withSpring(1, m.eyes.spring));
    wordmark.value = withDelay(t(m.wordmark.delay), withTiming(1, { duration: t(m.wordmark.duration), easing: easeOut }));
    dotLeft.value = withDelay(t(m.iDots.delay), withSpring(1, m.iDots.spring));
    dotRight.value = withDelay(t(m.iDots.delay + m.iDots.stagger), withSpring(1, m.iDots.spring));
  }, [reduceMotion, speed, container, body, visor, eyes, wordmark, dotLeft, dotRight]);

  // Blink: first one right after the entrance, then calm blinks; faster with a
  // double blink while thinking. Scheduled entirely on the UI thread.
  useEffect(() => {
    cancelAnimation(blink);
    blink.value = 1;
    if (reduceMotion) return;
    const { firstDelay, idleGaps, thinkingGaps, doubleGap } = logoMotion.blink;
    if (thinking) {
      blink.value = withRepeat(
        withSequence(
          blinkAfter(thinkingGaps[0]),
          blinkAfter(thinkingGaps[1]),
          blinkAfter(thinkingGaps[2]),
          blinkAfter(doubleGap),
        ),
        -1,
      );
    } else {
      blink.value = withSequence(
        blinkAfter(firstDelay / (speed > 0 ? speed : 1)),
        withRepeat(withSequence(blinkAfter(idleGaps[0]), blinkAfter(idleGaps[1]), blinkAfter(idleGaps[2])), -1),
      );
    }
    return () => cancelAnimation(blink);
  }, [thinking, reduceMotion, speed, blink]);

  // Thinking state: a real loading indicator, so it may repeat until cleared.
  useEffect(() => {
    if (thinking && !reduceMotion) {
      const { offset, duration } = logoMotion.thinking;
      const ease = Easing.inOut(Easing.sin);
      glance.value = withRepeat(
        withSequence(
          withTiming(offset, { duration: duration / 2, easing: ease }),
          withTiming(-offset, { duration, easing: ease }),
          withTiming(0, { duration: duration / 2, easing: ease }),
        ),
        -1,
      );
    } else {
      cancelAnimation(glance);
      glance.value = reduceMotion ? 0 : withTiming(0, { duration: 200 });
    }
  }, [thinking, reduceMotion, glance]);

  const containerStyle = useAnimatedStyle(() => ({
    opacity: container.value,
    transform: [{ scale: logoMotion.container.fromScale + (1 - logoMotion.container.fromScale) * container.value }],
  }));

  // Every updater reads its shared values directly (not inside a nested
  // helper), so Reanimated subscribes the mapper to them on native and web.
  // The helpers below are pure worklets that only receive plain numbers.

  // The visor head rises into place; everything on it moves with it.
  const bodyProps = useAnimatedProps(() => ({
    y: geometryFor(microValue.value).body.y + bodyOffset(body.value),
  }));
  const footLeftProps = useAnimatedProps(() => ({
    y: geometryFor(microValue.value).feet.y + bodyOffset(body.value),
  }));
  const footRightProps = useAnimatedProps(() => ({
    y: geometryFor(microValue.value).feet.y + bodyOffset(body.value),
  }));

  // The dark visor opens from its centre line.
  const visorProps = useAnimatedProps(() =>
    visorFrame(geometryFor(microValue.value), visor.value, body.value),
  );

  // Eyes spring in, then blink (scaleY from each eye's centre).
  const eyeLeftProps = useAnimatedProps(() =>
    eyeFrame(geometryFor(microValue.value), 0, eyes.value, blink.value, glance.value, body.value),
  );
  const eyeRightProps = useAnimatedProps(() =>
    eyeFrame(geometryFor(microValue.value), 1, eyes.value, blink.value, glance.value, body.value),
  );

  // The wordmark layer rises into place; offset is in icon units → dp.
  const wordmarkStyle = useAnimatedStyle(() => ({
    opacity: wordmark.value,
    transform: [{ translateY: ((logoMotion.wordmark.offset * sizeValue.value) / 100) * (1 - wordmark.value) }],
  }));

  // i-dots pop in from their centres after the letters land.
  const dotProps = (index: 0 | 1, progress: number) => {
    'worklet';
    const { xs, y, width, height, radius } = WORDMARK.dots;
    const scale = Math.max(0, progress);
    const w = width * scale;
    const h = height * scale;
    return {
      x: xs[index] + (width - w) / 2,
      y: y + (height - h) / 2,
      width: w,
      height: h,
      rx: radius * scale,
      opacity: Math.min(1, progress * 4),
    };
  };
  const dotLeftProps = useAnimatedProps(() => dotProps(0, dotLeft.value));
  const dotRightProps = useAnimatedProps(() => dotProps(1, dotRight.value));

  return (
    <View
      className="w-full items-center justify-center"
      accessible
      accessibilityRole="image"
      accessibilityLabel="Fix-It logo"
      testID="auth-logo-animation"
    >
      <Animated.View style={[{ width: size, height: size }, containerStyle]}>
        <Svg width="100%" height="100%" viewBox="0 0 100 100">
          <Rect width={100} height={100} rx={CONTAINER_RADIUS} fill={logoColors.container} />
          <AnimatedRect
            animatedProps={bodyProps}
            x={geo.body.x}
            width={geo.body.width}
            height={geo.body.height}
            rx={geo.body.radius}
            fill={logoColors.body}
          />
          <G fill={logoColors.body}>
            <AnimatedRect
              animatedProps={footLeftProps}
              x={geo.feet.xs[0]}
              width={geo.feet.width}
              height={geo.feet.height}
              rx={geo.feet.radius}
            />
            <AnimatedRect
              animatedProps={footRightProps}
              x={geo.feet.xs[1]}
              width={geo.feet.width}
              height={geo.feet.height}
              rx={geo.feet.radius}
            />
          </G>
          <AnimatedRect animatedProps={visorProps} x={geo.visor.x} width={geo.visor.width} fill={logoColors.visor} />
          <AnimatedRect animatedProps={eyeLeftProps} width={geo.eyes.width} fill={logoColors.eyes} />
          <AnimatedRect animatedProps={eyeRightProps} width={geo.eyes.width} fill={logoColors.eyes} />
        </Svg>

        {micro ? null : (
          <Animated.View
            pointerEvents="none"
            style={[{ position: 'absolute', top: 0, left: 0, width: size, height: size }, wordmarkStyle]}
          >
            <Svg width="100%" height="100%" viewBox="0 0 100 100">
              <Path d={WORDMARK.letters} fill={logoColors.wordmark} />
              <AnimatedRect animatedProps={dotLeftProps} fill={logoColors.iDot} />
              <AnimatedRect animatedProps={dotRightProps} fill={logoColors.iDot} />
            </Svg>
          </Animated.View>
        )}
      </Animated.View>
    </View>
  );
}
