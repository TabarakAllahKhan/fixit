# Fix-It — Current Status

Snapshot of where the project is **now**. Read `CLAUDE.md` (rules), `PROJECT_PLAN.md` (product and phases) and this file
at the start of every session. Contracts, technical history and lessons are in `fixit-backend/CONTEXT.md` (history:
§14). Replace stale content rather than appending. Do not trust this file blindly: check `git status`.

**Last updated:** 2026-12-17.

## 1. Now

- **Blue intake form after a scan: implemented, uncommitted (2026-12-17, user chat request)** from
  `mockups/home-blue/intake-final.html`. Brand and model are filled into their fields, also when UNCERTAIN (best
  candidate, amber "Check it" until changed; CLAUDE.md §7 and PROJECT_PLAN.md updated). Suggestion chips removed
  (`ReadingSuggestions` deleted). Manual entry uses the same blue screen without the stepper; the saved-appliance form is
  unchanged. No backend change; its "Pick a suggestion…" scan note is hidden when a field is marked unsure. Not built:
  autofocus on the description, `check` / `typing` Lotties (static tick and spinner).
  **Common issues tiles added** (`intake-issues.html`, user chat request) to both intake forms, with numbered groups,
  four looping tile Lotties, `toggleStarter` / `getSelectedStarter`; unused `StartByIssue` deleted. Not built: starter
  highlight inside the text box.
  tsc, lint, 303/303 tests (run from `D:\`; a lower-case `d:\` path makes Vitest fail to start). **Not viewed on web,
  Android or iOS.**
- **Sticker OCR fixes: implemented, uncommitted, not deployed (2026-12-17, backend only).** (1) A Vision provider error
  now logs `groq.provider_status` (HTTP status and error code only). (2) `MODEL/MODÈLE` is recognised as a model label.
  (3) Vision accepts a spaced suffix (`LRYXC2606S /02`), still only as a suggestion. `npm test` 2,778/2,778, both
  typechecks, `test:ocr-real` 3/3; no live Groq call. **Open:** the cause of the LG photo's Groq 400/422 is unknown until
  a rescan after deploy; Tesseract still drops a separate `/02`.
- **Groq SDK nested error code: fixed, uncommitted, not deployed (2026-12-17, backend only).** The general Groq failure
  log (parts, research) now reads the provider's type and code, and the Groq missed-tool check reads its code and message.
  No current caller reaches that check (diagnosis runs on Gemini, which is unaffected). `npm test` 2,782/2,782, both
  typechecks; no live Groq call. **Open:** `providerFailedGeneration` is still not filled from real errors, and
  `providerErrorMessage` still holds the response body text (secrets redacted, cut at 300).
- **True sticker auto-capture + scanner Concept B: verified on device (user-reported 2026-12-17), uncommitted (2026-12-17, user request; plan in the vault,
  `OCR/REAL TIME CAPTURE.md`).** VisionCamera 5 + on-device ML Kit: live guidance, one photo once the text is framed and
  steady, one `/ocr/sticker` call, same intake form. Start Scan / countdown removed; shutter, gallery, manual entry kept.
  UI follows `mockups/home-blue/scanner.html` Concept B. Logic in `lib/sticker-autocapture.ts` (thresholds:
  `AUTO_CAPTURE`), camera in `components/scan/StickerCamera(.web).tsx`. No glare check; "dark" only shows when the text
  is not already good. Android `minSdkVersion` 26, `CAMERA` permission: so older installed builds need a new APK. tsc, lint, 286/286,
  web and Android JS export, local arm64 debug APK built.
  **Tolerance pass (2026-12-17, user request, after shaky-hand guidance flicker):** looser framing limits with
  hysteresis (`AUTO_CAPTURE.HOLD`), 400ms grace for shakes and poor frames, 600ms before the instruction changes,
  600ms steady time. Readability minimums unchanged. tsc, lint, 295/295. **Second pass (2026-12-17, after device feedback):** readable text is now accepted anywhere in the frame; position only matters if text leaves the screen or is too small (13px, 11px held). 600ms grace, 900ms before the instruction changes, movement measured on lines read twice. tsc, lint, 296/296.
  **Verified:** the user tested the second pass and reports it works well. Individual checks (moving capture, photo
  orientation, heat, dim light) were not reported; iOS not run.
- **Local Android build (this PC):** no installed JDK, and Windows long paths are off (ninja fails in
  `react-native-gesture-handler`). Built with a temporary JDK 17 plus a short CMake staging dir in the generated
  `android/` (removed afterwards). EAS builds are not affected by these.
- **Blue Diagnoses tab, one screen: implemented, uncommitted (2026-12-16, user chat requests; no board).** The most
  recently active appliance, then every in-progress diagnosis with all past ones beneath (all appliances; each card names
  its own). The `past-diagnoses` screen, outcome donut, compact rows and "See all" are removed; the header search button
  now opens a field on this screen. ⋮ opens the delete dialog. No backend change: `useDiagnosisHistory` loads all pages.
  Card thumbnails loop too (2026-12-16, user chat request). tsc, lint, 270/270 tests. **Not viewed on web, Android or iOS.**
- **Appliance picture loops: implemented, uncommitted (2026-12-16, user chat requests; no board).** Washer swirl, kettle
  steam and now the other 8 kinds (`mockups/home-blue/appliance-loops.js` → `assets/lottie/art*.json`) play on the
  Appliances spotlight and grid, the Diagnoses header and Appliance details, only while focused, still under reduced
  motion. Diagnosis card pictures loop too; Home, notifications and welcome stay still. **Not viewed.**
- **Floating tab dock: implemented, uncommitted (2026-12-16, user chat request; no board).** The grey strip behind the dock
  is gone: its wrapper is clear and absolute, and screens scroll behind it (replaces "stays in the layout flow" below).
  Home, Appliances, Diagnoses and Profile pad their content with `hooks/useTabDockSpace.ts`. tsc, lint, 263/263 tests.
  **Not viewed on web, Android or iOS.**
- **Change password, Concept B "Blue Shield": implemented, uncommitted (2026-12-16)** from `mockups/home-blue/password.html`
  (no Penpot board). The user chose **B** in chat, replacing the earlier Concept A approval (the vault note
  `Approved Design File Names.md` still says A). No scrolling: the header and meter shrink to the height available
  (`lib/password-layout.ts`); scrolling remains only as a fallback for enlarged text or very small screens. New logic,
  approved in chat: a 2.2 s "Password updated" screen before sign-out (`useChangePasswordForm` `done`); Back is blocked
  there. Validation, API call, messages and backend unchanged. tsc, lint, 263/263 frontend and 2,750/2,750 backend tests.
  Web at 375 wide against a mock API: no scroll at 812 / 640 / 480 high, wrong password, short password, success to
  sign-in. Local backend: health ready 200, `change-password` without a valid token 401; **no real password change was
  made**. **Not run on Android or iOS** (keyboard fit unconfirmed).
- **Home promise-card check loop slowed (2026-12-16, approved by user chat request), uncommitted:** 870 ms → 2400 ms
  per cycle, continuous while Home is focused (`homeBlueMotion.promiseCheckLoop`). Also fixed: under reduced motion the
  check was invisible; it now shows fully drawn. Not seen on a device.
- **Blue Appliances tab: implemented, uncommitted (2026-12-16)** from the approved mockup
  `mockups/home-blue/appliances-combined.html` (no Penpot board; the user's chat request counted as the go-ahead). Spotlight
  carousel (5 most recently active), status filters, two-column grid; cards open Appliance details, the spotlight button
  opens `/diagnose/new?applianceId`. **No backend change:** statuses and counts come from all pages of
  `GET /diagnosis?sort=updated` (up to 1,000 sessions), grouped by `applianceId` (`useApplianceActivity`,
  `lib/appliance-overview.ts`). New `ApplianceSpotlight`, `ApplianceGridCard`; `ApplianceRow` deleted; tab header hidden.
  **Device fixes (2026-12-16, user chat request):** spotlight gradient fills the whole card, card shadow no longer clipped, page dots removed (user's request; the mockup has them), selected filter chip is blue (user's choice; the mockup has navy). Not yet seen on a device.
  Checked on web at 375 wide against a mock API (cards, filters, navigation, diagnoses failure and Retry, empty).
  **Not run on Android / iOS or against the real backend.** Open: grid says "Fixed" where details says "Completed";
  the list picture ignores the backend's `applianceKind`; the empty state and intake form keep the old green style; Home
  stat numbers render out of place on web (seen, not changed).
- **Compact tab dock: approved in chat and implemented, uncommitted (2026-12-16)** from `mockups/home-blue/dock-compact.html`
  (third version). Supersedes the sizes in the next entry: 64dp bar, 28dp sides (widened from 32 on the user's request after a device check), 8dp above, 16dp below, 44dp tabs, 24dp
  icons, 56dp scan button raised 24dp, dock radius 24. tsc, lint, 254/254 tests. **Not viewed on web, Android or iOS.**
- **Blue tab dock: implemented, uncommitted (2026-12-16)** from the `.tabbar` in the `mockups/home-blue` HTML mockups and
  `styles.css` (user's chat request). 72dp bar, 16dp sides, 24dp bottom, 48dp icon-only tabs (active has a soft blue
  tile), 64dp scan button in a 72dp column. The mockups use static SVG icons in the dock, **no Lottie**. The dock stays
  in the layout flow (content does not scroll behind it as in the mockup). `Toast` follows the new height. tsc, lint,
  244/244 tests. **Not viewed on web, Android or iOS.**
- **Blue Appliance details: implemented, uncommitted (2026-12-16)** from the approved mockup
  `mockups/home-blue/appliance-details.html` (no Penpot board; the user's chat request counted as the go-ahead). Scope set
  by the user: **this screen only**. `useApplianceDetails`, navigation and delete are unchanged; no backend change. New:
  `DetailsHeader`, `ApplianceStatsCard`, `DetailsSessionCard` (the history screen keeps `ApplianceSessionCard`),
  `DetailsIcon`, `session-tones`, `lib/appliance-summary.ts` (+ tests), `details-*` tokens, `washerSpin` / `steam` / `trash`
  Lotties. `ApplianceArt` gradient ids are now unique (hidden screens blanked the fills on web). Compared with the mockup on
  web against a mock API (all 5 states, delete failure and retry, routes). **Not run on Android or iOS.** The washer swirl and steam loops are approved. The picture is guessed from brand / model / issue words, so a
  brand-only appliance with no diagnoses shows a plug.
- **Picture from chats (2026-12-16, uncommitted):** the backend's `appliance-kind.ts` reads up to 5 sessions × 10 messages
  (user words first, then the assistant's) and `GET /appliances/:id` returns `applianceKind`. No migration, no extra AI
  call. Only Appliance details uses it; list, Home and notifications still guess from typed words. Needs a backend
  restart / redeploy. Oven and dryer pictures (`mockups/home-blue/appliance-art-oven-dryer.html`) and the washer swirl and
  kettle steam loops: **approved in chat 2026-12-16**; pictures added to `ApplianceArt`.
  Backend 2,750 and frontend 244 tests pass; not tried against real chats.
- **Blue Home: implemented, uncommitted (2026-12-15)** from the approved mockup `mockups/home-blue/home-combined.html`
  (no Penpot board; the user's chat request counted as the go-ahead). New: `HomeTop` (logo, solid bell, greeting, radar dial
  that opens `/scan`), `HomeStatsRow`, `HomeActiveCard` (LIVE pill, 4-step timeline, Resume), `HomePromiseCard`, `Halo`,
  `lib/home-stats.ts` (+ tests), tokens `homeBlue*`. `useHomeData` now asks for 100 sessions and returns `diagnosisTotal`;
  Diagnoses = server total, Fixed / technician are counted from the loaded sessions (no backend counts endpoint). Removed from
  Home (per the design): quick actions, Past diagnoses, Common issues, the ⋮ delete menu, the profile avatar. Dead files
  deleted: `ActiveDiagnosisCard`, `HomeHeader`, `PastDiagnosisSection`, `QuickActions`, `ScanHero`, `ScannerMotif`. The
  timeline text is generic (the mockup's "Inspect the inlet filter" is sample data). The bell now opens Notifications (below).
  The dock was redesigned on 2026-12-16 (above). **Not viewed on web, Android or iOS** (Home needs a signed-in session).
- **Blue Profile: implemented, uncommitted (2026-12-15)** from the approved mockup `mockups/home-blue/profile.html` +
  `profile.css` (approved 2026-12-14; no Penpot board). Only JSX and styling changed: `useProfileStats`, `ProfileAvatarContext`,
  sign out, photo choose / remove and the routes are untouched, so the backend wiring is the same (`GET /appliances` total,
  diagnosis count, `AuthContext`). New: `ProfileAvatar`, `ProfileIcon`, `LottieIcon`, `constants/lottie.ts`,
  `lib/profile-activity-motion.ts` (+ tests), tokens `profileBlue*` / `profile-*`, `assets/lottie/*.json` (avatarRing, sparkle,
  lock, signOut, photo, exported from the mockup's `lottie-anims.js`). **Lottie:** `lottie-react-native` (+ web peer
  `@lottiefiles/dotlottie-react`) installed again for these loops; they play only while Profile is focused and show a still
  frame under reduced motion. **Remotion** cannot run in React Native: the activity card is the same composition (30 fps frame
  maths, count-up, ring, pop) driven by one Reanimated clock, as the mockup says. The shimmer repeats only while a number is
  still loading (4 cycles, then "—"). Sheets now follow the mockup, including Cancel buttons (Remove photo still only with a
  photo); the photo-error text shows as a red pill in the header. tsc, lint, 237/237 tests, web and Android export bundle.
  **Not viewed on web, Android or iOS** (needs a signed-in session); Lottie loops and sheet layout are not device-tested.
- **Notifications screen: implemented, uncommitted (2026-12-15)** from the approved mockup
  `mockups/home-blue/notifications-screen.html` + `notif.css` (no Penpot board; the user's chat request counted as the
  go-ahead). Route `(app)/notifications` (opens from the Home bell, no header, Back returns). New: `lib/notifications.ts`
  (+ tests), `lib/notification-store.ts`, `hooks/useNotifications.ts`, `components/notifications/*` (`NotificationsView`,
  `NotificationCard`, `CaughtUp`, `BellSolid` / `SwingingBell`), tokens `notificationColors` / `notificationShadows` /
  `notificationMotion`, `AuthIcon` shield / chat / arrow, `AuthBackdrop` glow props. Built from the same `GET /diagnosis` list
  as Home: **no backend change**. Rules: an OPEN diagnosis with no verdict becomes "Unfinished diagnosis" **3 minutes** after
  its last activity (the user's number; the mockup note says about 24 h); an OPEN `TECHNICIAN_REQUIRED` one shows at once as
  "Technician required"; closed technician alerts show under Earlier (newest 3). The Home bell shows the unread count
  (9+ cap). Tapping a card marks it read and opens `/diagnose/:id`; **Mark all read removes every notification** (keys include
  `updatedAt`, so new activity notifies again). Read / cleared state is a small JSON file per account in the document folder
  (memory only on web). The bell swing and red dot play once. tsc, lint, 222/222 tests. **Not viewed on web, Android or iOS;
  the 3-minute timing and navigation are not device-tested.** No push notifications (only while the app is open).
- **Blue Welcome / Log in / Sign up / Account created: implemented, uncommitted (2026-12-15)** from the approved mockup
  `mockups/home-blue/auth-combined.html` (no Penpot boards). Includes your app icon on these screens, the radar and
  floating-picture loops (focus only, off under reduced motion), and `auth-*` tokens. Forgot Password and the rest of the
  app are still green. Compared with the mockup on web at 375×812; **not run on Android or iOS**. Local backend probes:
  health ready 200, unknown login 401, invalid sign up 400. No real account was created. tsc, lint, 199/199 tests.
  **Revision awaiting user approval (2026-12-15):** Welcome is now the splash (about 2.2 s, then replaces itself with Log in;
  shown once per app run, signed-in users skip it), no description and no action bar; the top Log in | Sign up switch and back
  button are gone; Sign up has "Already have an account? Log in". Implemented on the user's instruction before approval.
  Keyboard jerk and blue flash (user-reported 2026-12-15) fixed: Log in / Sign up layout no longer changes with the
  keyboard (`useKeyboardReveal` only scrolls). Also: the submit button stays above the keyboard on the password field, and autofill is off on the email / username fields (not on passwords). **Keyboard behaviour not yet confirmed on a device.**
- **Blue Forgot Password: implemented, uncommitted (2026-12-15)** from the approved mockup `mockups/home-blue/forgot.html`
  (5 screens; the user's chat request to build it counted as the go-ahead, no Penpot board). Only JSX and styling changed;
  `useForgotPasswordForm`, `password-reset.ts`, `auth-api.ts` and the backend are untouched. New: `ForgotTileIcon`
  (lock / mail / key loops), `ResetDoneView`, `AuthConfetti` (moved out of `AccountCreatedView`), restyled `ResetCodeInput`,
  `BlueSubmitButton` `disabled`, tokens `brandTint` / `brandOff`. Checks: tsc, lint, 199/199 frontend tests, backend
  2,732/2,732 (DB-free), backend typecheck. **Not viewed on web, Android or iOS.** The tile loops and caret blink still need
  loop approval under CLAUDE.md §4.
- **Sticker OCR (Tesseract): frozen.** `4c51619` is committed, deployed and measured on Render (2026-12-11): 3 / 9
  correct (2 are unreadable images), 1 partial, 5 not found, 0 wrong, avg 13.17 s; identical results to `927e0c2`.
- **Groq Vision sticker OCR: committed, pushed, deployed on Render (`70df4d1`) and tested by the user on a physical
  device against the Render backend** (user-reported 2026-12-14; Render has `GROQ_API_KEY` and
  `OCR_STICKER_PROVIDER=groq`; phone model and sticker results not recorded). QA will test separately on their own
  phone with a preview APK; no QA results yet. Decision: **Groq Vision is the primary OCR provider when enabled; Tesseract remains the fallback.** The
  code default is still `tesseract`; `groq` needs `OCR_STICKER_PROVIDER=groq` and `GROQ_API_KEY`. Contract and mobile
  app unchanged (`CONTEXT.md` §7.2). Automated tests mock Groq.
- **Vision POC** (2026-12-12, all 9 authorized requests used): brand 7/7 and model 7/7 exact on small web images (not
  phone photos), median 1.05 s locally; Tesseract on Render: brand 2/7, model 1/7. Zero Data Retention not confirmed.
- **Forgot Password** (`7654bc6`), **Expo SDK 58.1.2** (`2986a61`), **auth concurrency hardening** (`21e38db`) and
  **`TRUST_PROXY_HOPS`** (`85fac41`) are committed and pushed. Render's real proxy hop count is **unverified**; the
  default `0` trusts no proxy.
- A Render service is live (§3). QA testing with a preview APK is pending. Recent features need device testing (§8).

### Sticker OCR, Tesseract path (technical detail: `CONTEXT.md` §7.2)

- 77-image corpus (7 real stickers plus variations): brand read 52 / 73, right model offered 14 / 73, no wrong
  `DETECTED`. Phone QA (2026-12-11, user-reported): TCL and Dawlance scans were inconsistent.
- Manual entry is the intentional fallback. The app prefills only `DETECTED` values.

## 2. Git state

- Branch `feat/backend-setup` (upstream `origin/feat/backend-setup`, the only remote branch).
- `HEAD` is `70df4d1`, level with the local upstream ref (2026-12-14), and is what Render runs (user-reported
  2026-12-14).
- Uncommitted: `fixit-backend/CONTEXT.md`, this file, and a one-line Vision prompt change with tests (2026-12-14):
  `sticker-vision.ts`, `sticker-vision.service.test.ts`. Push only when the user asks. A push auto-deploys to Render.
- That prompt change targets a user-reported misread of a Midea phone photo (`MSAGC-18HRFN1-QC4G` read as
  `MSAG-18PRFN-QACAG`). **Not tested against Groq.** Mocked only: `npm test` 2,732/2,732, typechecks, build,
  `test:ocr-real` 3/3 (last two before the test fixture moved). Photo kept git-ignored in
  `tests/ocr-real/fixtures/camera/`.
- `core.autocrlf=true` with no `.gitattributes`: see `CONTEXT.md` §14.6 before relying on a fresh checkout.
- `fixit-backend/flow-docs/` is local only (git-ignored). Updated 2026-12-14 for Groq Vision sticker OCR, the auth
  locking (`21e38db`) and `TRUST_PROXY_HOPS`; after backend changes run `node flow-docs/shared/build-source.cjs` from
  `fixit-backend/`. Obsidian vault `D:\fixit-vault` mirrors this file in `Project/`.

## 3. Release readiness: Render QA and EAS QA APK

**Render: live.** Service `fixit` (`https://fixit-kmmj.onrender.com`), Free plan, Singapore, 0.15 CPU / 512 MB,
auto-deploys `feat/backend-setup`; `70df4d1` deployed with `GROQ_API_KEY` and `OCR_STICKER_PROVIDER=groq`
(user-reported 2026-12-14). `/health/live` last agent-checked 2026-12-11 (on `4c51619`). No health check path is
configured. Database state was not inspected. **QA testing with the preview APK: pending.**

**Database (decided):** Render QA uses the existing Neon database `fixit-development-preserved`, which is also intended
for eventual production. Before deployment:
- Verify its migration status **read-only** (last recorded: 8 applied, 0 pending, §5; not re-checked).
- Take a **Neon snapshot before any QA traffic**.

**Backend / Render settings (planned list; verify against the live service):**
- Review env vars: with `NODE_ENV=production` the server refuses to start without `PASSWORD_RESET_HMAC_SECRET`,
  `MAIL_PROVIDER=brevo`, the Brevo key and sender, and `GOOGLE_API_KEY` (`CONTEXT.md` §9).
- `TRUST_PROXY_HOPS` exists (default 0). Set it only after Render's hop count is verified from evidence; if it cannot
  be, leave it unset and accept that clients share one rate-limit bucket (`CONTEXT.md` §5.1).
- Planned Render settings: Free Web Service, Singapore, root `fixit-backend`, Node 22 (`NODE_VERSION=22`), health check
  `/health/live`, no manual `PORT`, optional providers and API docs off, rate limiting on.
- Build command: `prisma` (needed by `postinstall`) and `typescript` (needed by `build`) are devDependencies, so the
  build must install dev dependencies (e.g. `npm ci --include=dev && npm run build`); `npm run migrate` only with
  approval; start with `npm start`. No `render.yaml` and no Node `engines` pin exist.
- OCR downloads `eng.traineddata` on first use into ephemeral temp storage: expect a slow first OCR after a restart.

**App / EAS (QA uses a preview APK; its build and API URL are not verified):**
- `eas.json` holds no API URL, so the EAS `preview` environment must set `EXPO_PUBLIC_API_URL` to the Render **HTTPS** URL. EAS does not use the local
  gitignored `.env` (`CONTEXT.md` §10).
- `android.buildType: "apk"` is on the `preview` profile (`74190d8`). A release APK likely blocks plain `http`: test
  a local backend with a development build.
- Android package is still the placeholder `com.anonymous.fixit`: decide before distributing a QA build.

**Before production (needs approval):** email deliverability (inbox versus spam, a recipient other than the developer).
The auth hardening (`21e38db`) needs the `PasswordResetCode` table, which both databases have.

## 4. Forgot Password

Done: backend (`6bd199d`, `7654bc6`) and app (`7654bc6`, route `(auth)/forgot-password`, Penpot boards in §11).
Contract, rules, client behaviour and the auth concurrency review and tests: `CONTEXT.md` §5.1.
- User-tested 2026-12-08: the flow on a physical Android device (`MAIL_PROVIDER=console`) and real Brevo delivery.
  iOS not tested; automated tests mock the mailer.
- Resend limit: 3 code requests per email per hour (kept by the user). The 429 message on Resend (board
  `Forgot — 02k`) is not yet seen on a device.

## 5. Verification

| Check (latest run) | Result |
| --- | --- |
| Sticker auto-capture after the second tolerance pass, on the user's Android phone (user-reported 2026-12-17); agent-run `npm test`, `tsc --noEmit`, `npx expo lint` | working fine; 296/296, passed, passed |
| Groq Vision sticker OCR on a physical device against Render `70df4d1` (user-reported 2026-12-14) | tested by the user; individual results not recorded |
| `flow-docs` update (2026-12-14, agent-run): `source.js` regenerated; a script loaded all 5 pages' flow data and checked every path's steps and pipeline nodes. Not viewed in a browser; no backend code changed, so no tests run | 0 problems |
| Groq Vision integration (2026-12-12, agent-run, local, mocked Groq, DB-free): `npm test` (includes the 57 POC tests), `typecheck`, `typecheck:test`, `build`, `test:ocr-real`, POC dry run | 2,729/2,729 in 60 files; passed; passed; passed; 3/3; hashes ok |
| Sticker OCR final (2026-12-11, agent-run, local): `npm test`, sticker/OCR tests, `typecheck`, `typecheck:test`, `build`, `test:ocr-real`, 77-image comparison with `927e0c2`. No device run; Render OCR measured on the OLD deploy `927e0c2` only: 9 images, 3 correct / 1 partial / 5 not found / 0 wrong, avg 13.6 s | 2,622/2,622; 368/368; passed; passed; passed; 3/3; 76 identical, 1 better |
| Auth concurrency work (2026-12-09, user-reported): focused service tests, `npm test`, `typecheck`, `typecheck:test`, `build` | 16/16; 2,304/2,304; passed; passed; passed |
| `TRUST_PROXY_HOPS` (2026-12-09, DB-free, agent-run): `npm test`, `typecheck`, `typecheck:test`, `build` | 2,320/2,320 in 50 files; passed; passed; passed. The backend has no lint script. |
| Backend `npm run test:db`, **full suite** (2026-12-09, **`fixit-test` only**, run by an agent, one run) | **116/116 in 7 files**, 0 failed, no skips reported, 458.65 s (7 min 39 s) |
| Frontend after Expo SDK 58.1.2 (2026-12-09, user-reported): `expo-doctor`, `tsc --noEmit`, `npx expo lint`, Vitest, Android export | 20/20, passed, passed, 186/186, passed |
| Physical Android device after Expo SDK 58.1.2 (2026-12-09, user-reported) | app launched without errors; tested features worked |

- No database tests ran against development. The full run printed totals only (no per-file counts or cleanup detail).
- **No database test covers** session deletion, the `GET /diagnosis` `applianceId` filter or `sort=updated`, or
  `updatedAt` stamping on turn updates.
- No screen rendering tests; hook tests mock React; auth hooks have no unit tests.
- Real Brevo delivery was verified by the user on 2026-12-08 (§4); agents made no Brevo call.
- Sticker OCR on a physical phone: initial user testing of Tesseract (§1) and of Groq Vision (above); Vision accuracy
  across real stickers is not measured.
- **Not run:** backend `build` on the Forgot Password work, iOS, TalkBack, QA testing of the preview APK.

## 6. Databases

| Database | Migrations (last recorded) | Notes |
| --- | --- | --- |
| `fixit-test` | 8 applied, 0 pending | isolated DB-test target (guard allowlist) |
| `fixit-development-preserved` | 8 applied, 0 pending | development; designated for **Render QA** and eventual production |

- `20261208070401_add_password_reset_code` was applied to both on 2026-12-08. The development apply was verified (new
  table; existing structure and row counts unchanged), but **no pre-migration Neon snapshot was taken**. No drift check
  or seed was run.
- Throwaway accounts in development: `ocrcheck_…` (2 test diagnoses), `p31v…` (empty).
- No migrations, seeds, `test:db` or destructive SQL on development without approval (explain, inspect, back up, ask).

## 7. What exists

**App:** tabs Home, Appliances, Diagnoses, Profile behind the floating dock; scan, intake, chat, new appliance,
appliance Details / History and Change password in the parent stack. Signed-out users go to `/welcome`.

All pushed:
- Intake, sticker OCR, chat via `/initial-reply` (`5a12e03`, emulator); appliance delete (`0f6d864`, `test:db`).
- Welcome, Login, Signup (`9f9a19e`, phone-tested 2026-12-01); logo V2 rev 5 with blink (`58af8f7`).
- Appliance Details / History, Home Rev 3 (`9a6bda4`); Profile, Change password, device photo, dock (`14c0153`).
- Chat redesign, voice, intake keyboard fix, EAS (`22643eb`); Home common issue grid (`96c1cc9`).
- Auto-completion, session deletion, parts search A–C (`0b9e9ad`, `281fa1c`).
- Password reset (`6bd199d`, `7654bc6`); Expo SDK 58.1.2 (`2986a61`, device-tested); auth hardening (`21e38db`).

- Optional Groq research and parts are off by default. The development `.env` uses `groq_browser` for parts
  (user-reported); production enablement is a later decision. Parts Phase D ("Find parts" action) is not authorized.
- Development build: `npx eas-cli@latest build --profile development --platform android`.

## 8. Device testing still needed

Restart the backend first. The auth screens, the parts search scenario, the intake keyboard fix, Forgot Password
(console mode) and a general post-upgrade check have already been confirmed on a physical Android phone.

- Auto-completion: auto-confirm, card, Not yet, offline retry, expiry, reopen, Part needed, Technician required,
  Home / appliance / history labels.
- Session deletion: every `⋮` entry point, menu position (Android edge-to-edge, near the dock), cancel / Back, offline
  retry, chat delete (also while replying), toast.
- Chat layout and voice dictation; Home common issue grid; Appliance Details / History, Home Rev 3, dock, empty state
  (needs an account with no saved appliances).
- Profile: both sheets (3-button navigation, bottom padding fix), swipe to dismiss, photo picker, account switching,
  Home and chat avatars, Change password on a throwaway account.

## 9. Open issues and decisions

- **Add appliance:** with `+ Add` removed there is no clear way to add one from Saved Appliances. Decision needed.
- **Session deletion** (review: "Approved with concerns"): delete-versus-appliance-delete deadlock risk and related
  items, unfixed and unproven (`CONTEXT.md` §14.2). Do not fix without approval.
- **Safety gate** may be over-cautious (kettle cut-out, fridge frost escalated).
- **Auto-completion** wording limits, **parts search** limits and intermittent **Gemini 503s** (`CONTEXT.md` §14.3–14.5).
- **Chat:** no research citations or NEEDS_PART / TECHNICIAN_REQUIRED "complete" action; Back returns to the previous
  stack screen.
- **FormMessage contrast:** `error` text on `error-soft` is below AA outside the chat (which uses `ChatErrorNotice` with
  `error-strong`).
- **iOS:** still uses the template `assets/expo.icon`.
- **Groq timeouts:** the SDK's abort is likely not recognised (inferred from source; research and parts affected,
  `CONTEXT.md` §13). Not changed.
- **OCR limitations** are accepted and listed in `CONTEXT.md` §7.2. iOS HEIC and long conversations are untested.
- **Design follow-ups:** Home Rev 3 boards show the old dock; no chat-avatar board; `Profile — 03 … b` password hint
  differs from the app; the mic listening pulse is not listed among the approved loops in `CLAUDE.md` §4.
- **Tooling:** `expo-doctor` 20/20 (2026-12-09); `npm install` reported 3 moderate advisories (not re-checked after the
  upgrade); on the emulator use `adb reverse tcp:3000 tcp:3000` with `EXPO_PUBLIC_API_URL=http://127.0.0.1:3000`.

## 10. Next action

1. **QA test on the preview APK:** QA tests on their own phone against Render. Check that the APK was built with
   `EXPO_PUBLIC_API_URL` = the Render HTTPS URL; during QA scans, read the `[ocr-sticker:provider]` lines in the
   Render log. Before production: Groq data-retention and Preview-model terms. Render OCR baselines are in the
   Obsidian vault, `OCR/Render Baselines/` (two `ocrtest` accounts there still need cleanup).
2. Still open from Render QA preparation (§3), each step with approval: read-only migration check of
   `fixit-development-preserved`, Neon snapshot before QA traffic, verify the proxy hop count.
3. Package ID decision (`com.anonymous.fixit`) before wider distribution of the APK (§3).
4. Before production: verified Render `TRUST_PROXY_HOPS`, email deliverability (§3).
5. Device-test the items in §8; add database tests for the gaps in §5 (running them needs approval).
6. Pending design: Appliances list follow-ups, the add-appliance decision.

## 11. Approval records

| Penpot page / boards | Approved |
| --- | --- |
| `dock-compact.html` mockup: compact tab dock (third version) | 2026-12-16 |
| `password.html` mockup: Change password **Concept B** (3 screens, avatarRing / lock loops; user asked to build it in chat) | 2026-12-16 |
| Auth `01`–`05` | date not recorded |
| Brand Assets V2 rev 5 and blink | date not recorded |
| Home Rev 3, `Home — 04 Motion Spec` (3 ambient loops) | 2026-12-02 |
| `Appliance` page, 12 boards | 2026-12-02 |
| `Appliances — 02 … (Rev 2)`, `03 Empty state motion spec` | date not recorded |
| `Profile` `01`–`04` | 2026-12-03 |
| `Diagnosis Chat`: `Chat — 01`, `01b`, `02`, `03`, `04`/`04b`/`04c` (`05` reference) | 2026-12-03 |
| `Home — 06 Common issue grid (proposal)` | 2026-12-04 |
| `Chat — 06`, `06b`–`06h` | 2026-12-04 |
| `Delete — 01`–`12` | 2026-12-07 |
| `Auth` page, `Forgot — 01`–`05` | 2026-12-08 |
| `Forgot — 02k Resend limit` (message wording; board drawn after the code) | 2026-12-08 |
| `auth-combined.html` mockup: Welcome, Log in, Sign up, Account created (with app icon and dial loops) | 2026-12-15 |
| `home-combined.html` mockup: Home (dial, stats, timeline, promise; user asked to build it in chat) | 2026-12-15 |
| `notifications-screen.html` mockup: Notifications (4 screens; user asked to build it in chat) | 2026-12-15 |
| `profile.html` mockup: Profile, photo sheet, sign-out sheet (Remotion activity card, Lottie icons; user asked to build it in chat) | approved 2026-12-14, built 2026-12-15 |
| `appliance-details.html` mockup: Appliance details (user asked to build it in chat) | approved 2026-12-15, built 2026-12-16 |
| `appliances-combined.html` mockup: Appliances tab (user asked to build it in chat) | approved 2026-12-14, built 2026-12-16 |

| `diagnoses-combined.html` mockup: Diagnoses tab without appliance chips (user asked to build it in chat) | approved 2026-12-14, built 2026-12-16 |
| Diagnoses on one screen, past screen and stats removed (user chat request; no board) | 2026-12-16 |
| `appliance-loops.html`: loops for the other 8 appliance kinds (user asked to add them in chat) | 2026-12-16 |
| `scanner.html` **Concept B**: scanner with live guidance and auto-capture (user chat request; no board) | 2026-12-17 |

`intake-final.html` and `intake-issues.html` mockups: intake form, with the header `orb` and four tile icon loops (user asked to build them in chat): 2026-12-17.

Database test, commit and live provider approvals do not carry over to a new session.
