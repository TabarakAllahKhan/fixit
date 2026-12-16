import { View } from 'react-native';
import { ApplianceArt, type ApplianceArtKind } from '@/components/auth/ApplianceArt';
import { LottieIcon } from '@/components/profile/LottieIcon';
import type { LottieName } from '@/constants/lottie';

/** Loops drawn on the art's own 120-unit canvas; washer and kettle have their own placed loops. */
const ART_LOOPS: Partial<Record<ApplianceArtKind, LottieName>> = {
  fridge: 'artFridge',
  dishwasher: 'artDishwasher',
  ac: 'artAc',
  micro: 'artMicro',
  tv: 'artTv',
  oven: 'artOven',
  dryer: 'artDryer',
  plug: 'artPlug',
};

/** The full-canvas loop to lay over a picture of the same size. */
export function ApplianceArtLoop({ kind, size }: { kind: ApplianceArtKind; size: number }) {
  const name = ART_LOOPS[kind];
  if (!name) return null;
  return (
    <View className="absolute left-[0px] top-[0px]">
      <LottieIcon key={name} name={name} size={size} />
    </View>
  );
}

/**
 * An appliance picture with its loop on top: the swirl in the washer's door,
 * the steam over the kettle, or the kind's full-canvas loop. Positions are fractions of `size`, so they hold at any picture size.
 */
export function AnimatedApplianceArt({ kind, size }: { kind: ApplianceArtKind; size: number }) {
  // The washer's door glass: centre (60, 70), diameter 44 of the 120-unit art.
  const glass = Math.round((size * 44) / 120);
  const steam = Math.round(size * 0.375);

  return (
    <View style={{ width: size, height: size }}>
      <ApplianceArt kind={kind} size={size} />
      <ApplianceArtLoop kind={kind} size={size} />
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
