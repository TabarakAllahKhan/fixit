import { View } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import { homeBlueMotion } from '@/constants/theme';

interface Props {
  /** Shared 0 ↔ 1 loop from `useLoopingValue`. */
  progress: SharedValue<number>;
  /** Diameter of the dot or node the halo sits behind. */
  size: number;
}

/**
 * The mockup's `breathe` keyframe: a ring behind a dot that grows `spread` dp
 * while it fades out. At rest (progress 0) it sits hidden under the dot.
 */
export function Halo({ progress, size }: Props) {
  const { spread, opacityFrom } = homeBlueMotion.halo;
  const animated = useAnimatedStyle(() => ({
    opacity: opacityFrom * (1 - progress.value),
    transform: [{ scale: 1 + ((2 * spread) / size) * progress.value }],
  }));

  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', width: size, height: size }, animated]}>
      <View className="h-full w-full rounded-full bg-auth-brand" />
    </Animated.View>
  );
}
