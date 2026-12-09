# Fix-It — Current Status

Snapshot of where the project is **now**. Read `CLAUDE.md` (rules), `PROJECT_PLAN.md` (product and phases) and this file
at the start of every session. Contracts, technical history and lessons are in `fixit-backend/CONTEXT.md` (history:
§14). Replace stale content rather than appending. Do not trust this file blindly: check `git status`.

**Last updated:** 2026-12-09.

## 1. Now

- **Forgot Password** (`7654bc6`), **Expo SDK 58.1.2** (`2986a61`) and **auth concurrency hardening** (`21e38db`;
  `CONTEXT.md` §5.1) are committed **and pushed**: HEAD `c4c1bda` equals `origin/feat/backend-setup`.
- **`TRUST_PROXY_HOPS`** (2026-12-09): implemented, DB-free verified, **uncommitted** (§2). Render's real hop count is
  **unverified**; the default `0` trusts no proxy.
- Preparing the first **Render QA deployment** and a **standalone EAS QA APK** (Android). **Neither has been done.**
  Blockers and decisions: §3.
- Most recent features still need device testing (§7).

## 2. Git state

- Branch `feat/backend-setup` (upstream `origin/feat/backend-setup`, the only remote branch).
- HEAD `c4c1bda`, level with upstream (`git status -sb`, 2026-12-09). All backend commits needed for QA are pushed.
- Working tree (uncommitted, nothing staged): `.claude/settings.json` (never committed); the trusted-proxy change
  (`src/app.ts`, `src/config/env.schema.ts`, `.env.example`, `tests/config/env.test.ts`, `tests/http/app.test.ts`);
  doc edits (`CURRENT_STATUS.md`, `fixit-backend/CONTEXT.md`). Push only when the user asks.
- `core.autocrlf=true` with no `.gitattributes`: see `CONTEXT.md` §14.6 before relying on a fresh checkout.
- `fixit-backend/flow-docs/` is local only (includes the three password reset flows, 2026-12-08; after backend changes
  run `node flow-docs/shared/build-source.cjs` from `fixit-backend/`). Obsidian vault `D:\fixit-vault` mirrors this file
  in `Project/`.

## 3. Release readiness: Render QA and EAS QA APK

**Status: pending.** No Render service and no standalone EAS QA build exist yet. Each step below needs approval.

**Database (decided):** Render QA uses the existing Neon database `fixit-development-preserved`, which is also intended
for eventual production. Before deployment:
- Verify its migration status **read-only** (last recorded: 8 applied, 0 pending, §5; not re-checked).
- Take a **Neon snapshot before any QA traffic**.

**Backend / Render (not done):**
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

**App / EAS (not done):**
- The QA EAS environment must set `EXPO_PUBLIC_API_URL` to the Render **HTTPS** URL. EAS does not use the local
  gitignored `.env` (`CONTEXT.md` §10).
- The `preview` profile has no `android.buildType: "apk"`, so it would produce an AAB; only `development` builds an APK.
- Android package is still the placeholder `com.anonymous.fixit`: decide before distributing a QA build.

**Before production (not done; each needs approval):**
- Change-password code invalidation and the auth races are pushed (`21e38db`); they need the `PasswordResetCode`
  table, applied to both databases.
- Email deliverability follow-up: inbox versus spam placement and a send to a recipient other than the developer are
  not recorded (real Brevo delivery itself is verified, §4).

## 4. Forgot Password

**Backend:** phase 1 (`6bd199d`): `/auth/forgot-password`, `/auth/reset-password`, mail, migration. Phase 2
(`7654bc6`): `/auth/verify-reset-code`, reset/resend deadlock fix, concurrency tests.

**App (`7654bc6`):** Penpot `Auth` page, `Forgot — 01`–`05` (approved, §10). One route, `(auth)/forgot-password`:
email → code → new password → success → Login. Contract, rules and client behaviour: `CONTEXT.md` §5.1.

**Device check (console mode):** the reset flow with `MAIL_PROVIDER=console` was tested successfully on a physical
Android device (user-reported 2026-12-08). iOS was not tested.

**Brevo delivery: verified** (user-tested 2026-12-08): a real password-reset email was received through Brevo.
Automated tests mock the mailer and do not cover delivery.

**Resend limit:** 3 code requests per email per hour, kept by the user; a 429 on Resend is expected after two resends.
A failed resend keeps the typed code. A 429 on Resend reads "You've requested too many codes. Use your last code or try
again later." (user-approved wording; not yet seen on a device). Penpot board `Forgot — 02k Resend limit`.

## 5. Verification

| Check (latest run) | Result |
| --- | --- |
| Auth concurrency work (2026-12-09, user-reported): focused service tests, `npm test`, `typecheck`, `typecheck:test`, `build` | 16/16; 2,304/2,304; passed; passed; passed |
| `TRUST_PROXY_HOPS` (2026-12-09, DB-free, agent-run): `npm test`, `typecheck`, `typecheck:test`, `build` | 2,320/2,320 in 50 files; passed; passed; passed. The backend has no lint script. |
| Independent Opus review of the auth concurrency work (user-reported) | no critical or blocking issues |
| Backend `npm run test:db`, focused auth + password-reset concurrency files (2026-12-09, **`fixit-test` only**, run by the user) | 44/44 in 2 files, 287 s |
| Backend `npm run test:db`, **full suite** (2026-12-09, **`fixit-test` only**, run by an agent, one run) | **116/116 in 7 files**, 0 failed, no skips reported, 458.65 s (7 min 39 s) |
| Frontend after Expo SDK 58.1.2 (2026-12-09, user-reported): `expo-doctor`, `tsc --noEmit`, `npx expo lint`, Vitest, Android export | 20/20, passed, passed, 186/186, passed |
| Physical Android device after Expo SDK 58.1.2 (2026-12-09, user-reported) | app launched without errors; tested features worked |

- No database tests ran against development. The full run printed totals only (no per-file counts or cleanup detail).
- **No database test covers** session deletion, the `GET /diagnosis` `applianceId` filter or `sort=updated`, or
  `updatedAt` stamping on turn updates.
- No screen rendering tests; hook tests mock React; auth hooks have no unit tests.
- Real Brevo delivery was verified by the user on 2026-12-08 (§4); agents made no Brevo call.
- **Not run:** backend `build` on the Forgot Password work, live OCR, iOS, TalkBack, any Render or EAS QA build.

## 6. Databases

| Database | Migrations (last recorded) | Notes |
| --- | --- | --- |
| `fixit-test` | 8 applied, 0 pending | isolated DB-test target (guard allowlist) |
| `fixit-development-preserved` | 8 applied, 0 pending | development; designated for **Render QA** and eventual production |

- `20261208070401_add_password_reset_code` was applied to both on 2026-12-08.
- The development apply was verified (new table; existing structure and row counts unchanged), but **no pre-migration
  Neon snapshot was taken**. No drift check or seed was run.
- Throwaway accounts in development: `ocrcheck_…` (2 test diagnoses), `p31v…` (empty).
- No migrations, seeds, `test:db` or destructive SQL on development without approval (explain, inspect, back up, ask).

## 7. What exists

**App:** tabs Home, Appliances, Diagnoses, Profile behind the floating dock; scan, intake, chat, new appliance,
appliance Details / History and Change password in the parent stack. Signed-out users go to `/welcome`.

| Area | State | Commit |
| --- | --- | --- |
| General intake, sticker OCR, chat that starts with `/initial-reply` | pushed; Android emulator | `5a12e03` |
| Appliance delete with full history | pushed; `test:db`, emulator | `0f6d864` |
| Welcome, Login, Signup | pushed; phone-tested 2026-12-01 | `9f9a19e` |
| Logo V2 rev 5 "Visor Appliance" with eye blink (`AuthLogoAnimation`) | pushed | `58af8f7` |
| Appliance Details and History, Home Rev 3 | pushed | `9a6bda4` |
| Profile, Change password, device-only photo, dock refinements | pushed | `14c0153` |
| Diagnosis Chat redesign, voice dictation, intake keyboard fix, EAS | pushed | `22643eb` |
| Home common issue grid | pushed | `96c1cc9` |
| Diagnosis auto-completion, session deletion, parts search A–C | pushed | `0b9e9ad`, `281fa1c` |
| Password reset backend phase 1 | pushed | `6bd199d` |
| Forgot Password phase 2 (backend) and app screens | pushed; device-tested (console mode) | `7654bc6` |
| Expo SDK 58.1.0 → 58.1.2 | pushed; device-tested | `2986a61` |
| Auth concurrency hardening | pushed | `21e38db` |

- Optional Groq research and parts are off by default. The development `.env` uses `groq_browser` for parts
  (user-reported); production enablement is a later decision.
- Parts Phase D (a "Find parts" action) is not authorized.
- Development build: `npx eas-cli@latest build --profile development --platform android`.

## 8. Device testing still needed

Restart the backend first. The auth screens, the parts search scenario, the intake keyboard fix, Forgot Password
(console mode) and a general post-upgrade check have already been confirmed on a physical Android phone.

- Auto-completion: auto-confirm, card, Not yet, offline retry, expiry, reopen, Part needed, Technician required,
  Home / appliance / history labels.
- Session deletion: every `⋮` entry point, menu position (Android edge-to-edge, near the dock), cancel / Back, offline
  retry, chat delete (also while replying), toast.
- Chat layout and voice dictation; Home common issue grid.
- Profile: both sheets (3-button navigation, bottom padding fix), swipe to dismiss, photo picker, account switching,
  Home and chat avatars, Change password on a throwaway account.
- Appliance Details / History, Home Rev 3, dock, empty state (needs an account with no saved appliances).

## 9. Open issues and decisions

- **Add appliance:** with `+ Add` removed there is no clear way to add one from Saved Appliances. Decision needed.
- **Session deletion** (review: "Approved with concerns"): delete-versus-appliance-delete deadlock risk and related
  items, unfixed and unproven (`CONTEXT.md` §14.2). Do not fix without approval.
- **Safety gate** may be over-cautious (kettle cut-out, fridge frost escalated).
- **Auto-completion** wording limits (`CONTEXT.md` §14.3).
- **Parts search** limits and untested cases (`CONTEXT.md` §14.4).
- **Gemini 503s** seen intermittently on 2026-12-07 (`CONTEXT.md` §14.5).
- **Chat:** no research citations or NEEDS_PART / TECHNICIAN_REQUIRED "complete" action; Back returns to the previous
  stack screen.
- **FormMessage contrast:** `error` text on `error-soft` is below AA outside the chat (which uses `ChatErrorNotice` with
  `error-strong`).
- **iOS:** still uses the template `assets/expo.icon`.
- **OCR:** accuracy measured on one real photo; real camera sticker photos, iOS HEIC and long conversations untested.
- **Design follow-ups:** Home Rev 3 boards show the old dock; no chat-avatar board; `Profile — 03 … b` password hint
  differs from the app; the mic listening pulse is not listed among the approved loops in `CLAUDE.md` §4.
- **Tooling:** `expo-doctor` 20/20 (2026-12-09); `npm install` reported 3 moderate advisories (not re-checked after the
  upgrade); on the emulator use `adb reverse tcp:3000 tcp:3000` with `EXPO_PUBLIC_API_URL=http://127.0.0.1:3000`.

## 10. Next action

1. Commit the `TRUST_PROXY_HOPS` change and doc updates (explicit paths, with approval) and push, so Render deploys it.
2. Render QA preparation (§3), each step with approval: read-only migration check of `fixit-development-preserved`,
   Neon snapshot, env vars, service creation, then verify the proxy hop count.
3. EAS QA APK (§3): APK build type for the QA profile, `EXPO_PUBLIC_API_URL` = Render HTTPS URL, package ID decision.
4. Before production: verified Render `TRUST_PROXY_HOPS`, email deliverability (spam placement, another recipient).
5. Device-test the items in §8; add database tests for the gaps in §5 (running them needs approval).
6. Pending design: Diagnoses tab page, Appliances list follow-ups, the add-appliance decision.

## 11. Approval records

| Penpot page / boards | Approved |
| --- | --- |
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

Database test, commit and live provider approvals do not carry
over to a new session.
