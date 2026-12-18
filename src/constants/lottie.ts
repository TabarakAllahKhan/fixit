/*
 * Lottie animations of the blue screens. Exported from the approved mockups
 * (`mockups/home-blue/lottie-anims.js`: avatarRing, sparkle, lock, signOut,
 * photo; Appliance details: washerSpin, steam, trash; Scanner: scanBeam, orb, photoLight) as Bodymovin JSON, 60 fps.
 * The `issue…` tile icons come from the same file (`intake-issues.html`).
 * The `chat…` ones (attach, flag, check, confetti, typing, sparkleBrand) come from
 * `chat-combined.html`. The `art…` picture loops come from `mockups/home-blue/appliance-loops.js`.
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
  scanBeam: require('../../assets/lottie/scanBeam.json'),
  orb: require('../../assets/lottie/orb.json'),
  photoLight: require('../../assets/lottie/photoLight.json'),
  issuePower: require('../../assets/lottie/issuePower.json'),
  issueErrorCode: require('../../assets/lottie/issueErrorCode.json'),
  issueNoise: require('../../assets/lottie/issueNoise.json'),
  issueTemperature: require('../../assets/lottie/issueTemperature.json'),
  chatAttach: require('../../assets/lottie/chatAttach.json'),
  chatFlag: require('../../assets/lottie/chatFlag.json'),
  chatCheck: require('../../assets/lottie/chatCheck.json'),
  chatConfetti: require('../../assets/lottie/chatConfetti.json'),
  chatTyping: require('../../assets/lottie/chatTyping.json'),
  chatSparkleBrand: require('../../assets/lottie/chatSparkleBrand.json'),
  artFridge: require('../../assets/lottie/artFridge.json'),
  artDishwasher: require('../../assets/lottie/artDishwasher.json'),
  artAc: require('../../assets/lottie/artAc.json'),
  artMicro: require('../../assets/lottie/artMicro.json'),
  artTv: require('../../assets/lottie/artTv.json'),
  artOven: require('../../assets/lottie/artOven.json'),
  artDryer: require('../../assets/lottie/artDryer.json'),
  artPlug: require('../../assets/lottie/artPlug.json'),
} as const;

export type LottieName = keyof typeof lottieSources;
