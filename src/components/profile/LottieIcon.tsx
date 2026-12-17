import { useCallback, useRef } from 'react';
import { View } from 'react-native';
import LottieView from 'lottie-react-native';
import { useFocusEffect } from 'expo-router';
import { useReducedMotion } from 'react-native-reanimated';
import { lottieSources, type LottieName } from '@/constants/lottie';
import { profileBlueMotion } from '@/constants/theme';

interface Props {
  name: LottieName;
  /** Width and height in dp; the animation scales to fit. */
  size: number;
  /** Only for a composition that is not square. */
  height?: number;
}

/**
 * One of the mockup's Lottie animations. It loops only while its screen is
 * focused and shows a still frame under reduced motion (the mockup's
 * `goToAndStop(totalFrames / 2)`). Decorative, so hidden from screen readers.
 */
export function LottieIcon({ name, size, height = size }: Props) {
  const reduceMotion = useReducedMotion();
  const ref = useRef<LottieView>(null);

  useFocusEffect(
    useCallback(() => {
      if (reduceMotion) return undefined;
      ref.current?.play();
      return () => ref.current?.pause();
    }, [reduceMotion]),
  );

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={{ width: size, height }}
    >
      <LottieView
        ref={ref}
        source={lottieSources[name]}
        loop
        autoPlay={!reduceMotion}
        progress={reduceMotion ? profileBlueMotion.stillProgress : undefined}
        style={{ width: size, height }}
      />
    </View>
  );
}
