/*
 * Lottie animations of the blue Profile. Exported from the approved mockup
 * (`mockups/home-blue/lottie-anims.js`: avatarRing, sparkle, lock, signOut,
 * photo) as Bodymovin JSON, 60 fps.
 */
export const lottieSources = {
  avatarRing: require('../../assets/lottie/avatarRing.json'),
  sparkle: require('../../assets/lottie/sparkle.json'),
  lock: require('../../assets/lottie/lock.json'),
  signOut: require('../../assets/lottie/signOut.json'),
  photo: require('../../assets/lottie/photo.json'),
} as const;

export type LottieName = keyof typeof lottieSources;
