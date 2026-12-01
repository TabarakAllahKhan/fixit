# Fix-It — Current Status

This is the handoff snapshot. Read `CLAUDE.md` (rules), `PROJECT_PLAN.md` (product and phases) and
this file at the start of every session. Backend contracts are in `fixit-backend/CONTEXT.md`.
Replace stale sections rather than appending to them; history lives in Git.

**Last audited:** 2026-12-01, a documentation audit run against the code and Git state.

## 1. Git state (verified 2026-12-01)

- Branch: `feat/backend-setup`, whose upstream is `origin/feat/backend-setup`. It is the only remote
  branch and `origin/HEAD`. Older local-only branches exist (`master`, `chore/remove-supabase`)
  and are not in use.
- `origin` = `10e60e9`. Local `HEAD` is **3 commits ahead and not pushed**: the two commits below,
  plus a docs commit that records these hashes. Push only when the user asks.

| Commit | Milestone |
| --- | --- |
| `9f9a19e` | **Local, not pushed.** Auth redesign, token sync, `primary` → `brand` renames, docs audit |
| `58af8f7` | **Local, not pushed.** Logo rev 5 with eye blink, regenerated native icons, `app.json` adaptive-icon color |
| `10e60e9` | Pushed. Branding: logo V2 **rev 4.1**, brand SVGs, icons and splash, SVG/Reanimated logo |
| `0f6d864` | Phase 3.1: Home grids and in-place appliance delete (with full history) |
| `ba589e9` | Claude Code workflow: `CLAUDE.md` and the Penpot skill |
| `5a12e03` | Phase 3: sticker OCR, and diagnosis starts as an AI chat |
| `3b99c41` | Phase 2E: appliance category removed, universal manual intake |

- The commits before `10e60e9` (`0f6d864`, `ba589e9`, `5a12e03`, `3b99c41`) are all pushed.
- **Uncommitted:** only group D (local-only files). Groups A–C and E are committed.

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

## 4. Completed milestones (committed and pushed)

- **Backend:** Phases 1–2E. These cover general appliance input, the Groq research service
  (off by default), backend safety, the outcome gate, evidence guards and the category removal.
  Contracts are in `fixit-backend/CONTEXT.md`.
- **Phase 3:** sticker OCR (`POST /ocr/sticker`, local Tesseract) and diagnosis that starts as a chat
  (`/initial-reply`). Verified on the Android emulator (Expo Go) on 2026-11-29.
- **Phase 3.1:** two-column Home grids and appliance delete, which removes all of the appliance's
  sessions and messages in one transaction. Verified on 2026-11-30 (backend 1,980 tests, `test:db`
  59/59 on `fixit-test`, API, emulator); approved as PASS WITH WARNINGS. Committed as `0f6d864`.
- **Branding rev 4.1:** committed as `10e60e9`. Rev 5 is uncommitted (§2 A).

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
  - Tapping an appliance card opens the list (there is no detail screen).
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
3. Done: `58af8f7` (logo rev 5) and `9f9a19e` (auth, tokens and docs) were committed on 2026-12-01.
   They are **not pushed**. Push only when the user asks.
4. Then continue the Penpot-first redesign of the remaining screens (`PROJECT_PLAN.md` §11).
