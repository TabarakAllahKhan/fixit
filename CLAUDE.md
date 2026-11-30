# CLAUDE.md

Fixit is an Expo / React Native mobile app (Expo SDK 58, NativeWind 4, Reanimated 4). General project, Expo, routing and EAS guidance lives in `AGENTS.md`. Follow it, **except** where this file overrides it. Where the two conflict, this file wins.

## 1. UI/UX skills (overrides legacy UI rules)

For every UI/UX task (planning, designing, reviewing or implementing screens and components), use only these skills:

- `penpot-uiux-design`
- `ui-ux-pro-max:ui-ux-pro-max`
- `ui-ux-pro-max:design-system`
- `ui-ux-pro-max:ui-styling`
- For brand and logo work, also use `ui-ux-pro-max:brand` and `ui-ux-pro-max:design` (see section 4).

Do **NOT** read or follow:

- `.opencode/skills/ui-ux-design/SKILL.md` (retired)
- `anthropic-skills:fixit-mobile-ui-ux` (retired)

## 2. Design-first approval gate

Every new or changed UI/UX layout is designed in **Penpot first**, through the `penpot` MCP server. Read its `high_level_overview` before using the other Penpot tools.

Penpot board requirements:

- Mobile boards of **375 × 812**
- **Flex Layout** for structure
- Spacing, padding and gaps in **multiples of 8px**
- Touch targets of at least **44 × 44px**
- Text and UI contrast that meets **WCAG** (AA minimum: 4.5:1 for body text, 3:1 for large text and UI components)

**Hard rule:** NEVER create or modify any React Native screen or component file (`src/app/**`, `src/components/**`, or any other file that renders UI) until the user replies **`approved`** in chat for that design.

- Approval covers only the screens or components the user approved. A new or different UI change needs its own Penpot design and its own approval.
- Feedback, partial praise or "looks good, but..." is **not** approval. Revise the design in Penpot and ask again.

## 3. Design-to-code implementation

After a Penpot screen is approved:

1. Inspect the approved board through the `penpot` MCP server and pull its exact colors, spacing, typography (family, size, weight, line height) and layer hierarchy. Do not estimate these from screenshots or from memory.
2. Sync any new or changed tokens as described in section 5 before writing component code.
3. Implement the screen in Expo React Native with NativeWind `className` utilities (section 5), and keep the layer hierarchy and Flex structure as close to the board as possible.
4. Preserve all existing logic (section 6).
5. Follow `AGENTS.md` for Expo APIs (versioned docs), Expo Router conventions and the lint and typecheck commands to run before declaring the task done.

## 4. Brand logo and 60fps motion

**Design (Penpot first):**

- Use `ui-ux-pro-max:brand`, `ui-ux-pro-max:design` and `penpot-uiux-design`.
- Design a minimal, premium, geometric vector logo for Fixit on a dedicated **Brand Assets** board in Penpot. It contains:
  - an **app icon mark**
  - a **wordmark**
- Give every part that may animate its own **separately named** vector layer or group (for example `mark/outer`, `mark/tool`, `wordmark/letters`). Never flatten them into one path.

**Approval gate:** write no logo code until the user replies **`approved`** to the static logo in Penpot. The rules in section 2 apply.

**Implementation (after approval):**

1. Export the named logo layers from Penpot as SVG through the `penpot` MCP server, keeping their paths and group structure.
2. Build a custom animated logo component with `react-native-reanimated` and `react-native-svg`.
   - `react-native-svg` is not installed yet. Add it with `npx expo install react-native-svg` (never npm/yarn/bun add), and note that it needs a development build.
3. Motion must be subtle and purposeful and run at **60fps** on the UI thread:
   - Use shared values, `useAnimatedProps` and `withTiming`/`withSpring`. Never drive animation from React state or `setInterval`.
   - Keep it short (under about 1.2s for an entrance) and avoid infinite loops unless they show a real loading state.
   - Respect reduced motion (`useReducedMotion` from Reanimated). Show the static logo when it is on.
4. This component **replaces the old Lottie logo** (`src/components/auth/AuthLogoAnimation.tsx`). Keep the props and call sites working. Once nothing imports Lottie, remove `lottie-react-native` and its JSON asset.
5. Take SVG fills, strokes and timings from `src/constants/theme.ts`, never from inline hex values.

## 5. NativeWind and design token sync

**Single source of truth:** approved Penpot tokens. Sync them into **both** files, using the same semantic names:

- `src/constants/theme.ts`: typed values for JS consumers (SVG props, Reanimated, navigation theme, anything without `className`).
- `tailwind.config.js` (`theme.extend`): the same tokens for NativeWind.

Semantic naming:

- Name tokens by role, not by hue. For example: `background`, `surface`, `surface-alt`, `brand`, `brand-pressed`, `brand-soft`, `border`, `success`, `warning`, `error`.
- Text roles get their own tokens (`text-primary`, `text-secondary`, `text-muted`, `text-on-brand`).
  - The brand color is `brand`, **not** `primary`. In Tailwind, `primary` would make `text-primary` mean the brand color.
  - The current `primary` token (brand green) migrates to `brand` the next time tokens are synced. Update every usage in the same change.
- Sync typography (font family, size, line height) and spacing (8px scale) the same way.
- When either file changes, both must change in the same task so they never drift apart.

**Using tokens in components:**

- Use NativeWind `className` utilities for all layout, spacing, borders, radii and colors in approved screens (for example `bg-background`, `bg-surface`, `text-primary`, `bg-brand`, `p-4`, `gap-2`).
- **Never** hardcode raw hex, `rgb()` or color names in components. No arbitrary values like `bg-[#176B5B]`.
- Where `className` cannot apply (SVG `fill`/`stroke`, Reanimated `interpolateColor`, third-party props), import the value from `src/constants/theme.ts`.
- Do not mix `StyleSheet` color/spacing values with `className` in a component you migrate. Move them to tokens.

## 6. Preserve backend and existing logic (critical)

The existing screens are a **working functional prototype**. They contain wired API calls, OCR and backend integrations, state management, error handling and navigation logic.

When implementing an approved Penpot design into an existing screen or component:

- Preserve **100%** of existing:
  - API hooks
  - service calls
  - state variables
  - effects
  - handlers
  - loading, empty and error states
  - navigation calls and params
  - accessibility labels and test IDs
- Change **only** the JSX structure and NativeWind styling needed to match the design.
- **Never** break, mock, stub, hardcode or delete working backend logic or data flow. Never replace real data with placeholder data.
- If the design seems to need a logic change (new data, removed field, new action), stop and ask the user before touching the logic.
- Before declaring done:
  - Diff the file and confirm that every hook, handler and service call from before is still present and wired.
  - Run lint and typecheck.
