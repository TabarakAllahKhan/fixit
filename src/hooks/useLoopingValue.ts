import { useCallback } from 'react';
import { useFocusEffect } from 'expo-router';
import {
  Easing,
  cancelAnimation,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

interface Options {
  /** Duration of one direction (0 → 1, then 1 → 0), in ms. */
  half: number;
  /** Delay before the first cycle, in ms. */
  delay?: number;
  /** Progress to hold under reduced motion. */
  rest: number;
}

/**
 * A 0 ↔ 1 ambient loop on the UI thread (inOut sine, repeats forever). It runs
 * only while the screen is focused and is cancelled on blur; under reduced
 * motion it stays at `rest`. Only the loops approved in CLAUDE.md §4 use it.
 */
export function useLoopingValue({ half, delay = 0, rest }: Options): SharedValue<number> {
  const reduceMotion = useReducedMotion();
  const progress = useSharedValue(rest);

  useFocusEffect(
    useCallback(() => {
      if (reduceMotion) {
        progress.set(rest);
        return undefined;
      }

      const timing = { duration: half, easing: Easing.inOut(Easing.sin) };
      progress.set(0);
      progress.set(
        withDelay(delay, withRepeat(withSequence(withTiming(1, timing), withTiming(0, timing)), -1)),
      );
      return () => cancelAnimation(progress);
    }, [reduceMotion, half, delay, rest, progress]),
  );

  return progress;
}
