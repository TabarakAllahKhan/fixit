import { View } from 'react-native';
import { ApplianceArt, type ApplianceArtKind } from '@/components/auth/ApplianceArt';
import { LottieIcon } from '@/components/profile/LottieIcon';

/**
 * An appliance picture with the Appliance details loops on top: the swirl in
 * the washer's door and the steam over the kettle. Other kinds stay still.
 * Positions are fractions of `size`, so they hold at any picture size.
 */
export function AnimatedApplianceArt({ kind, size }: { kind: ApplianceArtKind; size: number }) {
  // The washer's door glass: centre (60, 70), diameter 44 of the 120-unit art.
  const glass = Math.round((size * 44) / 120);
  const steam = Math.round(size * 0.375);

  return (
    <View style={{ width: size, height: size }}>
      <ApplianceArt kind={kind} size={size} />
      {kind === 'washer' ? (
        <View
          className="absolute overflow-hidden rounded-full"
          style={{ left: (size - glass) / 2, top: (size * 70) / 120 - glass / 2, width: glass, height: glass }}
        >
          <LottieIcon name="washerSpin" size={glass} />
        </View>
      ) : null}
      {kind === 'kettle' ? (
        // Low enough to keep the wisps clear of the text above the picture.
        <View className="absolute" style={{ left: size * 0.16, top: -size * 0.12 }}>
          <LottieIcon name="steam" size={steam} />
        </View>
      ) : null}
    </View>
  );
}
