# Fix-It — Current Status

Snapshot of where the project is **now**. Read `CLAUDE.md` (rules), `PROJECT_PLAN.md` (product and phases) and this file
at the start of every session. Contracts, technical history and lessons are in `fixit-backend/CONTEXT.md` (history:
§14; the long per-feature log of 2026-12-11 to 12-17 is §14.8). Replace stale content rather than appending, and keep
this file under 200 lines. Do not trust this file blindly: check `git status`.

**Last updated:** 2026-12-24.

## 1. Now

- **Expo SDK 58 updates (2026-12-24): uncommitted; APK rebuild pending (user runs it).** `expo install --fix`: `expo`
  58.1.5, `react-native` 0.88.2, worklets 0.13.3, `expo-router` 58.1.2, `@expo/ui` 58.2.1 and patches. Passed: `tsc`,
  lint, Vitest 317/317, Expo Doctor 20/20, Android JS export. **Not run:** native build, device check. Root
  `npm audit`: 10 (1 critical, 3 high), the same before and after the update.
- **Admin dashboard converted to React + Vite (2026-12-24): uncommitted, awaiting review, not deployed.** Plain JS
  (React 19, `@remotion/player`, `lottie-web`); same CSS, API client, auth and hash routes. The three clips now run in
  Remotion (`admin-dashboard/src/remotion/`, motion from the `mockups/home-blue/` mockups). Verified: old vs new in
  headless Chrome against a fake API (flows match; only clock, toast-fade and anti-aliasing pixel differences), real
  local backend for CORS, 400 and 401 only, 42 backend admin tests. **Not run:** a real admin sign-in. JS is now 819 KB
  (251 KB gzipped, was 63). Remotion needs a paid licence for companies with more than 3 people. Sign-in survives a refresh (`sessionStorage`, committed `1d495d4`); the admin token expires after 30 minutes by default.
- **Parts from any HTTPS site (2026-12-23): uncommitted, awaiting review; not deployed, no live search run**
  (`CONTEXT.md` §12). The domain allowlist no longer hides listings; it only gates `VERIFIED`. A listing must name the
  whole part or carry the exact part number; a model match alone no longer counts. A broad name takes the one more
  specific suspected component, and the unused "unverified related pages" orchestrator handling is removed.
- **Parts listings under safety responses: committed (`201f593`); not device-tested** (`CONTEXT.md` §12).
- **Empty parts-search wording: committed (`d1b2ee9`).**
- **Safety block diagnostics: committed (`22b7feb`) and deployed 2026-12-23.** The Gree parts test that day logged no
  `ai.safety_block`. All 33 search results were rejected by the domain allowlist. The 2026-12-22 Dawlance block is still unexplained.
- **Parts search timeout, diagnostics and Groq log privacy: committed (`5d54857`) and deployed 2026-12-22.**
  The deferred `PARTS_LISTING_DOMAINS` idea is no longer needed.
- **Admin backend and reports dashboard: deployed (dashboard on Vercel, backend on Render) and working, including on the
  user's phone (user-reported 2026-12-21).** Backend: `/admin/auth/{login,logout,me}`, `/admin/reports` (list, detail,
  `PATCH …/status`), `npm run admin:create`; contracts in `CONTEXT.md` §9a. The first admin is on **development only**
  (do not rerun `admin:create`). `ADMIN_JWT_SECRET` is set locally and on Render. Dashboard: `admin-dashboard/` (no
  TypeScript); backend CORS needs its origin (`http://localhost:5173` locally); `Retry-After` is unreadable (60 s used).
  Where the API lacks data it differs from the mockup: Conversation ID column instead of the AI answer; no date filter,
  "unsafe first" sort, message-ID search or whole conversation.
- **Chat (committed, not device-tested):** rebuilt from `chat-combined.html`, with model-sticker photos in chat
  (`POST /diagnosis/:id/photos`, no AI call), `POST /complete` closing a no-verdict chat as `UNRESOLVED`, and Report /
  Copy / Mark done under the newest AI answer. On Android, scrolling no longer closes the keyboard. `expo-clipboard` is
  native, so the dev build must be rebuilt.
- **AI Phase 5 (OpenAI adapter): committed.** Gemini stays the default; `OPENAI_MODEL` is unchosen; mocked tests only.
  **Do not set `openai` on Render** (Phase 6, privacy/D9 not approved). 5 older `npm audit` findings (via the `prisma`
  CLI) are open. Plan: vault `Decisions/Provider-Independent AI Tool Calling Architecture.md`.
- **Gemini 503 retry (pushed):** only 500/503/504, at most 2 retries under one shared `GEMINI_TIMEOUT_MS` deadline;
  never 429; **no fallback model** (needs separate approval). Mocked tests only; no live recovery observed.
  `CONTEXT.md` §14.5.
- **Blue theme redesign, all screens: committed and pushed**, built from the `mockups/home-blue/` HTML mockups (§11),
  including the saved-appliance intake. Details and per-screen caveats: `CONTEXT.md` §14.8. **Not viewed on iOS**; most
  screens were checked on web only, and Android device checks are partial (§8).
- **Sticker auto-capture + scanner Concept B:** verified on the user's Android phone (user-reported 2026-12-17).
  VisionCamera 5 + ML Kit, one `/ocr/sticker` call, Android `minSdkVersion` 26 (older APKs need a rebuild). Moving
  capture, photo orientation, heat and dim light were not individually reported; iOS not run.
- **Sticker OCR:** Groq Vision is primary when `OCR_STICKER_PROVIDER=groq` (set on Render, user-reported 2026-12-14);
  Tesseract is the frozen fallback (Render: 3 / 9 correct, 0 wrong, avg 13.17 s) and the code default. The 2026-12-17
  backend fixes have no live Groq check. **Open:** the cause of the LG photo's Groq 400/422 is unknown until a rescan.
- **Render QA:** the service is live; QA testing with a preview APK is pending (§3). Render's real proxy hop count is
  **unverified**, so `TRUST_PROXY_HOPS` stays at the default `0`.

## 2. Git state

- Branch `feat/backend-setup`; `HEAD` is `201f593` (checked 2026-12-23; remote not re-checked). Push only when the
  user asks (Render auto-deploys it). Uncommitted: parts from any HTTPS site (backend source, tests, `CONTEXT.md`,
  `README.md`, `.env.example`), `PROJECT_PLAN.md` and this file.
- `core.autocrlf=true` with no `.gitattributes`: see `CONTEXT.md` §14.6 before relying on a fresh checkout.
- `fixit-backend/flow-docs/` is local only (git-ignored); after backend changes run
  `node flow-docs/shared/build-source.cjs` from `fixit-backend/`. Obsidian vault `D:\fixit-vault` mirrors this file in
  `Project/`.

## 3. Release readiness: Render QA and EAS QA APK

Full checklist and Render / EAS settings: `CONTEXT.md` §14.8 ("Release readiness"). Key points:
- **Render** service `fixit` (`https://fixit-kmmj.onrender.com`), Free plan, Singapore, auto-deploys the branch. No
  health-check path is configured. Database state was not inspected.
- **Database (decided):** QA uses the existing Neon `fixit-development-preserved`. Before QA traffic: verify migration
  status **read-only** and take a **Neon snapshot**.
- **EAS:** `eas.json` has no API URL, so the `preview` environment must set `EXPO_PUBLIC_API_URL` to the Render **HTTPS**
  URL. The Android package is still the placeholder `com.anonymous.fixit`: decide before distributing a QA build.
- **Before production (needs approval):** verified `TRUST_PROXY_HOPS`, email deliverability, Groq data-retention terms.

## 4. Forgot Password

Done: backend and app (route `(auth)/forgot-password`). Contract, rules and the auth concurrency review: `CONTEXT.md`
§5.1. User-tested 2026-12-08 on a physical Android phone (console mail mode) and with real Brevo delivery; iOS not
tested. Resend limit is 3 code requests per email per hour (kept by the user); the 429 message on Resend (board
`Forgot — 02k`) is not yet seen on a device.

## 5. Verification

| Check (latest run) | Result |
| --- | --- |
| Parts from any site (2026-12-23): backend `typecheck`, `typecheck:test`, `npx vitest run --testTimeout=30000`; root `tsc`, `vitest run src`; ESLint on changed `.ts` | clean; clean; 75 files, 3,114/3,114; clean; 317/317; 0 errors (6 `import/first` warnings) |
| Parts under safety (2026-12-23): backend `typecheck`, `typecheck:test`, Vitest; root `tsc`, `vitest run src`; ESLint on changed `.ts` | clean; clean; 3,103/3,103; clean; 317/317; 0 errors (2 warnings) |
| Parts wording (2026-12-23): backend `typecheck`, `typecheck:test`, ESLint on changed `.ts` files, `npx vitest run --testTimeout=30000` | clean; clean; 0 errors (4 warnings); 75 files, 3,096/3,096 |
| Safety block log (2026-12-23): backend `typecheck`, `typecheck:test`, ESLint on changed `.ts` files, `npx vitest run --testTimeout=30000` | clean; clean; 0 errors (5 warnings); 75 files, 3,040/3,040 |
| Parts and log privacy (2026-12-22): backend `typecheck`, `typecheck:test`, root ESLint on changed `.ts` files, Vitest | clean; clean; 0 errors (warnings only); 75 files, 3,028/3,028 with `--testTimeout=30000` |
| Admin API (2026-12-21, agent-run, DB-free): backend `tsc --noEmit` (+ test tsconfig), full `npm test`, ESLint on admin files | clean; 67 files, 2,855/2,855; 0 errors |
| Chat rebuild (2026-12-18): frontend `tsc`, lint, Vitest | clean; clean; 316 pass |
| Sticker auto-capture on the user's Android phone (user-reported 2026-12-17) | working fine |
| Groq Vision sticker OCR on a physical device against Render (user-reported 2026-12-14) | tested by the user; individual results not recorded |

- Older runs: `CONTEXT.md` §14.8 and §14.1. At the default 5 s timeout, full parallel runs have intermittent timeouts in
  sticker and admin tests; they pass alone.
- No database tests ran against development. **No database test covers** session deletion, the `GET /diagnosis`
  `applianceId` filter or `sort=updated`, or `updatedAt` stamping on turn updates.
- **Not run for the current change:** database tests, any live provider call. Also not run: iOS, TalkBack, QA testing of
  the preview APK.

## 6. Databases

| Database | Migrations (last recorded 2026-12-21) | Notes |
| --- | --- | --- |
| `fixit-test` | 10 applied, 0 pending | isolated DB-test target (guard allowlist); no admin account |
| `fixit-development-preserved` | 10 applied, 0 pending | development; designated for **Render QA** and eventual production; holds the first admin |

- The development apply of `add_password_reset_code` (2026-12-08) was verified, but **no pre-migration Neon snapshot was
  taken**. No drift check or seed.
- No migrations, seeds, `test:db` or destructive SQL on development without approval (explain, inspect, back up, ask).

## 7. What exists

**App:** tabs Home, Appliances, Diagnoses, Profile behind the floating dock; scan, intake, chat, new appliance,
appliance Details / History, Notifications and Change password in the parent stack. Signed-out users go to `/welcome`.
Chat, voice, auto-completion, session deletion and parts search are done (history: `CONTEXT.md` §14.1).
- Optional Groq research and parts are off by default. The development `.env` uses `groq_browser` for parts
  (user-reported); production enablement is a later decision. Parts Phase D ("Find parts" action) is not authorized.
- Development build: `npx eas-cli@latest build --profile development --platform android`.

## 8. Device testing still needed

Restart the backend first. The auth screens, the parts search scenario, the intake keyboard fix, Forgot Password
(console mode), sticker auto-capture and a general post-upgrade check are confirmed on a physical Android phone.

- Blue redesign screens on Android / iOS: Home, Notifications (3-minute rule, navigation), Profile (sheets, Lottie
  loops), Change password (keyboard fit), Appliances, Appliance details, Diagnoses, tab dock, intake form and issue tiles,
  log in / sign up keyboard behaviour.
- Auto-completion: auto-confirm, card, Not yet, offline retry, expiry, reopen, Part needed, Technician required,
  Home / appliance / history labels.
- Session deletion: every `⋮` entry point, menu position (Android edge-to-edge, near the dock), cancel / Back, offline
  retry, chat delete (also while replying), toast.
- Chat layout, photo, report / copy and keyboard behaviour; voice dictation; empty state (needs an account with no saved
  appliances); Profile photo picker and account switching; the new app icons and splash (native rebuild).

## 9. Open issues and decisions

- **AI response reports:** undecided whether a report keeps copies of the two messages when the user deletes the chat
  (they cascade today), and whether to record who changed a status.
- **Add appliance:** with `+ Add` removed there is no clear way to add one from Saved Appliances. Decision needed.
- **Session deletion** (review: "Approved with concerns"): delete-versus-appliance-delete deadlock risk and related
  items, unfixed and unproven (`CONTEXT.md` §14.2). Do not fix without approval.
- **Safety gate** may be over-cautious (kettle cut-out, fridge frost escalated).
- **Auto-completion** wording limits, **parts search** limits and intermittent **Gemini 503s** (`CONTEXT.md` §14.3–14.5).
- **Chat:** no research citations or NEEDS_PART / TECHNICIAN_REQUIRED "complete" action; Back returns to the previous
  stack screen.
- **Appliances tab:** grid says "Fixed" where details says "Completed"; the list picture ignores the backend's
  `applianceKind`; the empty state keeps the old green style.
- **FormMessage contrast:** `error` text on `error-soft` is below AA outside the chat (which uses `ChatErrorNotice` with
  `error-strong`).
- **Branding:** the blue crossed-tools icon (`assets/brand/fixit-tools-icon-source.png`) is the app, adaptive, splash,
  favicon and iOS icon and the Saved Appliances empty state; no themed (monochrome) icon. `AuthLogoAnimation` has no
  caller left. `assets/brand/*.svg` and the `brand` tokens on unredesigned screens are still the green visor style.
- **Groq logs:** `providerFailedGeneration` is not filled from real errors (and is omitted by default).
- **OCR limitations** are accepted and listed in `CONTEXT.md` §7.2. iOS HEIC and long conversations are untested.
- **Design follow-ups:** Home Rev 3 boards show the old dock; no chat-avatar board; the mic listening pulse and the
  Forgot Password tile loops / caret blink are not listed among the approved loops in `CLAUDE.md` §4.
- **Tooling:** `npm install` reported 3 moderate advisories (not re-checked after the Expo upgrade); on the emulator use
  `adb reverse tcp:3000 tcp:3000` with `EXPO_PUBLIC_API_URL=http://127.0.0.1:3000`; run Vitest from `D:\` (a lower-case
  `d:\` path makes it fail to start).

## 10. Next action

1. **Parts from any site:** user review, then commit on request (a push deploys). Then one live Gree search to check
   result quality: the stricter name match may hide listings that use other names for the part. Also watch Gemini
   503 recovery.
2. **QA test on the preview APK** on QA's own phone against Render. Check that the APK was built with
   `EXPO_PUBLIC_API_URL` = the Render HTTPS URL; read the `[ocr-sticker:provider]` lines in the Render log. Render OCR
   baselines are in the vault, `OCR/Render Baselines/` (two `ocrtest` accounts there still need cleanup).
3. Render QA preparation (§3), each step with approval: read-only migration check of `fixit-development-preserved`, Neon
   snapshot before QA traffic, verify the proxy hop count.
4. Package ID decision (`com.anonymous.fixit`) before wider distribution of the APK.
5. Device-test the items in §8; add database tests for the gaps in §5 (running them needs approval).
6. Pending design: the add-appliance decision and Appliances list follow-ups.

## 11. Approval records

| Penpot page / boards / mockups | Approved |
| --- | --- |
| Earlier Penpot boards (Auth, Brand V2, Home Rev 3, Appliance, Profile, Chat, Delete, Forgot) and the 2026-12-14 to 12-15 mockups | `CONTEXT.md` §14.8 |
| `dock-compact.html` mockup: compact tab dock (third version) | 2026-12-16 |
| `password.html` mockup: Change password **Concept B** (user asked to build it in chat) | 2026-12-16 |
| `diagnoses-combined.html` mockup: Diagnoses tab without appliance chips | approved 2026-12-14, built 2026-12-16 |
| Diagnoses on one screen, past screen and stats removed (user chat request; no board) | 2026-12-16 |
| `appliance-loops.html`: loops for the other 8 appliance kinds (user asked in chat) | 2026-12-16 |
| `scanner.html` **Concept B**: scanner with live guidance and auto-capture (user chat request; no board) | 2026-12-17 |
| `intake-final.html` and `intake-issues.html` mockups: intake form, header `orb`, four tile icon loops (user asked in chat) | 2026-12-17 |
| `chat-combined.html` mockup: chat screen (approved 2026-12-14, build requested in chat) | 2026-12-18 |
| `admin-reports.html` mockup: web admin dashboard for AI response reports, all 5 screens, with its Lottie and Remotion (user replied `approved`; HTML mockup, no Penpot board) | 2026-12-18 |
| `admin-login.html` mockup, concept A "Split brand panel": web admin sign-in with its Lottie and Remotion; success redirects to the dashboard (user replied `approved A`; HTML mockup, no Penpot board) | 2026-12-21 |
| `intake-saved.html` mockup: saved-appliance "New diagnosis" form in the blue theme (user replied `approved`; HTML mockup, no Penpot board; built 2026-12-18, not device-tested) | 2026-12-18 |
| Saved Appliances empty state: blue app icon replaces the visor logo (user chat request; no board) | 2026-12-21 |

Database test, commit and live provider approvals do not carry over to a new session.
