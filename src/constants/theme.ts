export const colors = {
  // Approved Fixit tokens (Penpot "Brand Assets" + "Auth" library colors).
  // Mirrored in tailwind.config.js under the same semantic names.
  brand: '#176B5B',
  brandPressed: '#12574A',
  brandSoft: '#E8F2EF',
  ivory: '#F6F8F5',

  // Text roles (Tailwind: text-primary / text-secondary / text-muted / text-on-brand).
  textPrimary: '#192722',
  textSecondary: '#68756E',
  textMuted: '#8A9590',
  textOnBrand: '#FFFFFF',
  /** Resting input outline: 3.1:1 on white (WCAG UI-component contrast). */
  borderInput: '#8A9590',
  /** Error text: 5.7:1 on white, 5.2:1 on errorSoft. `error` stays for strokes/icons. */
  errorStrong: '#B23F36',

  background: '#F6F8F5',
  surface: '#FFFFFF',
  surfaceAlt: '#FBFCFA',
  heading: '#192722',
  text: '#192722',
  secondary: '#68756E',
  muted: '#8A9590',
  border: '#E7ECE8',
  borderStrong: '#D3DDD7',
  accent: '#D6ED83',
  accentSoft: '#F3F9DD',
  success: '#27845B',
  warning: '#E6A23C',
  /** Tint behind the "diagnosis in progress" status dot (Penpot Home 01). */
  warningSoft: '#FBF1DD',
  error: '#D85C52',
  errorSoft: '#FDF0EF',
  white: '#FFFFFF',
  overlay: 'rgba(25, 39, 34, 0.35)',

  // Home-screen palette. Named tokens keep the new surfaces consistent and
  // avoid scattering one-off hex values through the redesigned screen.
  forest: '#1B5E4A',
  forestDeep: '#164E3E',
  lime: '#D9EE7E',
  canvas: '#F7F8F6',
  ink: '#141D1A',
  mist: '#E4E9E6',
  heroSubtitle: '#CBE0D8',
  cardBorder: '#E2E8E4',
  bannerAmber: '#E59A24',
  bannerAmberSoft: '#FDF3E1',
  bannerSubtitle: '#5C6B64',
  secondaryFill: 'rgba(255,255,255,0.12)',
  secondaryBorder: 'rgba(255,255,255,0.22)',
} as const;

/**
 * Fills for the approved V2 logo (Penpot "Brand Assets", rev 5). SVG props
 * cannot use className. Roles map to the named Penpot layers.
 */
export const logoColors = {
  container: colors.brand,
  /** Visor head (appliance body) and feet. */
  body: colors.background,
  visor: colors.heading,
  eyes: colors.accent,
  /** Outlined "fixit" letters inside the icon. */
  wordmark: colors.background,
  /** The two i-dots echo the eyes. */
  iDot: colors.accent,
} as const;

/**
 * Approved V2 rev 5 logo motion (≈1.0s entrance, UI thread). Delays and
 * durations are in ms, offsets in 100-unit icon space; springs use Reanimated
 * config.
 */
export const logoMotion = {
  container: { delay: 0, duration: 240, fromScale: 0.96 },
  /** Visor head (body, visor, eyes, feet) rises into place. */
  body: { delay: 0, offset: 4, spring: { damping: 18, stiffness: 180 } },
  visor: { delay: 180, duration: 280 },
  eyes: { delay: 420, fromScale: 0.2, spring: { damping: 14, stiffness: 200 } },
  wordmark: { delay: 560, duration: 240, offset: 4 },
  iDots: { delay: 800, stagger: 70, spring: { damping: 12, stiffness: 260 } },
  /**
   * Eye blink: scaleY 1 → `closedScale` → 1 from each eye's centre
   * (close + hold + open ≈ 180ms). First blink right after the entrance, then
   * calm blinks at `idleGaps`; `thinkingGaps` (ending in a double blink) while
   * the AI is working. Gaps cycle in order, so the rhythm feels unmechanical.
   */
  blink: {
    closedScale: 0.12,
    close: 70,
    hold: 40,
    open: 70,
    firstDelay: 1000,
    idleGaps: [4200, 6100, 5200],
    thinkingGaps: [1600, 2400, 1900],
    doubleGap: 140,
  },
  thinking: { offset: 3, duration: 600 },
} as const;

/**
 * At or below this size (dp) the text-free micro-mark replaces the full logo.
 * 36 covers the auth header mark (approved Penpot "Auth — 02 Login").
 */
export const logoMicroMaxSize = 36;

/**
 * Approved auth-screen motion (Penpot "Auth — 05 Motion Spec"). ms; offsets
 * in dp. Runs on the UI thread; skipped entirely under reduced motion.
 */
export const authMotion = {
  title: { delay: 0, duration: 220, offset: 8 },
  sheet: { delay: 180, duration: 300, offset: 36 },
  /** Tab switch: pill slide + sheet layout change (cubic ease-out, no bounce). */
  switcher: { duration: 240 },
  layout: { duration: 240 },
  /** Tab switch cross-fades: form fields and heading text (opacity only). */
  fields: { duration: 180 },
  heading: { duration: 140 },
  field: { duration: 160 },
} as const;

/** Switcher label type (Tailwind `text-body`) for animated text, which cannot use className. */
export const switcherLabel = { fontSize: 14, lineHeight: 20 } as const;

/**
 * Elevations from the approved Penpot boards. RN 0.76+ `boxShadow` works on
 * iOS, Android and web; mirrored in tailwind.config.js `boxShadow`.
 */
export const shadows = {
  /** Form sheet: 0 -8 32 heading @ 5%. */
  sheet: { boxShadow: '0px -8px 32px 0px rgba(25, 39, 34, 0.05)' },
  /** Brand CTA: 0 8 16 brand @ 18%. */
  cta: { boxShadow: '0px 8px 16px 0px rgba(23, 107, 91, 0.18)' },
  /** Welcome action bar: 0 12 32 heading @ 8%. */
  actionBar: { boxShadow: '0px 12px 32px 0px rgba(25, 39, 34, 0.08)' },
  /** Active switcher segment: 0 4 12 heading @ 8%. */
  segment: { boxShadow: '0px 4px 12px 0px rgba(25, 39, 34, 0.08)' },
  /** Focused input ring: 4dp brandSoft spread. */
  focusRing: { boxShadow: '0px 0px 0px 4px #E8F2EF' },
  /** Home cards (Penpot Home 01): 0 2 8 heading @ 6%. */
  card: { boxShadow: '0px 2px 8px 0px rgba(25, 39, 34, 0.06)' },
  /** Hero scan CTA (lime pill on brand): 0 6 14 deep-brand @ 45%. */
  heroCta: { boxShadow: '0px 6px 14px 0px rgba(11, 63, 52, 0.45)' },
  /** Appliance overflow menu: 0 8 24 heading @ 16%. */
  menu: { boxShadow: '0px 8px 24px 0px rgba(25, 39, 34, 0.16)' },
  /** Floating tab dock (Penpot Home Rev 3): tight contact shadow plus a soft lift. */
  dock: {
    boxShadow: '0px 1px 2px 0px rgba(25, 39, 34, 0.08), 0px 6px 16px 0px rgba(25, 39, 34, 0.12)',
  },
} as const;

/**
 * Approved Home motion (Penpot "Home — 04 Motion Spec"). ms; offsets in dp.
 * Everything runs on the UI thread and is skipped under reduced motion.
 */
export const homeMotion = {
  /** Staggered entrance, 0–480 ms; easing Easing.out(Easing.cubic). */
  entrance: {
    header: { delay: 0, duration: 240, offset: 12 },
    hero: { delay: 40, duration: 280, offset: 16 },
    scan: { delay: 100, duration: 260, offset: 16 },
    details: { delay: 130, duration: 260, offset: 16 },
    active: { delay: 190, duration: 260, offset: 16 },
    past: { delay: 220, duration: 260, offset: 12 },
    issues: { delay: 230, duration: 250, offset: 12 },
  },
  /** Cards appearing after their data loads: opacity only. */
  cardReveal: { delay: 0, duration: 160, offset: 0 },
  /** Tactile press: scale 1 → 0.97 and back. */
  press: {
    scale: 0.97,
    in: { damping: 18, stiffness: 420, mass: 0.5 },
    out: { damping: 14, stiffness: 320, mass: 0.6 },
  },
  /** Ambient loops (focused Home only). `half` is one direction of the loop. */
  beam: {
    half: 2400,
    /** Sweep range as a fraction of the scanner plate height. */
    from: 0.08,
    to: 0.92,
    /** Opacity ramp over sweep progress, so the beam fades in and out at the edges. */
    inputRange: [0, 0.14, 0.86, 1],
    outputRange: [0, 0.6, 0.6, 0],
    rest: { progress: 0.5, opacity: 0.6 },
  },
  glow: { half: 1600, delay: 400, from: 0.55, to: 0.9, rest: 0.7 },
  dot: { half: 1600, scaleTo: 1.35, opacityTo: 0.55 },
} as const;

/**
 * Saved Appliances empty state (Penpot "Appliances — 03 Empty state motion spec").
 * The logo floats up `distance` dp and back; `half` is one direction in ms. Runs only
 * while the Appliances tab is focused and the empty state shows; rests under reduced motion.
 */
export const emptyMotion = {
  float: { distance: 8, half: 1600 },
} as const;

/**
 * Bottom sheets (Penpot "Profile — 04 Motion Spec"): slide up with a backdrop
 * fade, and the reverse on close. UI thread; instant under reduced motion.
 * A downward swipe past `dismissDistance` (dp) or `dismissVelocity` (dp/s)
 * closes; anything less springs back without bouncing past the resting edge.
 */
export const sheetMotion = {
  duration: 240,
  dismissDistance: 60,
  dismissVelocity: 500,
  snapBack: { damping: 20, stiffness: 220, overshootClamping: true },
} as const;

/**
 * Toast (Penpot "Delete — 12 Flow & behaviour spec"): fades in once, stays
 * `visible` ms, then leaves. Static under reduced motion.
 */
export const toastMotion = {
  enter: { delay: 0, duration: 160, offset: 0 },
  visible: 4000,
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
  screen: 24,
} as const;

export const radius = {
  sm: 10,
  md: 14,
  card: 16,
  lg: 18,
  xl: 24,
  /** Approved Home hero card (Penpot Home 01); Tailwind `rounded-hero`. */
  hero: 24,
  /** Floating tab dock (Penpot Home 01); Tailwind `rounded-dock`. */
  dock: 24,
  /** Small icon badge on Home cards; Tailwind `rounded-badge`. */
  badge: 10,
  /** Chat message bubbles (Penpot "Diagnosis Chat"); Tailwind `rounded-bubble`. */
  bubble: 20,
  /** Chat composer input; Tailwind `rounded-composer`. */
  composer: 24,
  pill: 999,
} as const;

/**
 * Approved Home type roles (Penpot Home 01–03): size / line height / tracking.
 * Mirrored in tailwind.config.js `fontSize` under the same names, for values
 * className cannot reach (e.g. measured text).
 */
export const homeType = {
  eyebrow: { fontSize: 11, lineHeight: 14, letterSpacing: 1.2 },
  status: { fontSize: 11, lineHeight: 13, letterSpacing: 0.4 },
  bodySm: { fontSize: 13, lineHeight: 18 },
  cardTitle: { fontSize: 15, lineHeight: 20 },
  sectionTitle: { fontSize: 17, lineHeight: 22 },
  username: { fontSize: 20, lineHeight: 25 },
  heroTitle: { fontSize: 22, lineHeight: 28 },
  heroTitleCompact: { fontSize: 20, lineHeight: 24 },
} as const;

/** Chat message text (Penpot "Diagnosis Chat"); Tailwind `text-chat`. */
export const chatType = { fontSize: 15, lineHeight: 22 } as const;

/**
 * Listening pulse on the chat mic (Penpot "Chat — 05 States & motion reference"):
 * a lime ring grows to `scaleTo` while fading out, only while listening. UI thread;
 * under reduced motion the ring rests at `rest`.
 */
export const micMotion = {
  pulse: { duration: 1200, scaleTo: 1.35, opacityFrom: 0.5 },
  rest: { scale: 1.18, opacity: 0.5 },
} as const;

/**
 * NativeWind class for the list-style appliance row (Appliances screen). Home
 * itself no longer uses this: its cards are styled with token classes. Pressable
 * base styles must come from `className` in this SDK/NativeWind combination;
 * `style` is reserved for the transient pressed state.
 */
export const homeClassName = {
  listCard:
    'flex-row items-center justify-between rounded-[16px] border border-[#E2E8E4] bg-white p-[14px]',
} as const;

export const fontFamily = {
  regular: 'Manrope_400Regular',
  medium: 'Manrope_500Medium',
  semiBold: 'Manrope_600SemiBold',
  bold: 'Manrope_700Bold',
} as const;

export const type = {
  title: {
    fontFamily: fontFamily.bold,
    fontSize: 32,
    lineHeight: 38,
    letterSpacing: -0.8,
    color: colors.heading,
  },
  subtitle: {
    fontFamily: fontFamily.regular,
    fontSize: 16,
    lineHeight: 24,
    color: colors.secondary,
  },
  label: {
    fontFamily: fontFamily.semiBold,
    fontSize: 13,
    lineHeight: 18,
    color: colors.heading,
  },
  body: {
    fontFamily: fontFamily.regular,
    fontSize: 15,
    lineHeight: 22,
    color: colors.text,
  },
  button: {
    fontFamily: fontFamily.semiBold,
    fontSize: 16,
    lineHeight: 20,
    color: colors.white,
  },
  caption: {
    fontFamily: fontFamily.medium,
    fontSize: 13,
    lineHeight: 18,
    color: colors.secondary,
  },
} as const;

/**
 * Blue-theme tokens for Welcome, Log in, Sign up and Account created, from the
 * approved mockup `mockups/home-blue/auth-combined.html` (2026-12-15). Scoped
 * with `auth` so screens not yet redesigned keep the tokens above. Mirrored in
 * tailwind.config.js as `auth-*`.
 */
export const authColors = {
  brand: '#0B5CF0',
  brandPressed: '#0848C4',
  brandDeep: '#0638B5',
  brandSoft: '#EAF1FF',
  /** Badge behind the "Password reset" check (`resetDone`). */
  brandTint: '#E5EEFF',
  /** Fill of a disabled CTA (`.submit.off`). */
  brandOff: '#C9D6F0',
  brandLight: '#1D74FF',
  accent: '#3FB8FF',
  online: '#5CF2A0',
  onBrand: '#FFFFFF',
  onBrandMuted: 'rgba(255, 255, 255, 0.85)',
  surface: '#FFFFFF',
  background: '#F2F5FB',
  border: '#E1E7F2',
  textPrimary: '#0B1B3F',
  textSecondary: '#45536F',
  textMuted: '#5E6B88',
  success: '#0E7A3E',
  successBright: '#12A150',
  successSoft: '#E3F6EA',
  /** Border and fill of a field read clearly from a sticker. */
  successBorder: '#9CD8B3',
  successWash: '#F6FCF8',
  warning: '#9A5806',
  warningBright: '#E28A08',
  warningSoft: '#FFF3DD',
  /** Border and fill of a filled-in reading the user should check. */
  warningBorder: '#F0C27A',
  warningWash: '#FFFAF1',
  /** Unresolved and abandoned marks (`.badge.unres`). */
  neutral: '#9AA6BD',
  error: '#C42A1E',
  errorSoft: '#FDE8E6',
  /** Fill of a field with an error (`.pwbox.bad`). */
  errorWash: '#FFF8F7',
} as const;

/**
 * Sticker scanner camera (approved mockup `mockups/home-blue/scanner.html`,
 * Concept B). Colours otherwise reuse `authColors`; these sit on the live
 * preview. Mirrored in tailwind.config.js as `scan-*`.
 */
export const scanColors = {
  camera: '#05091A',
  scrim: 'rgba(5, 9, 26, 0.55)',
  barFade: 'rgba(5, 9, 26, 0.75)',
  pill: 'rgba(5, 18, 52, 0.55)',
  glass: 'rgba(255, 255, 255, 0.16)',
  glassSoft: 'rgba(255, 255, 255, 0.12)',
  glassBorder: 'rgba(255, 255, 255, 0.25)',
  stepTrack: 'rgba(255, 255, 255, 0.25)',
  stepText: 'rgba(255, 255, 255, 0.75)',
  hotspotHalo: 'rgba(63, 184, 255, 0.35)',
  thumb: '#22355E',
  /** Dim over a photo that is being read. */
  photoShade: 'rgba(5, 18, 52, 0.35)',
} as const;

/** Elevations from the same mockup; mirrored in tailwind.config.js `boxShadow`. */
export const authShadows = {
  cta: { boxShadow: '0px 12px 28px 0px rgba(11, 92, 240, 0.35)' },
  actionBar: { boxShadow: '0px 16px 36px 0px rgba(3, 20, 80, 0.3)' },
  sheet: { boxShadow: '0px -18px 40px 0px rgba(3, 20, 80, 0.18)' },
  segment: { boxShadow: '0px 6px 14px 0px rgba(3, 20, 80, 0.25)' },
  tile: { boxShadow: '0px 10px 22px 0px rgba(3, 20, 80, 0.3)' },
  satellite: { boxShadow: '0px 12px 24px 0px rgba(3, 20, 80, 0.35)' },
  card: { boxShadow: '0px 24px 50px 0px rgba(0, 10, 40, 0.45)' },
  dialCore: {
    boxShadow: '0px 0px 0px 10px rgba(255, 255, 255, 0.14), 0px 20px 40px 0px rgba(3, 20, 80, 0.35)',
  },
  createdCore: {
    boxShadow:
      '0px 0px 0px 10px rgba(255, 255, 255, 0.14), 0px 0px 0px 26px rgba(255, 255, 255, 0.07), 0px 20px 40px 0px rgba(3, 20, 80, 0.35)',
  },
  focusRing: { boxShadow: '0px 0px 0px 4px rgba(11, 92, 240, 0.12)' },
} as const;

/**
 * Blue Home (approved mockup `mockups/home-blue/home-combined.html`, 2026-12-14,
 * revised 2026-12-15). Colours reuse `authColors`; these are the extras.
 */
export const homeBlueColors = {
  /** Appliance picture tile gradient (`.appl-tile`, 160deg). */
  tileFrom: '#F4F8FF',
  tileTo: '#DDE9FF',
  /** Opacity of the eight tick marks around the dial. */
  tickOpacity: 0.35,
} as const;

/** Elevations of the blue Home; mirrored in tailwind.config.js `boxShadow`. */
export const homeBlueShadows = {
  card: { boxShadow: '0px 8px 24px 0px rgba(11, 40, 110, 0.07)' },
  logoTile: { boxShadow: '0px 6px 16px 0px rgba(3, 20, 80, 0.3)' },
  dialIcon: { boxShadow: '0px 6px 12px 0px rgba(6, 56, 181, 0.3)' },
  /** Tab dock (`.tabbar`). */
  dock: { boxShadow: '0px 12px 32px 0px rgba(11, 40, 110, 0.14)' },
} as const;

/**
 * Tab dock placement (`.tabbar`): 64dp tall, 16dp off the screen edge. A bottom
 * inset larger than a home indicator (Android button navigation) lifts it clear.
 */
export const tabDock = {
  height: 64,
  /** Clearance above the bar. */
  gap: 8,
  bottom: (inset: number) => (inset > 34 ? inset + 8 : 16),
} as const;

/**
 * Motion of the blue Home, in ms. The entrance plays once (mockup `.rise`, 0.7s,
 * 80ms stagger). The halo is the mockup's `breathe` keyframe on the LIVE dot and
 * the current timeline step: a ring that grows `spread` dp while it fades out;
 * `half` is one direction. It loops only while Home is focused (the approved
 * breathing-dot loop) and rests under reduced motion.
 */
export const homeBlueMotion = {
  entrance: {
    bar: { delay: 0, duration: 700, offset: 16 },
    greeting: { delay: 80, duration: 700, offset: 16 },
    dial: { delay: 160, duration: 700, offset: 16 },
    stats: { delay: 240, duration: 700, offset: 16 },
    timeline: { delay: 320, duration: 700, offset: 16 },
  },
  halo: { half: 900, spread: 6, opacityFrom: 0.45 },
  /** The promise card's check draws once. */
  promiseCheck: { duration: 870 },
  /**
   * Home promise card: one cycle of the continuous check loop. The other values
   * are fractions of the cycle; after `tickEnd` the drawn check holds until `fadeStart`.
   */
  promiseCheckLoop: { duration: 2400, ringEnd: 0.42, tickStart: 0.28, tickEnd: 0.6, fadeStart: 0.88 },
} as const;

/**
 * Notifications screen (approved mockup `mockups/home-blue/notifications-screen.html`,
 * 2026-12-15). Colours reuse `authColors`; these are the extras, mirrored in
 * tailwind.config.js as `notify-*`.
 */
export const notificationColors = {
  /** Technician-required card. */
  techBackground: '#FFF8F7',
  techBorder: '#F6C9C4',
  /** Card that was already read. */
  readBackground: '#FBFCFE',
  /** Appliance picture tile gradient (160deg). */
  tileFrom: '#F4F8FF',
  tileTo: '#DBE8FF',
  /** Frosted buttons on the blue header (`.gl`). */
  glass: 'rgba(255, 255, 255, 0.16)',
  glassBorder: 'rgba(255, 255, 255, 0.25)',
  /** Home bell count badge. */
  badge: '#C42A1E',
} as const;

export const notificationShadows = {
  actLive: { boxShadow: '0px 6px 14px 0px rgba(11, 92, 240, 0.25)' },
  actTech: { boxShadow: '0px 6px 14px 0px rgba(196, 42, 30, 0.22)' },
} as const;

/**
 * Notifications motion. The bell swings once while the screen opens (the
 * mockup's `bellSolid`, 60 fps frames) and the red dot pops in after it; nothing
 * loops, and reduced motion shows the final frame.
 */
export const notificationMotion = {
  swing: { frames: [8, 10, 10, 10, 8], degrees: [16, -14, 10, -6, 0], frameMs: 1000 / 60 },
  dot: { startFrame: 40, peakFrame: 52, endFrame: 62, peakScale: 1.25 },
} as const;

/**
 * Blue Profile (approved mockup `mockups/home-blue/profile.html`, 2026-12-14).
 * Colours otherwise reuse `authColors`; these are the extras, mirrored in
 * tailwind.config.js as `profile-*`.
 */
export const profileBlueColors = {
  /** Loading placeholder of an activity number. */
  skeleton: '#E6ECF6',
  /** Large ring drawn behind the header (`.vp-top::after`). */
  ring: 'rgba(255, 255, 255, 0.07)',
  /** FIXIT ACCOUNT pill. */
  eyebrow: 'rgba(255, 255, 255, 0.16)',
  eyebrowBorder: 'rgba(255, 255, 255, 0.28)',
  /** Initials disc (`.avatar-lg`): radial gradient from the top left. */
  avatarFrom: '#FFFFFF',
  avatarTo: '#DBE8FF',
  /** Sheet backdrop (`.scrim`). */
  scrim: 'rgba(5, 18, 52, 0.5)',
} as const;

export const profileBlueShadows = {
  avatar: { boxShadow: '0px 16px 32px 0px rgba(3, 20, 80, 0.35)' },
  badge: { boxShadow: '0px 8px 16px 0px rgba(3, 20, 80, 0.3)' },
  sheet: { boxShadow: '0px -16px 40px 0px rgba(5, 18, 52, 0.2)' },
  danger: { boxShadow: '0px 12px 24px 0px rgba(196, 42, 30, 0.3)' },
} as const;

/**
 * Blue Profile motion. The sections rise once (mockup `.rise`, 0.7 s, 80 ms
 * stagger; the avatar and the FIXIT ACCOUNT row share a step with their
 * neighbours). `activity` is the frame timing of the mockup's Remotion
 * composition (`remotion-activity.js`, 30 fps): a short loading shimmer, then
 * each number counts up while its ring fills, then pops. The shimmer repeats
 * only while the numbers are still loading, for at most `loadingMs`, and rests
 * under reduced motion. `ringLoop` is the Lottie avatar ring and `iconLoop`
 * the other Lottie icons: they play only while Profile is focused (or the sheet
 * is open) and show a still frame under reduced motion.
 */
export const profileBlueMotion = {
  entrance: {
    bar: { delay: 0, duration: 700, offset: 16 },
    avatar: { delay: 80, duration: 700, offset: 16 },
    identity: { delay: 160, duration: 700, offset: 16 },
    activity: { delay: 240, duration: 700, offset: 16 },
    account: { delay: 320, duration: 700, offset: 16 },
    security: { delay: 400, duration: 700, offset: 16 },
  },
  activity: {
    fps: 30,
    loadEnd: 20,
    countFrames: 42,
    /** Second tile starts this many frames after the first. */
    stagger: 6,
    /** Frames after the count ends, for the final pop. */
    tail: 12,
    enterSpring: { damping: 16, stiffness: 140 },
    popSpring: { damping: 9, stiffness: 180 },
    popAmount: 0.08,
    /** Shimmer / spinner cycle while loading, in frames. */
    shimmerFrames: 24,
    /** Four shimmer cycles (24 frames at 30 fps = 800 ms each). */
    loadingCycles: 4,
  },
  /** Lottie still frame (fraction of the animation) under reduced motion. */
  stillProgress: 0.5,
} as const;

/** Gradient stops of the appliance pictures around the Welcome dial (SVG only). */
export const applianceArtColors = {
  body: ['#FFFFFF', '#DCE5F3'],
  steel: ['#F4F7FC', '#C6D2E4'],
  glass: ['#A8DEFF', '#2F86F6', '#0A3A9E'],
  screen: ['#3FB8FF', '#0B5CF0', '#0638B5'],
  outline: '#C5D0E3',
  outlineStrong: '#B8C5DC',
  drum: '#E6ECF7',
  water: '#8FD3FF',
  foot: '#9AA8C0',
  handle: '#7F8EA9',
  base: '#13213F',
  /** Water drop on the dishwasher; also the AC airflow. */
  drop: '#6FC3FF',
  /** Microwave door glass. */
  dark: ['#22355E', '#0A1430'],
  /** AC vent slot, label chip, power light; microwave keypad dots. */
  vent: '#D2DCEB',
  chip: '#E3EAF5',
  power: '#12A150',
  keypad: '#A9B6CC',
  white: '#FFFFFF',
} as const;

/**
 * Motion of the approved blue auth screens, in ms. The dial and floating
 * pictures loop only while Welcome is focused and rest under reduced motion.
 * `confetti`, `check` and `progress` play once; `progress` matches the 900ms
 * sign-up hand-off in `useSignupForm`.
 */
export const authBlueMotion = {
  radar: { sweep: 4000, pulse: 2000 },
  float: { distance: 8, half: 2000, delays: [0, 1300, 2600] },
  confetti: { duration: 2500 },
  check: { duration: 870 },
  progress: { duration: 900 },
  meter: { duration: 280 },
  /** Forgot password tile icons (`lock`, `mail`, `key`): frames at 60 fps, looping while the step is open (still under reduced motion). */
  tile: { lock: { frames: 150 }, mail: { frames: 120 }, key: { frames: 140 } },
  /** `resetDone` (30 fps): dots gather f6–30, badge springs f28, check draws f36–56, 70 frames in all. */
  resetDone: { duration: 2334, gatherStart: 6, gatherEnd: 30, badgeAt: 28, drawStart: 36, drawEnd: 56, frames: 70 },
  /** Welcome acts as the splash screen, then opens Log in. */
  splash: { duration: 2200 },
} as const;

/**
 * Blue Appliance details (approved mockup `mockups/home-blue/appliance-details.html`,
 * 2026-12-15). Colours otherwise reuse `authColors`; these are the extras,
 * mirrored in tailwind.config.js as `details-*`.
 */
export const detailsColors = {
  /** White tile behind the appliance picture (`.ad-art`). */
  art: 'rgba(255, 255, 255, 0.96)',
  /** Outline of the model tag and the "No diagnoses yet" pill on blue. */
  tagBorder: 'rgba(255, 255, 255, 0.24)',
  /** Abandoned / unresolved tiles and pills. */
  neutralSoft: '#ECEFF5',
  warningSoft: '#FFF3DD',
  errorBorder: '#F6C9C4',
  /** Outlined Cancel button of the delete dialog. */
  outline: '#CDD7E8',
  /** Delete dialog backdrop. */
  scrim: 'rgba(5, 14, 40, 0.48)',
} as const;

/** Elevations of the same mockup; mirrored in tailwind.config.js `boxShadow`. */
export const detailsShadows = {
  art: { boxShadow: '0px 0px 0px 10px rgba(255, 255, 255, 0.12), 0px 20px 40px 0px rgba(3, 20, 80, 0.35)' },
  /** 2dp brand outline of the in-progress card, plus the card shadow. */
  current: { boxShadow: '0px 0px 0px 2px #0B5CF0, 0px 8px 24px 0px rgba(11, 40, 110, 0.07)' },
  dialog: { boxShadow: '0px 24px 60px 0px rgba(5, 14, 40, 0.35)' },
  appIcon: { boxShadow: '0px 10px 22px 0px rgba(11, 92, 240, 0.25)' },
} as const;

/**
 * Blue Appliances tab (approved mockup `mockups/home-blue/appliances-combined.html`,
 * 2026-12-14). Colours otherwise reuse `authColors`; these are the extras,
 * mirrored in tailwind.config.js as `appliances-*`.
 */
export const appliancesColors = {
  /** Ring drawn in the spotlight card's corner (`.spot::before`). */
  ring: 'rgba(255, 255, 255, 0.07)',
  /** Spotlight stats strip. */
  glass: 'rgba(255, 255, 255, 0.14)',
  glassBorder: 'rgba(255, 255, 255, 0.22)',
  /** Status pill on the spotlight. */
  pill: 'rgba(255, 255, 255, 0.18)',
  pillBorder: 'rgba(255, 255, 255, 0.3)',
  /** Page dot that is not current. */
} as const;

export const appliancesShadows = {
  spot: { boxShadow: '0px 14px 24px 0px rgba(6, 56, 181, 0.3)' },
  spotCta: { boxShadow: '0px 10px 24px 0px rgba(3, 20, 80, 0.25)' },
} as const;

/** The tab's sections rise once (mockup `.rise`, 0.7 s, 80 ms stagger). */
export const appliancesMotion = {
  entrance: {
    header: { delay: 0, duration: 700, offset: 16 },
    spotlight: { delay: 80, duration: 700, offset: 16 },
    filters: { delay: 160, duration: 700, offset: 16 },
  },
} as const;

/**
 * The stats card's motion: the mockup's `applianceStats` Remotion composition
 * (30 fps frames, plays once, "↻" replays). Reduced motion shows the last frame.
 */
export const detailsMotion = {
  fps: 30,
  saved: 2,
  total: 6,
  last: 10,
  statFrames: 14,
  statRise: 8,
  count: { from: 8, to: 34 },
  line: { from: 4, to: 24 },
  dot: { from: 30, stagger: 6, spring: { damping: 10, stiffness: 190 } },
} as const;

/**
 * Change password, Concept B "Blue Shield" (mockup `mockups/home-blue/password.html`).
 * `handoff` is the "Password updated" moment before sign-out: `duration` ms play
 * `frames` frames of the mockup's `updated` composition. It plays once; reduced
 * motion shows the last frame (the pause stays, so the message can be read).
 */
export const passwordMotion = {
  handoff: { duration: 2200, frames: 110 },
} as const;

/**
 * Diagnosis chat (approved mockup `mockups/home-blue/chat-combined.html`,
 * 2026-12-14). Colours otherwise reuse `authColors`; these are the chat's own
 * values. Mirrored in tailwind.config.js as `chat-*`.
 */
export const chatColors = {
  /** Quick-reply and thumbnail outline (`--brand-soft-2`). */
  softBorder: '#D7E5FF',
  /** Composer field and ghost-button outline. */
  fieldBorder: '#CDD7E8',
  /** Composer placeholder text. */
  placeholder: '#7B87A1',
  /** Dashed "add another photo" outline. */
  dash: '#BCD0F5',
  /** Border of the inline report card. */
  reportBorder: '#F3C2BD',
  /** Border of the Mark done card and the finished recap. */
  doneBorder: '#BFE6CD',
  /** Dark chip over a photo ("Read by Fix-It", remove). */
  photoChip: 'rgba(5, 18, 52, 0.62)',
  photoRemove: 'rgba(5, 18, 52, 0.7)',
  /** Dim over the photo being read. */
  readShade: 'rgba(5, 18, 52, 0.18)',
  readBox: 'rgba(63, 184, 255, 0.16)',
  readBoxRing: 'rgba(63, 184, 255, 0.18)',
  /** Placeholder stripes of the recap before it plays. */
  skeleton: '#EEF2F9',
  /** Scrim under the finished-screen glow. */
  finishGlow: 'rgba(92, 242, 160, 0.35)',
  finishRing: 'rgba(255, 255, 255, 0.14)',
} as const;

/** Elevations of the chat; mirrored in tailwind.config.js `boxShadow`. */
export const chatShadows = {
  /** Outlined danger button (report) has no shadow in the inline card. */
  finishCore: {
    boxShadow: '0px 0px 0px 10px rgba(255, 255, 255, 0.14), 0px 18px 36px 0px rgba(3, 20, 80, 0.35)',
  },
} as const;

/**
 * Chat motion. The photo read and the recap play once (the mockup's `photoRead`
 * and `recap` Remotion compositions, 30 fps frames, rebuilt with Reanimated);
 * reduced motion shows the last frame.
 */
export const chatMotion = {
  fps: 30,
  photoRead: {
    frames: 120,
    beam: { from: 10, to: 40, fade: [8, 12, 38, 44] },
    box: { brand: 40, model: 50 },
    row: { brand: 44, model: 54, tickBrand: 54, tickModel: 96 },
    type: { from: 58, to: 92 },
  },
  recap: { frames: 90, ring: { from: 6, to: 42 }, pop: 40, counts: [10, 18, 26], countFrames: 30 },
  /** Action row / cards slide up when a new answer arrives. */
  rise: { duration: 220, offset: 8 },
} as const;
