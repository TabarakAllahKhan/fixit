# Fix-It — Current Status

Snapshot of where the project is **now**. Read `CLAUDE.md` (rules), `PROJECT_PLAN.md` (product and phases) and this file
at the start of every session. Contracts, technical history and lessons are in `fixit-backend/CONTEXT.md` (history:
§14). Replace stale content rather than appending. Do not trust this file blindly: check `git status`.

**Last updated:** 2026-12-08.

## 1. Now

- **Forgot Password:** backend and app screens are **implemented and uncommitted** (backend phase 1 is committed). The
  user reports **all cases tested and working** on a physical device (2026-12-08, §3).
- Most recent features still need device testing (§7).

## 2. Git state

- Branch `feat/backend-setup` (upstream `origin/feat/backend-setup`, the only remote branch).
- HEAD `1a88c5a` (pushed 2026-12-08, user-reported).
- **Uncommitted** (stage explicit paths only; commit only when asked):
  - `fixit-backend/src/`: `validators/auth.validator.ts`, `services/passwordReset.service.ts`,
    `controllers/auth.controller.ts`, `routes/auth.routes.ts`, `docs/openapi.ts`
  - `fixit-backend/tests/`: `services/passwordReset.service.test.ts`, `http/password-reset.routes.test.ts`,
    `db/password-reset-concurrency.integration.test.ts` (**untracked**)
  - `src/` changed: `lib/auth-api.ts`, `app/(auth)/_layout.tsx`, `components/auth/AuthFormScreen.tsx`,
    `hooks/useLoginForm.ts`
  - `src/` **untracked**: `app/(auth)/forgot-password.tsx`, `components/auth/ForgotPasswordScreen.tsx`,
    `components/auth/ResetCodeInput.tsx`, `hooks/useForgotPasswordForm.ts` and `.test.ts`,
    `lib/password-reset.ts` and `.test.ts`
  - `fixit-backend/CONTEXT.md`, `PROJECT_PLAN.md`, `CURRENT_STATUS.md`
- `.claude/settings.json` has local changes that are deliberately not committed.
- `core.autocrlf=true` with no `.gitattributes`: see `CONTEXT.md` §14.6 before relying on a fresh checkout.
- `fixit-backend/flow-docs/` is local only (includes the three password reset flows, 2026-12-08; after backend changes
  run `node flow-docs/shared/build-source.cjs` from `fixit-backend/`). Obsidian vault `D:\fixit-vault` mirrors this file
  in `Project/`.

## 3. Forgot Password

**Backend:** phase 1 (`6bd199d`): `/auth/forgot-password`, `/auth/reset-password`, mail, migration. Phase 2
(uncommitted): `/auth/verify-reset-code`, reset/resend deadlock fix, concurrency tests.

**App (uncommitted):** Penpot `Auth` page, `Forgot — 01`–`05` (approved, §10). One route, `(auth)/forgot-password`:
email → code → new password → success → Login. Contract, rules and client behaviour: `CONTEXT.md` §5.1.

**Device check (user-reported 2026-12-08, physical device):** "all stuff is working, tested all cases", including code
delivery by console and by real email, after the resend fix below. Individual results were not listed. iOS was not
mentioned.

**Resend limit (2026-12-08):** 3 code requests per email per hour, kept by the user; a 429 on Resend is expected after
two resends. Fixed: a failed resend now keeps the typed code (Vitest 186/186, `tsc`, lint passed; covered by the user's device check). **Resend wording (user-approved 2026-12-08, implemented):** a 429 on Resend now reads "You've requested too many codes.
Use your last code or try again later." Vitest 186/186, `tsc`, lint passed; this message is not yet seen on a device.
Penpot updated the same day: new board `Forgot — 02k Resend limit`, and the `Forgot — 05` resend and error notes.

**Before production (not done; each needs approval):**
- **Change-password must invalidate unused password-reset codes.**
- Auth hardening: refresh/revocation and login/revocation races.
- **Render:** review env vars (production refuses to start without `PASSWORD_RESET_HMAC_SECRET`, `MAIL_PROVIDER=brevo`,
  the Brevo key and sender), configure `trust proxy`. Its database was not checked: leave the secret unset on a server
  whose database lacks the migration.
- Email deliverability: whether the received mail was in the inbox or spam, and a send to someone other than the
  developer, are not recorded.

## 4. Verification

| Check (latest run) | Result |
| --- | --- |
| Backend `npm test`, `typecheck`, `typecheck:test` (2026-12-08, with the verify endpoint and deadlock fix) | 2,288/2,288, passed |
| Backend `npm run test:db` (2026-12-08, **`fixit-test` only**) | 91/91 in 6 files, with the verify endpoint and deadlock fix |
| Frontend Vitest, `tsc --noEmit`, `npx expo lint`, Android export (2026-12-08, with Forgot Password) | 186/186, passed |

- No database tests were run against development.
- **No database test covers** session deletion, the `GET /diagnosis` `applianceId` filter or `sort=updated`, or
  `updatedAt` stamping on turn updates.
- No screen rendering tests; hook tests mock React; auth hooks have no unit tests.
- Real email delivery was checked by the user (§3); agents made no Brevo call.
- **Not run:** backend `build` on the Forgot Password work, live OCR, iOS, TalkBack.
## 5. Databases

| Database | Migrations | Notes |
| --- | --- | --- |
| `fixit-test` | 8 applied, 0 pending | isolated DB-test target (guard allowlist) |
| `fixit-development-preserved` | 8 applied, 0 pending | development; **production-bound** |

- `20261208070401_add_password_reset_code` was applied to both on 2026-12-08.
- The development apply was verified (new table; existing structure and row counts unchanged), but **no pre-migration
  Neon snapshot was taken**. No drift check or seed was run.
- Throwaway accounts in development: `ocrcheck_…` (2 test diagnoses), `p31v…` (empty).
- No migrations, seeds, `test:db` or destructive SQL on development without approval (explain, inspect, back up, ask).

## 6. What exists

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

- Optional Groq research and parts are off by default. The development `.env` uses `groq_browser` for parts
  (user-reported); production enablement is a later decision.
- Parts Phase D (a "Find parts" action) is not authorized.
- Password recovery: user-tested on a device (§3).
- Development build: `npx eas-cli@latest build --profile development --platform android`.

## 7. Device testing still needed

Restart the backend first. Only the parts search scenario and the intake keyboard fix have been confirmed on a physical
Android phone since the auth screens.

- Auto-completion: auto-confirm, card, Not yet, offline retry, expiry, reopen, Part needed, Technician required,
  Home / appliance / history labels.
- Session deletion: every `⋮` entry point, menu position (Android edge-to-edge, near the dock), cancel / Back, offline
  retry, chat delete (also while replying), toast.
- Chat layout and voice dictation; Home common issue grid.
- Profile: both sheets (3-button navigation, bottom padding fix), swipe to dismiss, photo picker, account switching,
  Home and chat avatars, Change password on a throwaway account.
- Appliance Details / History, Home Rev 3, dock, empty state (needs an account with no saved appliances).

## 8. Open issues and decisions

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
- **Tooling:** `npm install` reports 3 moderate advisories; `expo-doctor` not run; on the emulator use
  `adb reverse tcp:3000 tcp:3000` with `EXPO_PUBLIC_API_URL=http://127.0.0.1:3000`.

## 9. Next action

1. **Forgot Password (§3):** the user decides when to commit the uncommitted work (§2);
2. Change-password code invalidation, then the Render environment and proxy review, before any deployment.
3. Device-test the items in §7.
4. Add database tests for the gaps in §4 (running them needs approval).
5. Pending design: Diagnoses tab page, Appliances list follow-ups, the add-appliance decision.

## 10. Approval records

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
