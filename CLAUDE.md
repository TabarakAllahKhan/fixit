# CLAUDE.md

Fixit (also written "Fix-It") is a mobile app that helps people troubleshoot **any** electrical
household appliance through a safety-first AI chat. Users enter a brand (required), an optional
model and error code, and symptoms (typed, or read from the model sticker by OCR). The app then
opens a diagnosis chat.

**Document map:** this file holds persistent rules and conventions. Where the documents conflict,
this file wins.

| File | Holds |
| --- | --- |
| `AGENTS.md` | Expo / EAS / Expo Router guidance and the frontend command list |
| `fixit-backend/CONTEXT.md` | Backend architecture, API contracts, env vars, backend commands and rules |
| `PROJECT_PLAN.md` | Approved product behaviour, safety model and delivery phases |
| `CURRENT_STATUS.md` | Current snapshot: Git state, uncommitted work, verification, next action |

Read `CURRENT_STATUS.md` at the start of every session. Do not trust it blindly: check Git.

## 0. Architecture and conventions (summary)

- **Frontend** (repo root): Expo SDK 58, React Native 0.88, React 19.3, Expo Router (`src/app/`,
  groups `(auth)` and `(app)` guarded by `Stack.Protected` in `src/app/_layout.tsx`), TypeScript,
  NativeWind 4 (Tailwind 3), Reanimated 4, `react-native-svg`, `lottie-react-native`
  (`components/profile/LottieIcon.tsx`), VisionCamera 5 for sticker capture, Manrope fonts. API client and auth
  live in `src/lib/` and `src/context/AuthContext.tsx` (tokens in `expo-secure-store`). Form state
  lives in hooks (`src/hooks/`). The import alias is `@/` → `src/`. Use npm (`package-lock.json`).
- **Backend** (`fixit-backend/`): Express 5 + Zod 4 + Prisma 7 / PostgreSQL (Neon), Gemini diagnosis,
  optional Groq research and parts lookup (off by default), and local Tesseract OCR (sticker OCR uses
  Groq Vision first when `OCR_STICKER_PROVIDER=groq`, with Tesseract as the fallback; the default is
  `tesseract`). An OpenAI adapter exists (`AI_PROVIDER=openai`) but is not approved for Render. The layering is
  route → controller → service → Prisma. See `fixit-backend/CONTEXT.md`.
- **Admin dashboard** (`admin-dashboard/`): web app (Vite, no TypeScript) for admin sign-in and AI response reports.
- **Commands:** frontend in `AGENTS.md` (`npx expo lint`, `npx tsc --noEmit`, plus `npm test` for
  Vitest); backend in `fixit-backend/CONTEXT.md` §10. Run the relevant checks before you call a task
  done, and report the real results.
- Install packages only with `npx expo install` (in PowerShell: `npx expo install <pkg> '--' --save-dev`).

## 1. UI/UX skills (overrides legacy UI rules)

For every UI/UX task (planning, designing, reviewing or implementing screens and components), use only:

- `penpot-uiux-design`: building boards in Penpot.
- `ui-ux-pro-max:ui-ux-pro-max`: UX guidelines, accessibility and layout.
- `ui-ux-pro-max:design-system`: token architecture and component specs.
- `ui-ux-pro-max:ui-styling`: Tailwind / NativeWind styling patterns.
- For brand and logo work, also `ui-ux-pro-max:brand` and `ui-ux-pro-max:design` (section 4).

Do **NOT** read or follow the `fixit-mobile-ui-ux` skill (under any plugin prefix). It is retired.

## 2. Design-first approval gate

Design every new or changed UI/UX layout in **Penpot first**, through the `penpot` MCP server.
Read its `high_level_overview` before you use the other Penpot tools.

Penpot boards must use:

- **375 × 812** mobile boards
- **Flex Layout**
- spacing in **multiples of 8px**
- touch targets of at least **44 × 44px**
- **WCAG AA** contrast: 4.5:1 for body text, 3:1 for large text and UI components

**Hard rule:** NEVER create or modify any React Native screen or component file (`src/app/**`,
`src/components/**`, or any other file that renders UI) until the user replies **`approved`** in
chat for that design.

- Approval covers only the screens or components that were approved. Every other UI change needs
  its own design and its own approval.
- Feedback, partial praise or "looks good, but..." is **not** approval. Revise the design and ask again.
- Record each approval (board name and date) in `CURRENT_STATUS.md`.

## 3. Design-to-code implementation

After a board is approved:

1. Inspect the board through the `penpot` MCP server and pull its exact colors, spacing,
   typography and layer hierarchy. Never estimate them from screenshots or from memory.
2. Sync new or changed tokens (section 5) before you write component code.
3. Implement the screen with NativeWind `className`, and keep the board's Flex structure.
4. Preserve all existing logic (section 6).
5. Follow `AGENTS.md` for Expo APIs (use the versioned docs) and Expo Router conventions.

Known NativeWind pitfalls in this repo:

- Put `Pressable` base styles in `className`. A `style` callback carries only the pressed state.
- Do not use `cssInterop` on Reanimated `Animated.View` (it drops `style`). Instead, nest a plain
  className `View` inside an `Animated.View` that carries only the animated style
  (`src/components/auth/AnimatedView.ts`).
- `darkMode: 'class'` is required: the app is light-only, and `media` throws on web.

## 4. Brand logo and 60fps motion

The logo is done: approved V2 "Visor head with integrated wordmark", designed on the Penpot
**Brand Assets** board. The current revision and its commit state are in `CURRENT_STATUS.md`.

- App, adaptive, splash, favicon and iOS icons (`assets/images/`) now come from the blue
  crossed-tools icon, `assets/brand/fixit-tools-icon-source.png` (2026-12-21).
- The visor source SVGs remain in `assets/brand/` (`fixit-app-icon`, `fixit-mark`,
  `fixit-mark-on-dark` and `fixit-micro-mark`, used at ≤ 36dp).
- Component: `src/components/auth/AuthLogoAnimation.tsx` (`react-native-svg` + Reanimated). It has
  no caller at present. If you use or change it, keep its props (`size`, `speed`, `thinking`, and
  the deprecated `loop`, `variant` and `tone`).
- Any logo change goes through the Penpot Brand Assets board and needs `approved` before any
  code. Keep animatable parts as separately named layers (`mark/…`, `wordmark/…`).
- Motion rules (logo and all UI motion):
  - Run on the UI thread with shared values, `useAnimatedProps` / `useAnimatedStyle` and
    `withTiming` / `withSpring`. Never drive animation from React state or `setInterval`.
  - Keep entrances short (under about 1.2s). Use no decorative infinite loops; the approved
    exceptions are the logo's idle blink and `thinking` state, and the three Home ambient loops
    approved on 2026-12-02 (Penpot "Home — 04 Motion Spec"): the hero scan beam, the hero corner
    glow and the IN PROGRESS breathing dot. They run only while Home is focused, stop under
    reduced motion, and any further ambient loop needs its own approval.
  - Respect `useReducedMotion()` and show the static final frame when it is on.
  - Take fills, timings and offsets from `src/constants/theme.ts` (`logoColors`, `logoMotion`,
    `authMotion`, `homeMotion`), never from inline values.

## 5. NativeWind and design token sync

**Single source of truth:** approved Penpot tokens. Sync them into **both** of these files, with the
same semantic names and in the same change:

- `src/constants/theme.ts`: typed values for JS consumers (SVG props, Reanimated,
  `interpolateColor`, navigation, `shadows`).
- `tailwind.config.js` (`theme.extend`): the same tokens for NativeWind.

Token names:

- Name tokens by role, not by hue. Colors include `background`, `surface`, `surface-alt`, `brand`,
  `brand-pressed`, `brand-soft`, `accent`, `border` / `border-input`, `success`, `warning`,
  `error`, `error-soft` and `error-strong`.
- Text roles (`textColor`): `text-primary`, `text-secondary`, `text-muted` and `text-on-brand`.
  The brand color is `brand`, **never** `primary`. The old `primary*` aliases were removed, and
  `text-primary` now means dark body text.
- Type scale (`fontSize`): `display`, `headline`, `title-compact`, `body-lg`, `body`, `label` and
  `caption`. Radii: `field`, `sheet` and `pill`. Shadows: `sheet`, `cta`, `action-bar`, `segment`
  and `focus-ring`. Spacing follows the 8px scale.

When you use tokens in components:

- Use `className` utilities for layout, spacing, borders, radii and colors in approved screens.
- **Never** hardcode hex, `rgb()` or color names in components, and never use arbitrary color
  values such as `bg-[#176B5B]`.
- Where `className` cannot apply, import the value from `src/constants/theme.ts`.
- In a component you migrate, do not mix `StyleSheet` color or spacing values with `className`.
  Unredesigned screens still use `StyleSheet` with theme values; migrate them when they are redesigned.

## 6. Preserve backend and existing logic (critical)

The existing screens are a **working functional prototype**: they wire up API calls, OCR, state,
error handling and navigation. When you apply an approved design to an existing screen:

- Preserve **100%** of the existing API hooks, service calls, state, effects, handlers, loading,
  empty and error states, navigation calls and params, accessibility labels and test IDs.
- Change **only** the JSX structure and the styling. Moving logic unchanged into a hook is fine;
  say that you did it.
- **Never** break, mock, stub, hardcode or delete working backend logic, and never replace real
  data with placeholders.
- If a design seems to need a logic change, **stop and ask** first.
- Before you call the work done, diff the file, confirm that every hook, handler and service call
  is still wired, and run lint, typecheck and tests.

## 7. Product, auth and diagnosis safety requirements

- There is no appliance category anywhere. Intake: brand is required; model and error code are
  optional; symptoms are required. Manual entry and sticker OCR share
  `DiagnosisIntakeForm` → `POST /diagnosis`.
- OCR never invents values: a DETECTED value is prefilled, an UNCERTAIN one is prefilled with the
  best reading and marked "check it" until the user changes it, and NOT_FOUND leaves the field blank.
- **One submission opens the chat.** The intake becomes the first USER message, and the first AI
  reply is generated once (`/initial-reply`, idempotent).
- All AI and OCR output is advisory. The backend alone decides verdicts, safety escalation, parts
  and `FIXED` (only through the confirmation challenge). Never weaken the backend safety,
  validation, ownership or idempotency rules (`fixit-backend/CONTEXT.md` §12).
- Auth: JWT access tokens (15 min) and rotating refresh tokens; ownership always comes from the
  token. The client must never log or persist tokens anywhere except secure store.

## 8. Git, data and safety discipline

- **Never stage, commit, push, amend, reset, revert, stash or discard without explicit user
  approval.** Stage explicit paths only (never `git add .` / `-A`). Push only when asked.
- Preserve unrelated local changes: `.claude/settings.json` may hold local changes that are
  deliberately not committed. Never stage, overwrite or revert it.
- The placeholder Android `package` (`com.anonymous.fixit`) and web `bundler` in `app.json`, and the
  `flow-docs/` line in `fixit-backend/.gitignore`, are committed. Do not change them without approval
  (the package ID must be decided before a QA build is distributed).
- Never read real `.env` files (`.env.example` is fine). Never print secrets or full DB URLs.
- The development Neon DB is **production-bound**. Never run migrations, seeds, `npm run test:db`,
  destructive SQL or live provider calls without separate explicit approval.
- Keep phases small and stop for user review after each one. Report only verification you
  actually ran, and say what was not run.
- Update `CURRENT_STATUS.md` by replacing stale content (keep it under 200 lines). Change
  `PROJECT_PLAN.md` only when approved requirements or phases change.
