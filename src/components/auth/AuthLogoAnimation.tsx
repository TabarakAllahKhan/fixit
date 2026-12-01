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
const AnimatedPath = Animated.createAnimatedComponent(Path);

/*
 * Geometry of the approved V2 logo (Penpot "Brand Assets", rev 4.1) in a
 * 100 × 100 icon space; identical to assets/brand/*.svg. Layer names follow the
 * Penpot layers. `micro` is the text-free micro-mark used at ≤ 32dp.
 */
const GEOMETRY = {
  full: {
    controlPanel: { x: 24, y: 9, width: 52, height: 14, radius: 4, dialRadius: 3.5, dialsX: [33, 43], dialY: 16 },
    body: { x: 24, y: 26, width: 52, height: 30, radius: 6 },
    feet: { xs: [30, 62], y: 84, width: 8, height: 6, radius: 2 },
    visor: { x: 30, y: 30, width: 40, height: 22 },
    eyes: { xs: [40, 54], y: 36, width: 6, height: 10 },
  },
  micro: {
    controlPanel: { x: 24, y: 18, width: 52, height: 14, radius: 4, dialRadius: 3.5, dialsX: [33, 43], dialY: 25 },
    body: { x: 24, y: 36, width: 52, height: 40, radius: 6 },
    feet: { xs: [30, 62], y: 74, width: 8, height: 8, radius: 2 },
    visor: { x: 31, y: 43, width: 38, height: 26 },
    eyes: { xs: [39, 54], y: 50, width: 7, height: 12 },
  },
} as const;

type Geometry = (typeof GEOMETRY)[keyof typeof GEOMETRY];

const CONTAINER_RADIUS = 22.5;

/*
 * "fixit" outlined from Manrope ExtraBold 800 (−2% tracking) with dotless i's,
 * placed in icon space (ink 25.2–74.79 × 59–79.13). The i-dots are separate
 * layers so they can animate on their own.
 */
const WORDMARK = {
  letters:
    'M27.5 78.84V64.32Q27.5 63.76 27.52 63.06Q27.55 62.36 27.74 61.64Q27.94 60.93 28.47 60.35Q29.14 59.6 29.93 59.31Q30.72 59.04 31.47 59.02Q32.21 59 32.73 59H34.54V61.97H32.87Q32.01 61.97 31.58 62.41Q31.17 62.85 31.17 63.45V78.84ZM25.2 67.1V64.27H34.54V67.1ZM36.82 78.84V64.27H40.49V78.84ZM42.36 78.84L47.56 71.48 42.46 64.27H46.78L49.7 68.58L52.56 64.27H56.88L51.78 71.48L57.02 78.84H52.7L49.7 74.36L46.68 78.84ZM58.88 78.84V64.27H62.56V78.84ZM74.79 78.84Q73.28 79.13 71.83 79.09Q70.37 79.06 69.23 78.58Q68.1 78.1 67.5 77.03Q66.96 76.04 66.93 75Q66.9 73.97 66.9 72.66V60.22H70.58V72.44Q70.58 73.3 70.6 73.98Q70.62 74.66 70.88 75.06Q71.36 75.84 72.43 75.9Q73.5 75.97 74.79 75.8ZM64.42 67.1V64.27H74.79V67.1Z',
  dots: { xs: [36.82, 58.88], y: 59, width: 3.67, height: 3.24, radius: 0.81 },
} as const;

/** Control panel with two dial cut-outs (even-odd fill), shifted by `dy`. */
function controlPanelPath(geo: Geometry, dy: number) {
  'worklet';
  const { x, y, width, height, radius: r, dialRadius: d, dialsX, dialY } = geo.controlPanel;
  const top = y + dy;
  const bottom = top + height;
  const right = x + width;
  const cy = dialY + dy;
  let path =
    `M${x + r} ${top}H${right - r}A${r} ${r} 0 0 1 ${right} ${top + r}` +
    `V${bottom - r}A${r} ${r} 0 0 1 ${right - r} ${bottom}` +
    `H${x + r}A${r} ${r} 0 0 1 ${x} ${bottom - r}V${top + r}A${r} ${r} 0 0 1 ${x + r} ${top}Z`;
  for (const cx of dialsX) {
    path += `M${cx - d} ${cy}A${d} ${d} 0 1 0 ${cx + d} ${cy}A${d} ${d} 0 1 0 ${cx - d} ${cy}Z`;
  }
  return path;
}

interface Props {
  /** Rendered logo size (square) in density-independent pixels. */
  size?: number;
  /** Playback-rate multiplier for the ≈1.1s entrance (1 = approved timing). */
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
  /** Eyes glance side to side while the AI is working. */
  thinking?: boolean;
}

/**
 * Animated Fixit logo, V2 "Visor Appliance with integrated wordmark"
 * (react-native-svg + Reanimated). All motion runs on the UI thread;
 * reduced-motion users see the final frame. At ≤ 32dp the text-free
 * micro-mark is drawn instead, because the wordmark is not legible there.
 */
export function AuthLogoAnimation({ size = 128, speed = 1, thinking = false }: Props) {
  const reduceMotion = useReducedMotion();
  const micro = size <= logoMicroMaxSize;
  const geo: Geometry = micro ? GEOMETRY.micro : GEOMETRY.full;
  const start = reduceMotion ? 1 : 0;

  const container = useSharedValue(start);
  const body = useSharedValue(start);
  const panel = useSharedValue(start);
  const visor = useSharedValue(start);
  const eyes = useSharedValue(start);
  const wordmark = useSharedValue(start);
  const dotLeft = useSharedValue(start);
  const dotRight = useSharedValue(start);
  const glance = useSharedValue(0);

  // Entrance: runs once on mount. Typing, validation or loading state in the
  // parent never restarts it because none of them change these inputs.
  useEffect(() => {
    const values = [container, body, panel, visor, eyes, wordmark, dotLeft, dotRight];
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
    panel.value = withDelay(t(m.controlPanel.delay), withTiming(1, { duration: t(m.controlPanel.duration), easing: easeOut }));
    visor.value = withDelay(t(m.visor.delay), withTiming(1, { duration: t(m.visor.duration), easing: easeOut }));
    eyes.value = withDelay(t(m.eyes.delay), withSpring(1, m.eyes.spring));
    wordmark.value = withDelay(t(m.wordmark.delay), withTiming(1, { duration: t(m.wordmark.duration), easing: easeOut }));
    dotLeft.value = withDelay(t(m.iDots.delay), withSpring(1, m.iDots.spring));
    dotRight.value = withDelay(t(m.iDots.delay + m.iDots.stagger), withSpring(1, m.iDots.spring));
  }, [reduceMotion, speed, container, body, panel, visor, eyes, wordmark, dotLeft, dotRight]);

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

  const bodyOffset = () => {
    'worklet';
    return logoMotion.body.offset * (1 - body.value);
  };

  const panelProps = useAnimatedProps(
    () => ({
      d: controlPanelPath(geo, logoMotion.controlPanel.offset * (1 - panel.value)),
      opacity: panel.value,
    }),
    [geo],
  );
  const bodyProps = useAnimatedProps(() => ({ y: geo.body.y + bodyOffset() }), [geo]);
  const footLeftProps = useAnimatedProps(() => ({ y: geo.feet.y + bodyOffset() }), [geo]);
  const footRightProps = useAnimatedProps(() => ({ y: geo.feet.y + bodyOffset() }), [geo]);

  const visorProps = useAnimatedProps(() => {
    const height = geo.visor.height * visor.value;
    return {
      y: geo.visor.y + (geo.visor.height - height) / 2 + bodyOffset(),
      height,
      rx: height / 2,
    };
  }, [geo]);

  const eyeProps = (index: 0 | 1) => {
    'worklet';
    const scale = logoMotion.eyes.fromScale + (1 - logoMotion.eyes.fromScale) * eyes.value;
    const height = Math.max(0, geo.eyes.height * scale);
    return {
      x: geo.eyes.xs[index] + glance.value,
      y: geo.eyes.y + (geo.eyes.height - height) / 2 + bodyOffset(),
      height,
      rx: Math.min(geo.eyes.width / 2, height / 2),
      opacity: Math.min(1, eyes.value * 5),
    };
  };
  const eyeLeftProps = useAnimatedProps(() => eyeProps(0), [geo]);
  const eyeRightProps = useAnimatedProps(() => eyeProps(1), [geo]);

  // The wordmark layer rises into place; offset is in icon units → dp.
  const wordmarkStyle = useAnimatedStyle(() => ({
    opacity: wordmark.value,
    transform: [{ translateY: ((logoMotion.wordmark.offset * size) / 100) * (1 - wordmark.value) }],
  }), [size]);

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
          <AnimatedPath animatedProps={panelProps} fill={logoColors.body} fillRule="evenodd" />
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
