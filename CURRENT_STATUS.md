# Fix-It — Current Status

Concise handoff. Read `AGENTS.md`, `PROJECT_PLAN.md` and this file at the start
of every session; backend contracts are in `fixit-backend/CONTEXT.md`. Replace
stale sections; history lives in Git.

**Last updated:** 2026-11-30 (Phase 3.1 verified and approved: PASS WITH WARNINGS)
**Branch:** `feat/backend-setup` · local = `origin` at `ba589e9`. `5a12e03`
(Phase 3) and `ba589e9` (Claude Code workflow) were **pushed** 2026-11-30.
Phase 3.1 is **uncommitted**; its checkpoint commit awaits user approval (§7).

## 1. Where we are

| Item | State |
| --- | --- |
| Phases 1, 2B, 2C + 2D | Committed and pushed (`e0f54d7`, `2852780`, `75ddcb3`). Do not reopen. |
| Phase 2E (no appliance category, universal manual intake) | Committed and pushed (`3b99c41`). |
| Phase 3: sticker OCR backend (`POST /ocr/sticker`, local Tesseract + `sharp`) | Done; in the milestone commit after `3b99c41`. |
| Phase 3: frontend sticker OCR (upload, review, suggestions) | Done; verified in the real app (Android emulator). |
| Phase 3: diagnosis starts as a chat (`POST /diagnosis/:id/initial-reply` + chat screen) | Done; verified in the real app (Android emulator). |
| Phase 3.1: Home grids + delete appliance (with its history) from Home | Verified 2026-11-30 (unit, DB, API, Android emulator); **approved, PASS WITH WARNINGS** (§8). Uncommitted. |

**Phase 3.1 summary.** Saved appliances (max 4) and recent diagnoses render in
a two-column grid (`HomeGrid`; one column below 320 dp width; odd last card
keeps column width). Each appliance card has a trash button → native confirm
("Delete <brand (model)>?" / permanent-deletion warning / Cancel · Delete
appliance) → `DELETE /appliances/:id`. **User decision 2026-11-30: deleting an
appliance permanently deletes all its diagnosis sessions and their messages.**
Backend `deleteAppliance` runs one interactive transaction: owner-scoped
`SELECT … FOR UPDATE` on the appliance (missing/foreign → 404, nothing
deleted; the lock blocks a concurrent session insert from being orphaned) →
`message.deleteMany` → `diagnosisSession.deleteMany` → `appliance.delete`; any
error rolls everything back. `Message` is the only model referencing a
session; `ErrorCode`/knowledge rows are shared reference data and untouched.
No schema/migration change (the FK is still `SET NULL`, now only relevant to
direct SQL). Response unchanged (`{ message: 'Appliance deleted' }`); OpenAPI
text updated. Note: every brand-path intake creates its own appliance, so an
appliance usually owns exactly one diagnosis. Home removes the card and that
appliance's diagnoses immediately on success; spinner + disabled card while
deleting; duplicate taps ignored; failure keeps everything and offers "Try
again" (no re-confirm); a 404 is treated as already deleted. Diagnosis cards
show the symptom summary (fallback: error code), status pill, date and
error code · appliance · verdict; tapping still opens `/diagnose/<id>`.

## 2. Project identity and stack

Fix-It: AI troubleshooting for **any** electrical household appliance.
Expo SDK 58 (`expo ~58.1.0`), React Native 0.88, Expo Router (`src/app/`),
TypeScript, NativeWind 4 · Express 5 + Zod + Prisma 7 / PostgreSQL (Neon) in
`fixit-backend/` · Gemini diagnosis (bounded tool loop) · optional Groq
research/parts (off by default) · local Tesseract OCR. AI and OCR are advisory.

## 3. Databases and the team-lead instruction

- `fixit-test`: 7 migrations; isolated DB-test target. Development Neon
  (`ep-winter-credit…`): 7 migrations, no drift; no seed run.
- 2026-11-30: `test:db` ran on `fixit-test` only (approved; guard allowlists
  `ep-withered-mode…`). Development DB touched only via the API with throwaway
  `p31v…` accounts (own records). No migration, seed or direct SQL.

> **Team-lead instruction:** the development Neon database will become
> production and is **persistent and production-bound — never disposable.**
> Never reset it, change its schema, run destructive SQL, reseed it or apply
> migrations without: (1) explaining the operation, (2) read-only inspection,
> (3) a backup/Neon snapshot when relevant, (4) explicit user approval.

## 4. Product requirements (summary; details in PROJECT_PLAN.md)

- No appliance category anywhere. Intake: **brand required**, model optional,
  error code optional, **symptoms required**.
- Manual entry and sticker scan share `DiagnosisIntakeForm` →
  `createDiagnosisSession()` → `POST /diagnosis`.
- OCR never invents or silently corrects: DETECTED is prefilled (editable),
  UNCERTAIN only as tappable suggestions, NOT_FOUND blank.
- **One submission → chat opens → intake is the first USER message → first AI
  reply generated automatically → normal chat.** No intermediate screen or
  extra button; first message and first reply each persisted exactly once.

## 5. Completed user journey (implemented; see §6 for what is verified)

1. **Manual:** Home → `/diagnose/new` → brand, optional model / error code,
   symptoms → "Start diagnosis" → `router.replace('/diagnose/<id>')`.
2. **Sticker:** `/scan` → camera or gallery → preview → **"Use this photo"** →
   photo re-encoded to JPEG (`expo-image-manipulator`, ≤2400 px) → multipart
   `POST /ocr/sticker` with the JPEG as an `expo-file-system` `File` part
   (**SDK 58's global `fetch` is `expo/fetch`, which rejects React Native
   `{ uri, name, type }` parts before sending** — that was the "can't reach
   Fix-It" bug, fixed 2026-11-29) → `/diagnose/new` with validated params (DETECTED values,
   UNCERTAIN suggestions, scan note) → review/edit → same submit. An empty scan
   stays on the preview with retake guidance; network/429/503 errors offer
   "Try again"; manual entry is always available.
3. **Chat (`/diagnose/[id]`):** loads session + persisted messages; when only
   the initial USER message exists it calls `POST /diagnosis/:id/initial-reply`
   ("Fix-It is looking into your problem…", inline error + "Try again"); the
   composer stays locked until the first reply exists; follow-ups are sent
   with the round teal send (paper-plane) button — dimmed when empty, spinner
   while sending, retry icon after a failure — via `/messages` with an
   `expo-crypto` UUID reused on retry. (NativeWind note: Pressable base styles
   must use `className`; a `style` callback only carries the pressed state —
   the button was invisible before this was fixed.) Assistant messages
   show the stage, troubleshooting steps and a safety flag; closed sessions show
   a closed note. Reopening an answered chat never requests another reply.

Backend mechanism (details `fixit-backend/CONTEXT.md` §6): the initial message
now reads `Brand, model X` / `Error code: Y` / symptoms (absent lines omitted).
The first reply is keyed by the initial message id on the existing unique
index — exactly one persisted; repeats return it; AI failure persists nothing;
refused once normal turns exist. Cross-process concurrent requests may both
call Gemini but only one reply persists (accepted trade-off). `/messages`
behaviour is unchanged (shared turn core refactored, covered by tests).

## 6. Verification (this session, actual results)

| Check | Result | Kind |
| --- | --- | --- |
| Backend `npm test` | **1,978 passed (44 files)**; new: 17 initial-reply service tests, 4 route tests, session message-format tests | Mocked Prisma/AI |
| Backend `typecheck`, `typecheck:test`, `build`, `git diff --check` | Pass | Static |
| Backend `npm run test:ocr-real` | 3/3 | **Real Tesseract** on fixtures |
| Real HTTP multipart round trip (scratch script, in-process app on a port, real JWT, no DB) | 401 without token; Samsung PNG and JPEG → brand DETECTED `Samsung`, model UNCERTAIN `RT21M6215SG/AA` first; blur → NOT_FOUND + retake message | **Real OCR over HTTP** |
| Same real responses through frontend parse → route params → form values | DETECTED prefilled, 3 suggestions, empty scan stays on photo | Real data, frontend logic |
| Frontend `npm test` | **61 passed (6 files)** (Phase 3.1 added 23: delete API call, confirm/cancel/retry flow, duplicate guard, failure keeps appliance, removal of the appliance's diagnoses only, grid rows, diagnosis card text) | Pure logic, fetch mocked |
| Backend `npm test` (Phase 3.1) | **1,980 passed (44 files)**; delete tests rewritten: lock → messages → sessions → appliance order, owner/appliance scoping, foreign/missing → 404 with no deletes, mid-transaction failure propagates | Mocked Prisma |
| Backend `typecheck`, `typecheck:test`, `build` (Phase 3.1) | Pass | Static |
| Backend `npm run test:db` on `fixit-test` (2026-11-30, approved) | **59/59 pass (4 files)** incl. appliance delete (full history deletion, others untouched, foreign 404, real-transaction rollback) and the initial-reply DB tests. 3 stale `diagnosis.integration.test.ts` assertions were updated to the Phase 3 initial-message format (`TestBrand\nError code: FE\nNot draining`) | Real DB (`fixit-test` only) |
| Frontend `npx tsc --noEmit`, `npx expo lint` | Pass | Static |
| curl vs running dev backend (disposable mock account via real register/login) | Samsung → 200 brand DETECTED / model UNCERTAIN; blur → 200 NOT_FOUND; no token 401; wrong field 400 | **Real HTTP + OCR** |
| Expo's own `convertFormDataAsync` → dev backend | fixed `bytes()` part → 200 with correct readings; old `{ uri }` part throws before sending | Real native encoder |
| **Android emulator, Expo Go, real app** (mock account) | gallery → Use this photo → form (Samsung prefilled, 3 suggestions, selectable, editable) → submit → chat + first AI reply; blur → NOT_FOUND + retake/manual; airplane mode → network error → reconnect → Try again works; camera capture uploads (black emulator frame → NOT_FOUND); manual intake → chat + AI reply | **Real native app** |

| Phase 3.1 re-run (2026-11-30) | Backend 1,980/1,980 + typechecks + build; `test:db` 59/59; frontend 61/61, `tsc`, lint | Same as above |
| Phase 3.1 API vs dev backend (throwaway accounts, no AI) | Delete with 0 / 1 / 3 sessions → 200, then sessions and messages 404; repeat or unknown id → 404; foreign → 404, owner data intact; no token 401; bad id 400; unrelated appliance + history intact | **Real HTTP + dev DB** |
| **Phase 3.1 Android emulator** (Pixel_9_Pro, Expo Go, throwaway account) | 2-column grids, odd card keeps width; diagnosis card → correct chat; Cancel keeps all; backend cut → "Couldn't delete appliance" + Try again → appliance and its 2 diagnoses (one with an AI reply) removed; deleting state (dimmed + spinner); cold restart: nothing returns; last delete → all empty states; load-error states | **Real native app** |

**Not run:** first-load skeleton (too fast); duplicate-tap guard in the UI
(unit-tested); appliance-card tap; iOS; physical phone; `expo-doctor`.

## 7. Git state

- Pushed 2026-11-30: `5a12e03` (Phase 3 milestone, 56 files) and `ba589e9`
  (`chore`: `CLAUDE.md`, `AGENTS.md` UI/UX section, `penpot-uiux-design`
  skill, `skills-lock.json`, `.gitignore`). Push only with explicit approval.
  Never `git add .` / `-A`; stage explicit paths only.
- **Unrelated local changes — preserve, never commit with project work:**
  `.claude/settings.json` (local only; denies Claude `git add/commit/push`),
  `app.json` (placeholder Android `package` + web `bundler`).
- **Logo (2026-12-01):** approved V2 rev 4.1 (Penpot "Brand Assets"). Files:
  `assets/brand/fixit-app-icon.svg`, `fixit-mark.svg`, `fixit-mark-on-dark.svg`,
  `fixit-micro-mark.svg` (≤ 32px). Old lockup SVGs and the unused
  `fixit-auth-mark.png` / `fixit-auth-wordmark.png` were removed on request.
  `AuthLogoAnimation` renders V2 (micro-mark at ≤ 32dp).
- **OCR fixture images** in `fixit-backend/tests/ocr-real/fixtures/` are
  git-ignored — never commit without approval.

## 8. Remaining work and known limitations

- **Physical phone (not done; Android emulator done):** real sticker photo
  from the camera, HEIC gallery photo on iOS, iOS keyboard offset
  (safe-area top + 44), long conversations.
- Profile "Sign out" label is nearly invisible (light text on light
  background) — pre-existing UI bug.
- Throwaway accounts in the development DB: `ocrcheck_…` (2 test diagnoses)
  and `p31v…` (empty).
- Home shows the 5 newest diagnoses; after a delete it shrinks until refocus.
- Phase 3.1 warnings: appliance card opens the list (no detail screen);
  large gap between pill and title on diagnosis cards (redesign); a Metro
  started with a stale API URL can't reach the backend (emulator fix:
  `adb reverse tcp:3000 tcp:3000` + `EXPO_PUBLIC_API_URL=http://127.0.0.1:3000`).
- The backend safety gate answered two ordinary emulator test messages
  (kettle cut-out; fridge frost) with the generic technician escalation —
  possibly over-cautious; not investigated.
- Chat does not yet show parts, research sources, citations or the
  confirm/complete actions (backend supports them).
- Back from the chat returns to the previous stack screen (scan preview on the
  sticker path) rather than home.
- OCR accuracy measured on one real photo; brand only from the reviewed list;
  per-process OCR concurrency cap and rate limits; Tesseract data downloaded
  from jsDelivr on first use; `sharp` not run on Linux.
- Microwave safety context reads only recent turns; seed host allowlist names
  an old Neon project; appliance form sends ignored `nickname`.
- `npm install` reports 3 moderate advisories (not investigated).

## 9. Next recommended task

Phase 3.1 checkpoint commit (with approval) → main UI/UX redesign, Penpot
first per `CLAUDE.md` (no visual code before `approved`). Later: physical-phone
test with the backend on the LAN; review the safety-gate over-escalation (§8).

## 10. Workflow rules for every session

- Keep phases small; stop for user review after each phase.
- **Never stage, commit, push, amend, reset, revert or discard without explicit
  approval**; stage explicit paths only; preserve unrelated changes (§7).
- Never read real `.env` files (`.env.example` is fine).
- Never run migrations, seeds, `npm run test:db`, destructive SQL or live
  provider calls without separate explicit approval.
- Report actual verification results only; say what was not run.
- Checks — backend (`fixit-backend/`): `npm test`, `typecheck`,
  `typecheck:test`, `build` (optional `test:ocr-real`); frontend:
  `npx expo lint`, `npx tsc --noEmit`, `npm test`. In PowerShell quote the
  separator: `npx expo install <pkg> '--' --save-dev`.
- Update this file by **replacing** stale content; keep it under 200 lines.
