# Fix-It — Current Status

This is the handoff snapshot. Read `CLAUDE.md` (rules), `PROJECT_PLAN.md` (product and phases) and
this file at the start of every session. Backend contracts are in `fixit-backend/CONTEXT.md`.
Replace stale sections rather than appending to them; history lives in Git.

**Last audited:** 2026-12-01, a documentation audit run against the code and Git state.

## 1. Git state (verified 2026-12-01)

- Branch: `feat/backend-setup`, whose upstream is `origin/feat/backend-setup`. It is the only remote
  branch and `origin/HEAD`. Older local-only branches exist (`master`, `chore/remove-supabase`)
  and are not in use.
- `HEAD` = `origin` = `89deb34` (`docs: record rev 5 logo and auth redesign commit hashes`).
  Pushed by the user on 2026-12-01 and checked with `git ls-remote`: 0 ahead, 0 behind.

| Commit | Milestone |
| --- | --- |
| `89deb34` | Pushed. Docs: records the commit hashes below |
| `9f9a19e` | Pushed. Auth redesign, token sync, `primary` → `brand` renames, docs audit |
| `58af8f7` | Pushed. Logo rev 5 with eye blink, regenerated native icons, `app.json` adaptive-icon color |
| `10e60e9` | Pushed. Branding: logo V2 **rev 4.1**, brand SVGs, icons and splash, SVG/Reanimated logo |
| `0f6d864` | Phase 3.1: Home grids and in-place appliance delete (with full history) |
| `ba589e9` | Claude Code workflow: `CLAUDE.md` and the Penpot skill |
| `5a12e03` | Phase 3: sticker OCR, and diagnosis starts as an AI chat |
| `3b99c41` | Phase 2E: appliance category removed, universal manual intake |

- The commits before `10e60e9` (`0f6d864`, `ba589e9`, `5a12e03`, `3b99c41`) are all pushed.
- **Uncommitted:** only group D (local-only files). Groups A–C and E are committed and pushed.

## 2. Recent work, by feature (A → `58af8f7`; B, C, E → `9f9a19e`; D stays local)

| Group | Files | State |
| --- | --- | --- |
| A. Logo **rev 5** (after the commit) | `assets/brand/*.svg` (4), `assets/images/{icon,splash-icon,favicon,android-icon-foreground,android-icon-monochrome}.png`, `AuthLogoAnimation.tsx`, `logoColors`/`logoMotion` in `theme.ts`, the adaptive-icon `backgroundColor` in `app.json` (`#E6F4FE` → `#176B5B`) | Implemented. Rev 5 removes the control panel and re-centres the visor head, adds an eye blink (`logoMotion.blink`) and shortens the entrance to ≈1.0s. **User-approved** in Penpot "Brand Assets" (approval confirmed by the user on 2026-12-01; rev 4.1 is archived). Committed `58af8f7`. |
| B. Token sync and `primary` → `brand` migration | `theme.ts`, `tailwind.config.js`, plus mechanical renames in `diagnose/[id].tsx`, `profile.tsx`, `scan.tsx`, `ChatMessage.tsx`, `ReadingSuggestions.tsx`, `ScanButtons.tsx`, `AuthPrimaryButton.tsx`, `AuthScreenShell.tsx`, `AuthTextField.tsx`, `FormMessage.tsx` | Implemented. The `primary*` aliases are removed and no usages remain (grep). New tokens cover text roles, `border-input`, `error-strong`, the type scale, radii and shadows (`authMotion`, `switcherLabel`, `shadows`), and `darkMode: 'class'`. These screens change only in color-token names, with no logic changes (diff reviewed). |
| C. Auth redesign | Deleted (user request, 2026-12-01): the orphaned `AuthScreenShell.tsx`. New: `(auth)/welcome.tsx`, `AuthFormScreen`, `AuthHeader`, `AuthModeSwitcher`, `AuthFormField`, `AuthNotice`, `AuthSubmitButton`, `WelcomeHero`, `WelcomeActions`, `SoftGlow`, `AnimatedView.ts`, `hooks/useLoginForm.ts`, `useSignupForm.ts` and `useKeyboardVisible.ts`. Modified: `login.tsx`, `signup.tsx`, `(auth)/_layout.tsx` and `_layout.tsx` | Implemented (§3). Committed `9f9a19e`. |
| D. Local and personal (never commit with project work) | `.claude/settings.json` (model and effort, and denies Claude `git add/commit/push`), `app.json` placeholder `android.package` and `web.bundler`, and `flow-docs/` in `fixit-backend/.gitignore` | Preserve and never commit. Only the brand-colour line of `app.json` was committed (`58af8f7`). |
| E. Docs | `CLAUDE.md`, `AGENTS.md`, `CURRENT_STATUS.md`, `PROJECT_PLAN.md` and `fixit-backend/CONTEXT.md` | Rewritten by the audit and committed in `9f9a19e` |

## 3. Authentication redesign (group C)

**Approval:** the Penpot Auth boards are **user-approved**. The user explicitly approved them in an
earlier session and confirmed this on 2026-12-01. The boards are 01 Welcome, 02 Login, 03 Signup,
04 States & Keyboard (code comments call this "04 States" and "04b Keyboard-Up") and 05 Motion Spec.

What is implemented, verified from the source:

- **Routing:** signed-out users are redirected to `/welcome` (previously `/login`). The `(auth)` stack
  anchors on `welcome`, so a deep link to `/login` or `/signup` still has a back target. Welcome's
  "Sign up" and "Log in" buttons push `/signup` and `/login`.
- **One shared screen:** `/login` and `/signup` both render `AuthFormScreen` with a different
  `initialMode`. The Log in / Sign up pill (`AuthModeSwitcher`) switches tabs **in local state with
  no navigation**. Both forms' state lives in hooks for the whole visit, and the header, logo and
  sheet stay mounted.
- **Logic preserved:** `useLoginForm` and `useSignupForm` hold the former screens' logic,
  checked against `HEAD`:
  - validation (`auth-validation`)
  - email or username login normalization
  - the double-submit guard (`submittingRef`)
  - `getAuthErrorMessage`
  - signup `EMAIL_ALREADY_EXISTS` / `USERNAME_ALREADY_EXISTS` field errors
  - the 900 ms success message followed by `finishSignUp()`
  - `Keyboard.dismiss()`
  - the "Forgot password?" notice ("Password recovery isn't available yet.")

  After login or signup, the `Stack.Protected` guards in `_layout.tsx` move the user to `(app)`.
- **Deviations from the old screens:**
  - The old `Link` cross-links (a11y labels "Create an account" and "Sign in") were replaced by the
    tab pill (tabs "Log in" and "Sign up").
  - The login loading label changed from "Signing in…" to "Logging in…".

  Both are UI-only changes. **The user approved both on 2026-12-01.**
- **Keyboard:**
  - `useKeyboardVisible` compacts the title and spacing while the keyboard is up.
  - Android uses `KeyboardAvoidingView` with `padding`.
  - iOS uses `automaticallyAdjustKeyboardInsets` and interactive dismiss.
- **Motion** (`authMotion`; UI thread; skipped under reduced motion):
  - entrance: the title animates over 0–220 ms, then the sheet rises 36 → 0 over 180–480 ms
  - tab switch: the pill slides over 240 ms, the fields cross-fade over 180 ms, the heading over
    140 ms, and the layout glides
- **Cleanup:** the orphaned `AuthScreenShell.tsx` was deleted on 2026-12-01 at the user's request.
  Nothing imported it. `AuthPrimaryButton`, `AuthTextField` and `FormMessage` are still used by
  the diagnosis, scan and appliance screens.

**Verified:** Vitest passes 61/61 (6 files) on 2026-12-01. `npx tsc --noEmit` and `npx expo lint`
pass, re-run after the deletion.
**Physical device (user-reported, 2026-12-01):** the user tested the logo rev 5 animations and
the Welcome / Login / Signup flow on their physical phone and reported that everything works.
The detailed test cases were not recorded.
**Not yet tested (or not reported):**
- no auth unit tests exist (the auth hooks have no tests)
- edge cases not explicitly reported: duplicate email or username, network error, keyboard on
  small screens, reduced motion, deep links, web, iOS vs Android coverage

## 3b. Home redesign (Phase 3.2, uncommitted)

**Approval (2026-12-02):** the user approved the Penpot **Home** page boards: `Home — 01 Active User`,
`Home — 01b Active User (scrolled)`, `Home — 02 Empty / First-Time User` and
`Home — 03 Compact Screen & States`.

Implemented (UI only; Home's hooks, handlers, routes, params and a11y labels are unchanged):
- **Tokens synced** (`theme.ts` + `tailwind.config.js`): `warning-soft`, radii `card`/`hero`/`badge`,
  type roles `eyebrow`, `status`, `body-sm`, `card-title`, `section-title`, `username`, `hero-title`,
  `hero-title-compact` (`homeType` in `theme.ts`). The Home-only `homeClassName` entries are removed;
  `listCard` stays because the Appliances screen uses it. Legacy `forest`/`lime`/… colors stay for other screens.
- **Components** (NativeWind `className`, no hex, no `StyleSheet`): `HomeHeader`, `ScanHero`, new `QuickActions`
  (Scan sticker `/scan`, Enter details `/diagnose/new`, Add appliance `/appliances/new`, Appliances `/appliances`),
  `ActiveDiagnosisCard`, `ApplianceSection`, `RecentDiagnosisSection`, `HomeGrid`, new `HomeMessageCard`
  (empty/error cards) and `ViewfinderFrame` (static SVG). New `useCompactHeight` / `lib/home-layout.ts`
  (compact below 700dp window height, tested).
- **Deviations from the old screen:** the hero's "Enter details" button moved to the Quick Actions tile (same
  route and label); the animated scan line and its reduced-motion state were dropped for the approved static
  frame (CLAUDE.md §4: no decorative loops); the lime circle behind the logo is gone; error cards reuse the
  empty-card chrome (error states were not drawn in Penpot).
- **Bug fixed on the way:** `HomeGrid` skipped any falsy item, so the first skeleton card (`0`) never rendered.
- **Verified 2026-12-02:** `tsc`, `expo lint` pass; Vitest 64/64 (7 files). Pixel 9 Pro emulator (Expo Go) at
  1080×2856 and a 360×640 override: active, empty, loading, deleting and compact states match the boards.
  The screens were driven by a temporary preview route with sample props (deleted), **not** a signed-in
  session: the real signed-in Home with live data was not run.
- **Not run:** real data from the backend, appliance delete end to end, iOS, large font scale, TalkBack.

### 3b-2. Home Revision 2 (elevated redesign + motion, uncommitted)

**Approval (2026-12-02):** the user approved Revision 2 after a final Penpot polish: Home 01, 01b, 02, 03 and
`Home — 04 Motion Spec` (including its three ambient loops, now named in CLAUDE.md §4).
Penpot polish: category appliance icons (washer, dishwasher, kettle, fridge, plug fallback), 104px scanner motif
16px from the hero edge with a hairline lime laser, `brand-soft` header tint.
- **Tokens:** shadows `card`, `hero-cta`, `menu` (theme + tailwind); `homeMotion` block in `theme.ts`.
- **New:** `components/home/motion.tsx` (`Entrance`, `PressableScale` 0.97 spring, `BreathingDot`),
  `ScannerMotif` (beam sweep + corner glow), `HeaderTint`, `hooks/useLoopingValue` (focus-only, cancelled on
  blur, rest value under reduced motion), `lib/appliance-card.ts` (+tests: icon heuristic, 3-tier card text).
  Bento `QuickActions`, ⋯ overflow menu on appliance cards (opens a Modal whose "Delete appliance" item calls the
  unchanged `onDelete` → existing Alert confirmation), "Resume chat" active card. `ViewfinderFrame` deleted.
- **Logic preserved:** `index.tsx` hooks, handlers, routes, a11y labels (plus new "More options for …").
- **Caveat:** appliance icons are a keyword guess on nickname/brand/model (no category exists in the data).
- **Verified:** `tsc` and `expo lint` pass; Vitest passed before the final lint fixes (71 tests, 8 files).
- **Not run:** emulator/device visual check of Revision 2, the ⋯ menu on a device, iOS, reduced-motion toggle.

### 3b-3. Home Revision 3 (floating dock, uncommitted)

**Approval (2026-12-02):** Penpot "Rev 3" boards (Home 01, 01b, 02, 03, 04) approved after three refinements:
Past diagnoses excludes the active session, "Start by common issue" chips, floating 4-tab dock.
- **Navigation:** `src/app/(app)/(tabs)/` (JS tabs, `expo-router/js-tabs`) holds Home, Appliances, Diagnoses,
  Profile; URLs are unchanged. Scan, intake, chat and new-appliance stay in the stack, so the dock hides there.
  `components/navigation/FloatingTabBar.tsx`: in-flow dock (owns the bottom inset), so content never sits behind it.
  Appliances/Profile `SafeAreaView` lost the `bottom` edge; `diagnoses.tsx` now lists the user's sessions (`hooks/useDiagnosisHistory`, `GET /diagnosis`, newest first, 50 max,
  pull-to-refresh) in Home's card style; its own page design is still pending.
- **Home:** hero + two quick actions, Active card (opening message, 44px arrow button), `PastDiagnosisSection`
  (2 newest non-active sessions, `lib/past-diagnoses.ts`), `StartByIssue` chips. Tokens: `radius.dock`, `homeMotion.dock`.
- **Symptom starters:** chips pass a key only (`?starter=noise`); `lib/symptom-starters.ts` maps it to fixed text,
  `parseIntakeParams` validates it, the intake form seeds its editable symptom field. No backend change.
- **Behaviour change to know:** the Saved appliances grid and its ⋯ delete menu left Home, so appliance delete has no
  UI until the Appliances page is redesigned. Logic kept: `useHomeData.deleteAppliance`, `lib/appliance-deletion*`,
  `lib/appliance-deletion-prompts.ts` (Alerts moved unchanged), `ApplianceSection.tsx` (unused).
- **Verified:** `tsc`, `expo lint`, Vitest 80/80 (10 files). **Not run:** emulator/device check, iOS, reduced motion, TalkBack.

## 4. Completed milestones (committed and pushed)

- **Backend:** Phases 1–2E. These cover general appliance input, the Groq research service
  (off by default), backend safety, the outcome gate, evidence guards and the category removal.
  Contracts are in `fixit-backend/CONTEXT.md`.
- **Phase 3:** sticker OCR (`POST /ocr/sticker`, local Tesseract) and diagnosis that starts as a chat
  (`/initial-reply`). Verified on the Android emulator (Expo Go) on 2026-11-29.
- **Phase 3.1:** two-column Home grids and appliance delete, which removes all of the appliance's
  sessions and messages in one transaction. Verified on 2026-11-30 (backend 1,980 tests, `test:db`
  59/59 on `fixit-test`, API, emulator); approved as PASS WITH WARNINGS. Committed as `0f6d864`.
- **Branding:** rev 4.1 is in `10e60e9`. Rev 5 with the eye blink is in `58af8f7`.
- **Auth redesign, token sync and docs audit:** in `9f9a19e`. User-tested on a physical device.

## 5. Verification this audit (2026-12-01)

| Check | Result |
| --- | --- |
| Frontend `tsc`, `expo lint`, `npm test` | Pass, pass, 61/61 |
| Backend `typecheck` / `npm test` | **Not run** (blocked by a permission prompt in the audit session). Last known: 1,980/1,980 on 2026-11-30 |
| `test:db`, migrations, live AI/OCR | Not run (need approval) |
| Real app (emulator or device) for groups A–C | **Not run** |
| Backend source vs `CONTEXT.md` | Matches: 7 migrations, 9 models, routes as documented |

## 6. Databases

- `fixit-test`: isolated DB-test target (guard allowlist). The development Neon DB has 7 migrations,
  no drift and no seed run.

> **Team-lead instruction:** the development Neon database will become production and is
> **persistent and production-bound, never disposable.** Before you reset it, change its schema, run
> destructive SQL, reseed it or apply migrations, you must (1) explain the operation, (2) inspect it
> read-only, (3) take a backup or Neon snapshot when relevant, and (4) get explicit user approval.

- Throwaway accounts in the development DB: `ocrcheck_…` (2 test diagnoses) and `p31v…` (empty).

## 7. Outstanding bugs, warnings and gaps

- **Auth:** the runtime is untested (§3). Password recovery is not available, and the backend has
  no reset endpoint either.
- **Profile:** the "Sign out" label is nearly invisible (light text on a light background). This
  bug predates the redesign.
- **iOS:** the app still uses the template `assets/expo.icon`, not the Fixit logo.
- **Physical phone (not done):**
  - real camera sticker photo
  - HEIC from the iOS gallery
  - iOS keyboard offset
  - long conversations
  - an iOS run in general
- **Phase 3.1 warnings:**
  - Tapping an appliance on the Appliances tab pushes the unregistered `/appliances/<id>` route (fix planned in 3.3).
  - Diagnosis cards have a large gap between the pill and the title.
  - Home shows the 5 newest diagnoses and shrinks after a delete until it is refocused.
  - Metro started with a stale API URL can't reach the backend. On the emulator, fix it with
    `adb reverse tcp:3000 tcp:3000` and `EXPO_PUBLIC_API_URL=http://127.0.0.1:3000`.
- **Safety gate:** it escalated two ordinary test messages (kettle cut-out, fridge frost) to a
  technician. It may be over-cautious; not investigated.
- **Chat:**
  - It does not show parts, research sources, citations or the confirm/complete actions, although
    the backend supports them.
  - Back from the chat returns to the previous stack screen (the scan preview on the sticker path).
- **OCR:**
  - accuracy measured on one real photo
  - per-process concurrency cap and rate limits
  - Tesseract data downloaded from jsDelivr on first use
  - `sharp` not yet run on Linux
- `npm install` reports 3 moderate advisories (not investigated). `expo-doctor` has not been run.

## 8. Next action

1. Approvals are recorded (logo rev 5, the Auth boards and the copy changes, all 2026-12-01).
2. Done: device test by the user (see §3).
3. Done: `58af8f7` (logo rev 5), `9f9a19e` (auth, tokens and docs) and `89deb34` (docs) were
   committed and pushed on 2026-12-01.
4. Review the Home implementation (§3b) and commit it when the user approves (nothing is staged).
5. **Phase 3.3 (Appliance details + history):** implemented, uncommitted (§3c). Next: run it on the emulator
   with a signed-in session, then review and commit (Home Rev 3 is also still uncommitted; nothing is staged).

### 3c. Phase 3.3 Appliance details + history (uncommitted)

**Approval (2026-12-02):** Penpot page `Appliance`, boards `01 Details`, `01b Details (scrolled to end)`,
`02 Details (no history)`, `03 History (paginated)`, `03b History (end of loaded page)`, `04 Loading`,
`05 Diagnoses failed to load`, `06 Unavailable (deleted)`, `Intake — 07 Saved appliance`, `07b`,
`Chat — 08 Technician required banner`, `09 Delete confirmation`. Approved with one change, applied first:
board 02's empty state uses the V2 rev 5 logo mark at 52px instead of the corner-bracket icon.

- **Backend:** `GET /diagnosis` takes `applianceId` (UUID, owner-checked, 404 `APPLIANCE_NOT_FOUND` for missing or
  foreign) and `sort=created|updated`; defaults unchanged. Files: `diagnosis.validator.ts`, `session.service.ts`,
  `openapi.ts` (+2 query params, +404; still 8 operations), `CONTEXT.md` §5. No migration, no index.
- **Client:** `listApplianceDiagnoses`, `createDiagnosisSession` accepts the saved-appliance body
  (`applianceId`, `errorCode`, `symptom`; never brand/model), `parseIntakeParams` validates `applianceId`,
  `lib/appliance-diagnoses.ts` (status labels, paging merge, `applyTurnProgress`), hooks `useApplianceDetails`
  (parallel load, refetch on focus, delete via `runApplianceDeletion`) and `useApplianceHistory` (20 per page, dedupe).
- **Screens:** `(app)/appliances/[id]/index.tsx`, `[id]/history.tsx` (own app bar, registered in `_layout.tsx`),
  `SavedApplianceIntake` (used by `diagnose/new` when `applianceId` is valid), `TechnicianRequiredBanner` in the chat,
  `DeleteApplianceModal` (names the appliance and the number of diagnoses deleted with it).
- **Deviations to know:** saved mode is a separate component, so `DiagnosisIntakeForm` and its sticker path are
  untouched; the chat now mirrors `turn.progress` onto its session (status/verdict) to show the banner; delete uses
  the designed modal, not the Alert prompts (those stay, unused). The Appliances tab already pushed `/appliances/<id>`.
- **Delete cascade (verified, by design since 3.1):** deleting an appliance removes its sessions and messages.
- **Device-test refinements (2026-12-02, user-requested; Penpot first, no separate `approved` reply yet for the
  new list board):** removed `+ Add` from Saved Appliances; appliance icons are plain brand-colour outlines (no
  tinted box, `gap-4`) on the list and the Details card; icon derived on the frontend only (`lib/appliance-icon.ts`,
  from nickname/brand/model and recent symptoms, plug fallback; the list has no symptoms, so it uses brand/model);
  Details metric labels single-line; delete caption grammar (`formatDeleteWarning`); dock gets a `shadows.dock`
  token (theme.ts + tailwind.config.js) with the existing `#E7ECE8` border. Penpot: Details boards 01/01b/02,
  new board `Appliances — 01 Saved list (Rev 2)` (its PNG export timed out, so it is unchecked visually), and the
  four Home Rev 3 docks.
- **Verified 2026-12-02:** backend `typecheck` and `npm test` 1,995/1,995 (new: `tests/services/session-list.service.test.ts`,
  route and OpenAPI tests); frontend `tsc`, `expo lint`, Vitest 110/110 (12 files, after the refinements).
- **`updatedAt` on turns:** pinned structurally (`@updatedAt` on the model, no claim writes it). That Prisma stamps it
  on `updateMany` at runtime is **not** proven without `npm run test:db` (needs approval).
- **Not run:** `test:db`, emulator/device (no signed-in run of any new screen), iOS, reduced motion, TalkBack.
  The logo in the empty state is the animated `AuthLogoAnimation` (52dp), not the static frame drawn in Penpot.
