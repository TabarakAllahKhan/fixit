# Fix-It — Current Status

Concise handoff. Read `AGENTS.md`, `PROJECT_PLAN.md` and this file at the start
of every session; backend contracts are in `fixit-backend/CONTEXT.md`. Replace
stale sections; history lives in Git.

**Last updated:** 2026-11-29 (sticker OCR integration + diagnosis starts as a chat)
**Branch:** `feat/backend-setup` · `3b99c41` (Phase 2E) **pushed** to
`origin/feat/backend-setup` on 2026-11-29. The Phase 3 milestone below is the
local commit directly after it (**not pushed** until the user approves).

## 1. Where we are

| Item | State |
| --- | --- |
| Phases 1, 2B, 2C + 2D | Committed and pushed (`e0f54d7`, `2852780`, `75ddcb3`). Do not reopen. |
| Phase 2E (no appliance category, universal manual intake) | Committed and pushed (`3b99c41`). |
| Phase 3: sticker OCR backend (`POST /ocr/sticker`, local Tesseract + `sharp`) | Done; in the milestone commit after `3b99c41`. |
| Phase 3: frontend sticker OCR (upload, review, suggestions) | Done; verified in the real app (Android emulator). |
| Phase 3: diagnosis starts as a chat (`POST /diagnosis/:id/initial-reply` + chat screen) | Done; verified in the real app (Android emulator). |

## 2. Project identity and stack

Fix-It: AI troubleshooting for **any** electrical household appliance.
Expo SDK 58 (`expo ~58.1.0`), React Native 0.88, Expo Router (`src/app/`),
TypeScript, NativeWind 4 · Express 5 + Zod + Prisma 7 / PostgreSQL (Neon) in
`fixit-backend/` · Gemini diagnosis (bounded tool loop) · optional Groq
research/parts (off by default) · local Tesseract OCR. AI and OCR are advisory.

## 3. Databases and the team-lead instruction

- `fixit-test`: 7 migrations; isolated DB-test target. Development Neon
  (`ep-winter-credit…`): 7 migrations, no drift; no seed run.
- **No database operation of any kind ran in this session** (no migration,
  seed, `test:db` or live DB access).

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
| Frontend `npm test` | **38 passed (4 files)** (incl. network vs request-not-sent vs backend error mapping) | Pure logic, fetch mocked |
| Frontend `npx tsc --noEmit`, `npx expo lint` | Pass | Static |
| curl vs running dev backend (disposable mock account via real register/login) | Samsung → 200 brand DETECTED / model UNCERTAIN; blur → 200 NOT_FOUND; no token 401; wrong field 400 | **Real HTTP + OCR** |
| Expo's own `convertFormDataAsync` → dev backend | fixed `bytes()` part → 200 with correct readings; old `{ uri }` part throws before sending | Real native encoder |
| **Android emulator, Expo Go, real app** (mock account) | gallery → Use this photo → form (Samsung prefilled, 3 suggestions, selectable, editable) → submit → chat + first AI reply; blur → NOT_FOUND + retake/manual; airplane mode → network error → reconnect → Try again works; camera capture uploads (black emulator frame → NOT_FOUND); manual intake → chat + AI reply | **Real native app** |

**Not run:** `test:db` (initial-reply DB tests written, not executed); iOS;
a physical phone (real camera photo of a sticker, HEIC gallery photos);
`expo-doctor`.

## 7. Git state

- The Phase 3 milestone (56 files: sticker OCR backend + frontend, mobile
  upload fix, initial AI reply, chat screen and send button, tests, docs) is
  one local commit after `3b99c41`; its file list is in Git. Push only with
  explicit approval. Never `git add .` / `-A`; stage explicit paths only.
- New dependencies in it: backend `sharp ^0.35.6`; frontend `vitest`,
  `expo-crypto ~58.0.9`, `expo-file-system ~58.0.15` (Expo modules already
  bundled with Expo Go).
- **Unrelated local changes — preserve, never commit with project work:**
  `.claude/settings.json`, `AGENTS.md`, `app.json`,
  `assets/images/fixit-auth-mark.png`, `assets/images/fixit-auth-wordmark.png`.
- **OCR fixture images** in `fixit-backend/tests/ocr-real/fixtures/` are
  git-ignored — never commit without approval.

## 8. Remaining work and known limitations

- **Physical phone (not done; Android emulator done):** real sticker photo
  from the camera, HEIC gallery photo on iOS, iOS keyboard offset
  (safe-area top + 44), long conversations.
- Web build fails before OCR: `lottie-react-native` web needs the missing
  `@lottiefiles/dotlottie-react` (pre-existing; web is not a target yet).
- Profile "Sign out" label is nearly invisible (light text on light
  background) — pre-existing UI bug.
- A disposable mock account (`ocrcheck_…`) with two test diagnoses exists in
  the development DB from the 2026-11-29 OCR debugging session.
- **DB tests (need approval):** `npm run test:db` with the initial-reply DB
  tests. (Live Gemini intake → chat → follow-up already ran in the emulator.)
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

Physical-phone test of both paths with the backend on the LAN → (with
approval) push the Phase 3 commit → `npm run test:db` on `fixit-test` →
review the safety-gate over-escalation noted in §8.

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
