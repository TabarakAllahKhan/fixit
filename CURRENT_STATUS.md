# Fix-It — Current Status

Snapshot of where the project is **now**. Read `CLAUDE.md` (rules), `PROJECT_PLAN.md` (product and phases) and this file
at the start of every session. Contracts, technical history and lessons are in `fixit-backend/CONTEXT.md` (history:
§14; the long per-feature log of 2026-12-11 to 12-17 is §14.8). Replace stale content rather than appending, and keep
this file under 200 lines. Do not trust this file blindly: check `git status`.

**Last updated:** 2026-12-21.

## 1. Now

- **Admin backend and reports dashboard (2026-12-21): working together, no issues so far (user-reported 2026-12-21).**
  Committed and pushed (`2a097fb`, `109afb1`). The user tested it locally; the deployed services are not yet checked.
  Backend: `/admin/auth/{login,logout,me}`, `/admin/reports` (list, detail, `PATCH …/status`), `npm run admin:create`;
  contracts in `CONTEXT.md` §9a. Migration `20261221090000_add_admin` is applied to both Neon DBs; the first admin is on
  **development only** (do not rerun `admin:create`). `ADMIN_JWT_SECRET` is set locally and on the Render service `fixit`.
  Dashboard: `admin-dashboard/` (no TypeScript). It differs from the mockup where the API lacks data: Conversation ID
  column instead of the AI answer; no date filter, "unsafe first" sort, message-ID search or whole conversation.
  Agent-run checks: backend tsc, ESLint, Vitest (2855 pass), Vite build, mock-API browser run. Not confirmed here: the
  Render deploy, or a deployed dashboard with its origin in `CORS_ALLOWED_ORIGINS`.
- **Chat keyboard fix (2026-12-21, committed and pushed `b7130de`):** on Android, scrolling the chat no longer closes
  the keyboard (`keyboardDismissMode` `none`). tsc and lint passed; not device-tested.
- **Chat screen rebuilt from `chat-combined.html` (2026-12-18, committed, not device-tested).** Photo of the model
  sticker in chat (`POST /diagnosis/:id/photos`, sticker reader only, ~360px thumbnail in message metadata, no AI call,
  idempotent by `requestId`); `POST /complete` now also closes an OPEN chat with no verdict as `UNRESOLVED`; Report /
  Copy / Mark done row under the newest AI answer only (gone once the chat continues). Report endpoint is built (committed; migration
  `20261220120000` applied to both Neon DBs 2026-12-20); the client calls `POST /diagnosis/:sessionId/messages/:messageId/report` `{reason: UNSAFE_ADVICE|WRONG_FOR_APPLIANCE|
  NOT_HELPFUL|OTHER, comment?}` (comment only for OTHER, max 500; 409 `REPORT_ALREADY_EXISTS` = sent); until it exists
  the UI shows a retry error. New native module `expo-clipboard` (dev build must be rebuilt). Checks run: backend tsc +
  full Vitest (2793 pass), frontend tsc, lint, Vitest (316 pass). Not run: DB tests, live providers, device/iOS.
- **Saved-appliance intake rebuilt in the blue theme (2026-12-18, committed, not device-tested):** logic unchanged.
- **Admin dashboard mockup approved 2026-12-18:** `mockups/home-blue/admin-reports.html` (git-ignored, local only).
- **Admin sign-in (Phase 1, 2026-12-21, committed):** `admin-dashboard/`, from mockup concept A. Backend CORS needs the
  dashboard origin (`http://localhost:5173` locally); `Retry-After` is unreadable (60 s used).
- **Provider-independent AI tool calling: Phase 0 done, Phase 1 approved by the user (both 2026-12-21, uncommitted).**
  Plan: vault `Decisions/Provider-Independent AI Tool Calling Architecture.md`. Phase 0: `gemini.request-golden.test.ts`
  + snapshot (today's `interactions.create` calls; update only for an approved change; `get_repair_steps` execution and
  the 4000-character result cut are not covered). Phase 1: `services/ai/types.ts`, `services/ai/tools/schema.ts`
  (`compileToolSchema`) and `ai-tool-compiler.test.ts`; **not wired in**, Gemini unchanged. D1 (Zod as the single schema
  source) accepted with it. Passed: full backend Vitest 2884/2884, `tsc` (both configs), ESLint on new files.
  **Phase 2 not started: wait for the user to ask.** Open before it: D2a (needs compiler support) and D10.
- **Gemini 503 retry (pushed in `66c6805`, 2026-12-18; Render deploy not checked):** `services/ai/provider.ts` retries
  only 500/503/504, at most 2 times under one shared `GEMINI_TIMEOUT_MS` deadline; never 429; **no fallback model**
  (needs separate approval). Mocked tests only; no live recovery observed. `CONTEXT.md` §14.5.
- **Blue theme redesign, all screens (2026-12-14 to 12-17): committed and pushed** (through `748e0d8`). Welcome / Log in /
  Sign up / Forgot Password, Home, Notifications, Profile, Change password, Appliances, Appliance details, Diagnoses (one
  screen), floating compact tab dock, appliance picture loops, blue intake form with common-issue tiles. Built from the
  `mockups/home-blue/` HTML mockups (user chat approvals, §11). Details and per-screen caveats: `CONTEXT.md` §14.8.
  **Still not viewed on iOS**; most screens were checked on web only, and Android device checks are partial (§8).
- **Sticker auto-capture + scanner Concept B:** verified on the user's Android phone after the second tolerance pass
  (user-reported 2026-12-17). VisionCamera 5 + ML Kit, one `/ocr/sticker` call, Android `minSdkVersion` 26 (older APKs
  need a rebuild). Moving capture, photo orientation, heat and dim light were not individually reported; iOS not run.
- **Sticker OCR:** Groq Vision is primary when `OCR_STICKER_PROVIDER=groq` (Render has it set, user-reported 2026-12-14);
  Tesseract is the fallback and is frozen (`4c51619`; Render: 3 / 9 correct, 0 wrong, avg 13.17 s). The code default is
  still `tesseract`. 2026-12-17 backend fixes (Vision provider status log, `MODÈLE` label, spaced suffix, Groq nested
  error code) have no live Groq check. **Open:** the cause of the LG photo's Groq 400/422 is unknown until a rescan.
- **Render QA:** the service is live; QA testing with a preview APK is pending (§3). Render's real proxy hop count is
  **unverified**, so `TRUST_PROXY_HOPS` stays at the default `0`.

## 2. Git state

- Branch `feat/backend-setup`, level with `origin/feat/backend-setup` (checked 2026-12-21); `HEAD` is `3f62ee4`.
  Render auto-deploys pushes to this branch; push only when the user asks.
- Uncommitted (2026-12-21): this file and the Phase 0 and 1 files (all untracked): `services/ai/types.ts`, `services/ai/tools/`, the golden test, its `__snapshots__/` and `ai-tool-compiler.test.ts`.
- `core.autocrlf=true` with no `.gitattributes`: see `CONTEXT.md` §14.6 before relying on a fresh checkout.
- `fixit-backend/flow-docs/` is local only (git-ignored); after backend changes run
  `node flow-docs/shared/build-source.cjs` from `fixit-backend/`. Obsidian vault `D:\fixit-vault` mirrors this file in
  `Project/`.

## 3. Release readiness: Render QA and EAS QA APK

Full checklist and Render / EAS settings: `CONTEXT.md` §14.8 ("Release readiness"). Key points:
- **Render** service `fixit` (`https://fixit-kmmj.onrender.com`), Free plan, Singapore, auto-deploys the branch. No
  health-check path is configured. Database state was not inspected.
- **Database (decided):** QA uses the existing Neon `fixit-development-preserved`. Before QA traffic: verify migration
  status **read-only** (last recorded 2026-12-21: 10 applied, 0 pending) and take a **Neon snapshot**.
- **EAS:** `eas.json` has no API URL, so the `preview` environment must set `EXPO_PUBLIC_API_URL` to the Render **HTTPS**
  URL. The Android package is still the placeholder `com.anonymous.fixit`: decide before distributing a QA build.
- **Before production (needs approval):** verified `TRUST_PROXY_HOPS`, email deliverability, Groq data-retention terms.

## 4. Forgot Password

Done: backend (`6bd199d`, `7654bc6`) and app (route `(auth)/forgot-password`, blue redesign 2026-12-15). Contract, rules
and the auth concurrency review: `CONTEXT.md` §5.1. User-tested 2026-12-08 on a physical Android phone (console mail
mode) and with real Brevo delivery; iOS not tested. Resend limit is 3 code requests per email per hour (kept by the
user); the 429 message on Resend (board `Forgot — 02k`) is not yet seen on a device.

## 5. Verification

| Check (latest run) | Result |
| --- | --- |
| Admin API (2026-12-21, agent-run, DB-free): backend `tsc --noEmit` (+ test tsconfig), full `npm test`, ESLint on admin files | clean; 67 files, 2,855/2,855; 0 errors |
| Sticker auto-capture after the second tolerance pass, on the user's Android phone (user-reported 2026-12-17); agent-run frontend `npm test`, `tsc --noEmit`, `npx expo lint` | working fine; 296/296, passed, passed |
| Groq Vision sticker OCR on a physical device against Render `70df4d1` (user-reported 2026-12-14) | tested by the user; individual results not recorded |

- Older runs: `CONTEXT.md` §14.8 and §14.1. `sticker-engine.test.ts` and `sticker-scan.service.test.ts` (timeouts) fail intermittently in full parallel runs; they pass alone.
- No database tests ran against development. **No database test covers** session deletion, the `GET /diagnosis`
  `applianceId` filter or `sort=updated`, or `updatedAt` stamping on turn updates.
- **Not run:** any live Gemini or Groq call this session, iOS, TalkBack, QA testing of the preview APK.

## 6. Databases

| Database | Migrations (last recorded) | Notes |
| --- | --- | --- |
| `fixit-test` | 10 applied, 0 pending (2026-12-21) | isolated DB-test target (guard allowlist); no admin account |
| `fixit-development-preserved` | 10 applied, 0 pending (2026-12-21) | development; designated for **Render QA** and eventual production; holds the first admin |

- `ai_response_report` applied to both 2026-12-20 and `add_admin` on 2026-12-21 (CONTEXT.md §8); nothing is unapplied.
  `20261208070401_add_password_reset_code` was applied to both on 2026-12-08. The development apply was verified (new
  table; existing structure and row counts unchanged), but **no pre-migration Neon snapshot was taken**. No drift check/seed.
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
- Chat layout and voice dictation; empty state (needs an account with no saved appliances); Profile photo picker and
  account switching.

## 9. Open issues and decisions

- **AI response reports:** open decisions are whether a report keeps copies of the two messages when the user deletes
  the chat (they cascade today), recording who changed a status, and where the dashboard is hosted.
- **Add appliance:** with `+ Add` removed there is no clear way to add one from Saved Appliances. Decision needed.
- **Session deletion** (review: "Approved with concerns"): delete-versus-appliance-delete deadlock risk and related
  items, unfixed and unproven (`CONTEXT.md` §14.2). Do not fix without approval.
- **Safety gate** may be over-cautious (kettle cut-out, fridge frost escalated).
- **Auto-completion** wording limits, **parts search** limits and intermittent **Gemini 503s** (`CONTEXT.md` §14.3–14.5;
  bounded retry added 2026-12-18, effect unobserved live; a fallback model needs separate approval).
- **Chat:** no research citations or NEEDS_PART / TECHNICIAN_REQUIRED "complete" action; Back returns to the previous
  stack screen.
- **Appliances tab:** grid says "Fixed" where details says "Completed"; the list picture ignores the backend's
  `applianceKind`; the empty state keeps the old green style.
- **FormMessage contrast:** `error` text on `error-soft` is below AA outside the chat (which uses `ChatErrorNotice` with
  `error-strong`).
- **Branding (2026-12-21, committed, not device-tested):** app, adaptive, splash, favicon and iOS icons now come from
  the blue crossed-tools icon (`assets/brand/fixit-tools-icon-source.png`); splash `#0B5CF0`; no themed (monochrome)
  icon. The Saved Appliances empty state now shows it too (floating, no blink), so `AuthLogoAnimation` has no
  caller left. Still green / visor: `assets/brand/*.svg`, the `brand` tokens used by unredesigned screens, and
  `CLAUDE.md` §4. Needs a native rebuild.
- **Groq timeouts:** the SDK's abort is likely not recognised (inferred from source; research and parts affected,
  `CONTEXT.md` §13). Not changed. Also open: `providerFailedGeneration` is not filled from real errors.
- **OCR limitations** are accepted and listed in `CONTEXT.md` §7.2. iOS HEIC and long conversations are untested.
- **Design follow-ups:** Home Rev 3 boards show the old dock; no chat-avatar board; the mic listening pulse and the
  Forgot Password tile loops / caret blink are not listed among the approved loops in `CLAUDE.md` §4.
- **Tooling:** `npm install` reported 3 moderate advisories (not re-checked after the Expo upgrade); on the emulator use
  `adb reverse tcp:3000 tcp:3000` with `EXPO_PUBLIC_API_URL=http://127.0.0.1:3000`; run Vitest from `D:\` (a lower-case
  `d:\` path makes it fail to start).

## 10. Next action

1. **Gemini retry (pushed in `66c6805`):** check the Render deploy and watch real chats for 503 recovery.
2. **QA test on the preview APK** on QA's own phone against Render. Check that the APK was built with
   `EXPO_PUBLIC_API_URL` = the Render HTTPS URL; read the `[ocr-sticker:provider]` lines in the Render log. Render OCR
   baselines are in the vault, `OCR/Render Baselines/` (two `ocrtest` accounts there still need cleanup).
3. Still open from Render QA preparation (§3), each step with approval: read-only migration check of
   `fixit-development-preserved`, Neon snapshot before QA traffic, verify the proxy hop count.
4. Package ID decision (`com.anonymous.fixit`) before wider distribution of the APK.
5. Device-test the items in §8; add database tests for the gaps in §5 (running them needs approval).
6. Pending design: the add-appliance decision and Appliances list follow-ups.
7. AI response reports: backend + dashboard check passed (user-reported). If not yet done, (on request) deploy the
   dashboard with `VITE_API_BASE_URL` set and its origin in `CORS_ALLOWED_ORIGINS`.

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
