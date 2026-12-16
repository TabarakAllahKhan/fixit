/*
 * Lottie animations of the blue screens. Exported from the approved mockups
 * (`mockups/home-blue/lottie-anims.js`: avatarRing, sparkle, lock, signOut,
 * photo; Appliance details: washerSpin, steam, trash) as Bodymovin JSON, 60 fps.
 */
export const lottieSources = {
  avatarRing: require('../../assets/lottie/avatarRing.json'),
  sparkle: require('../../assets/lottie/sparkle.json'),
  lock: require('../../assets/lottie/lock.json'),
  signOut: require('../../assets/lottie/signOut.json'),
  photo: require('../../assets/lottie/photo.json'),
  washerSpin: require('../../assets/lottie/washerSpin.json'),
  steam: require('../../assets/lottie/steam.json'),
  trash: require('../../assets/lottie/trash.json'),
} as const;

export type LottieName = keyof typeof lottieSources;
