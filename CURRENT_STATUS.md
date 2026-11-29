# Fix-It — Current Status

Concise operational handoff. Read `AGENTS.md` (rules), `PROJECT_PLAN.md`
(requirements and approved architecture) and this file at the start of every
session. Keep this file short: replace stale sections instead of appending
history. Detailed review history lives in Git and past conversations, not here.

**Last updated:** 2026-11-29
**Branch:** `feat/backend-setup`
**Last commit (HEAD):** `75ddcb3` — Phase 2C + 2D (verified 2026-11-29; not known to be pushed)

## 1. Where we are

| Item | State |
| --- | --- |
| Phase 2C + 2D (research, backend safety, outcome gate, evidence guards) | Committed in `75ddcb3`. |
| **Phase 2E** (remove appliance category, universal intake, manual intake screen) | **Implemented and DB-free verified. Not staged, not committed.** |
| Migration `20261129120000_remove_appliance_category` | Generated and reviewed; **applied to `fixit-test` and development** (2026-11-29). Not production. |
| Test DB (`fixit-test`) | **Migrated and verified (2026-11-29).** Read-only pre-flight first: 6 migrations, all tables empty, no duplicate keys or orphan sources. Then `migrate deploy` applied only this migration; `migrate status` shows 7 migrations, up to date. The drift check's only difference is the intentional non-Prisma `_fixit_test_sentinel` table. `npm run test:db`: **51/51 passed, 4 files**. |
| Development DB (`ep-winter-credit…`) | **Migrated and verified (2026-11-29)** after a user-taken Neon snapshot. The pre-flight found it 2 migrations behind (it was missing Phase 1's `20261127170000_general_appliance_diagnosis_input`); both were applied in order with approval. `migrate status`: 7 migrations, up to date. Drift: none. Row counts unchanged (6 users, 6 appliances, 15 sources, 77 error codes, 9 sessions, 39 messages). Lost as planned: 6 `Appliance.category` and 77 `ErrorCode.category` values. Not seeded. |
| Production | Untouched. |
| Next | Commit Phase 2E (approval) → **appliance sticker OCR** (§8). |
| Known targeted follow-up | Microwave context can expire in long sessions (§5). Not in Phase 2E scope. |

## 2. Project identity and stack

Fix-It is an AI-powered household appliance troubleshooting app for **any**
electrical household appliance.

| Layer | Technology |
| --- | --- |
| Mobile app | React Native 0.88, Expo SDK 58 (`expo ~58.1.0`), Expo Router, TypeScript (`src/app/`) |
| API | Express 5, TypeScript, Zod (`fixit-backend/`) |
| Database | PostgreSQL (Neon), Prisma 7 |
| Diagnosis reasoning | Gemini (bounded tool loop) |
| Research | Groq browser search — optional, one bounded call per turn, disabled by default |
| Knowledge base | PostgreSQL tables — reviewed error codes and approved repair sequences |

Layering: route → controller → service → Prisma. All AI output is advisory;
the backend validates it and decides what is persisted or shown. Backend
conventions: `fixit-backend/CONTEXT.md` (see its Phase 2C + 2D and Phase 2E
notes near the top; older sections describe earlier states).

## 3. Product requirements (summary; details in PROJECT_PLAN.md)

- **No appliance category anywhere** (DB, API, UI). No fixed appliance-type
  list and no mandatory free-text type. The AI infers the likely kind of
  appliance as an **unverified working assumption** and asks one question if
  unclear; it never uses that assumption to claim model-specific facts,
  error-code meanings, procedures, parts or compatibility.
- Intake: **brand required**, model number optional (encouraged), error code
  optional, **symptoms required**. `NEEDS_MODEL_NUMBER` is preserved.
- Manual entry and the future sticker scan converge on the **same**
  `POST /diagnosis` contract and diagnosis service. No OCR-specific endpoint.
- Safety is enforced in the backend; immediate hazards bypass research and
  Gemini. Never invent model-specific facts, codes, parts, prices or
  compatibility.
- Preserve KB data and functionality (tables, `searchErrorCodes`,
  `getApprovedRepairSequence`, KB tools, citations, `errorCodeId` linkage).

## 4. Diagnosis outcomes

| Outcome | Meaning |
| --- | --- |
| `NEEDS_CLARIFICATION` | More information needed; also the forced-tool fallback. |
| `NEEDS_MODEL_NUMBER` | A model-specific step (e.g. parts) needs a trusted model. |
| `READY_FOR_CONFIRMATION` | Meaningful safe troubleshooting; a single-use challenge lets the user confirm. |
| `FIXED` | **Only** after explicit user confirmation via `POST /diagnosis/:id/confirm`. |
| `NEEDS_PART` | Evidence-based replacement tied to a trusted model and a non-restricted component. |
| `TECHNICIAN_REQUIRED` | Professional work is required, or a hazard is active. |
| `UNRESOLVED` | No further progress is possible. |

## 5. Backend and frontend status

### Committed

| Commit | Work |
| --- | --- |
| `15ccfeb`–`be43d81` | Express backend, auth, sessions, appliance CRUD, Gemini diagnosis, KB |
| `9938805` | App shell and error-code display OCR (`POST /ocr/error-code`) |
| `9bb1e4a`, `85d4a45`, `88e347a`, `91879cd` | Appliance API and screens, username login, auth UI |
| `e0f54d7` | Phase 1: general appliance input (API stopped accepting/returning category) |
| `2852780` | Phase 2B: allowlisted Groq research service |
| `75ddcb3` | Phase 2C + 2D: research integration, backend safety, outcome gate, evidence guards |

### Phase 2E — implemented, DB-free verified, uncommitted

**Prisma / migration**
- Removed enum `ApplianceCategory`, `Appliance.category`, `ErrorCode.category`.
- `ErrorCode` unique key `(category, brand, code, modelScope)` →
  `(brand, code, modelScope, sourceId)`. `sourceId` is **non-nullable**, so
  PostgreSQL NULL-distinct semantics cannot let duplicates through.
- `prisma/migrations/20261129120000_remove_appliance_category/migration.sql`,
  generated DB-free with `prisma migrate diff --from-schema <HEAD schema>
  --to-schema prisma/schema.prisma --script` (CONTEXT.md precedent). It drops
  the old unique index, both `category` columns and the enum, then creates
  `ErrorCode_brand_code_modelScope_sourceId_key`. Existing migrations are
  unchanged.

**Backend**
- `appliance-identity.ts`: no category; one appliance-agnostic scope
  vocabulary (`TOP_LOAD`, `FRONT_LOAD`, `FRENCH_DOOR_BOTTOM_FREEZER`) from
  explicit USER statements; conflicting scopes stay a conflict with a null
  scope. The persisted identity shape never had a category, so pre-existing
  session context parses unchanged.
- `knowledge.service.ts`: no category early return. Lookup is
  `brand: { equals, mode: 'insensitive' }` + code. Trust is unchanged
  (APPROVED + exact model scope; `UNSPECIFIED` never authoritative).
  **Ambiguity:** when one brand + code has different meanings, every
  candidate is untrusted with a reason and a note. The only exception is an
  approved exact-scope match that leaves exactly one meaning. Source title
  and scope are preserved per candidate. `getApprovedRepairSequence`
  compares brands case-insensitively and keeps every approval and
  `USER_SAFE` gate. `resolveErrorCodeId` still requires a single
  unambiguous trusted match.
- `prompt.ts`: category removed from the trusted identity block; the system
  prompt asks the model to infer the appliance type as an unverified
  assumption; there is a new `User-entered intake (user-authored, unverified)`
  block with the persisted `errorCode` and `symptom`, threaded via
  `diagnosis.service.ts` → `OrchestratorInput.sessionSymptom`. Other prompt
  rules are unchanged.
- Also changed: the `search_error_codes` tool description (brand-scoped);
  the seed (category removed, upsert by `brand_code_modelScope_sourceId`, the
  different-meaning guard kept, an in-memory duplicate-key check on the new
  key); OpenAPI (orphan `ApplianceCategory` removed; `CreateDiagnosisRequest`
  documented as the single intake contract; unknown keys such as `category`
  are documented as **stripped**, which matches Zod's behaviour); comments.
- Untouched: safety classifier, outcome gate, research, parts, microwave
  restrictions, confirm/complete, ownership/replay, upload middleware,
  `POST /ocr/error-code`. `SafetyCategory` is unrelated and unchanged.

**Frontend**
- Category removed from types, validation, `CreateApplianceForm` (picker
  gone; model hint "Optional, but helps find model-specific guidance"),
  `ApplianceRow` / `ApplianceSection` (neutral `power-plug-outline` icon,
  "Model not added" fallback). `getCategoryLabel` was deleted.
- `DiagnosisSession.errorCode` added; Home now reads `session.errorCode`
  (fragile first-message parsing and per-session message fetches removed).
- New `src/types/diagnosis.ts` (`CreateDiagnosisInput`, applianceId variant
  typed but unused), `src/lib/diagnosis-validation.ts` (mirrors backend
  limits), `src/lib/diagnosis-api.ts` (`createDiagnosisSession`,
  `POST /diagnosis` via `authenticatedRequest`).
- New `DiagnosisIntakeForm` (brand, model number, error code, multiline
  problem description; `initialValues` for future OCR prefill; ref-based
  double-submit guard; loading button; inline and API errors) and route
  `src/app/(app)/diagnose/new.tsx` (optional `brand` / `modelNumber` params),
  registered in `(app)/_layout.tsx`. Success → `router.replace('/diagnose/<id>')`.
  The static `new` route sorts before `[id]` (verified in the installed
  `expo-router/build/sortRoutes.js`).
- Entry points: ScanHero → "Scan model sticker" (`/scan`) and "Enter
  details" (`/diagnose/new`). `scan.tsx` has manual-entry buttons; no upload
  or OCR yet. Add appliance stays reachable from the Appliances screen and
  the Home empty state. `diagnose/[id]` is still a placeholder.

### Verification (2026-11-29, DB-free)

- `npm test`: **1,902 passed, 38 files**.
- `npm run typecheck`, `npm run typecheck:test`, `npm run build`: pass.
- `npx prisma validate`, `npx prisma generate`: pass.
- Frontend: `npx tsc --noEmit` and `npx expo lint`: pass (no output).
- `git diff --check`: clean.
- Repo-wide search for `ApplianceCategory|WASHING_MACHINE|REFRIGERATOR|category`:
  only `SafetyCategory` / safety `categories`, appliance prose ("Samsung
  refrigerators"), historical migrations, the new migration, tests that send
  a forged `category` to prove it is stripped, and explanatory comments
  remain.
- `fixit-test` after the approved migration: `npm run test:db` **51/51
  passed** (after fixing a smoke-test `LIKE` pattern that also matched
  `ErrorCode_pkey`).
- Development DB after the approved migrations: status up to date, no
  drift, row counts unchanged.
- Not run: seed, live Gemini/Groq call, device/emulator run.

### Known limitations (non-blocking)

- **Migration data loss (irreversible):** legacy `Appliance.category` values
  and `ErrorCode.category` values are dropped. Nothing reads them any more,
  and the appliance kind is still evident from each KB row's source title and
  meaning. Rollback means restoring a backup.
- Inline intake creates a new appliance per session. `POST /diagnosis` has no
  idempotency key, so a network retry can duplicate a session.
- The diagnosis chat screen is still a placeholder.
- **Microwave context can expire** in long sessions (`isMicrowaveContext`
  reads only the current turn and bounded histories). The persisted symptom
  now reaches the *prompt*, but this safety check does not read it yet.
  This is a targeted follow-up; do not expand it into an audit.
- The seed host allowlist (`APPROVED_SEED_HOSTS` in `src/scripts/seed.ts`)
  names the old `ep-shy-glade-a1uvm947` project, while CONTEXT.md says
  the current dev project is `ep-winter-credit-ao2gv7ym`. The seed will
  refuse the current dev DB until the allowlist is updated (separate approval).
- The frontend appliance form still sends `nickname`, which the backend strips
  (pre-existing; unrelated to this phase).
- Live behaviour unverified (no live Gemini/Groq or end-to-end run).
  Manufacturer domain mapping still needs human review. Safety detection is
  pattern-based (known false positives and negatives in Git history).

## 6. API surface (current)

| Endpoint | Purpose |
| --- | --- |
| `POST /auth/...` | Auth (email/username login, signup, tokens) |
| `GET/POST/PATCH/DELETE /appliances[/:id]` | Owned appliances (`brand`, optional `modelNumber`; no category) |
| `POST /diagnosis` | **Single intake contract:** exactly one of `applianceId` or `brand` (+ optional `modelNumber`), optional `errorCode`, required `symptom`; unknown keys stripped |
| `GET /diagnosis`, `GET /diagnosis/:id`, `GET /diagnosis/:id/messages` | Read sessions (incl. `errorCode`) / messages |
| `POST /diagnosis/:id/messages` | Diagnosis turn |
| `POST /diagnosis/:id/confirm` / `complete` | Confirm fix challenge → `FIXED` / complete session |
| `POST /ocr/error-code` | Error-code display OCR (unchanged; no frontend caller) |
| `/docs` | OpenAPI / Swagger, only when `ENABLE_API_DOCS=true` |

## 7. Database synchronisation (approval-gated)

Each step needs separate explicit approval. Never `db push`, reset or edit
migration history. Never print secrets or read real `.env` files.

1. **Test DB (`fixit-test`): DONE 2026-11-29** (see §1). Procedure used: a
   guarded helper that loads only `.env.test` and accepts only the
   `fixit-test` hosts, then read-only pre-flight → `migrate deploy` →
   `migrate status` → drift → `npm run test:db`.
2. **Development DB: DONE 2026-11-29** (see §1). Procedure used: a guarded
   helper that loads only `.env` and accepts only the dev direct host, then
   read-only pre-flight → `migrate deploy` → status → drift → read-only
   post-check. Seeding was not run; it is blocked by the allowlist issue in §5.
3. Optional end-to-end manual check: Home → Enter details → session → `diagnose/<id>`.

## 8. NEXT PHASE — Appliance sticker OCR

**Goal:** capture or pick a model-sticker photo; the backend extracts brand and
model (and other identifiers when legible) without inventing values; the user
reviews and corrects them in **`DiagnosisIntakeForm` via `initialValues`**
(or `/diagnose/new?brand=…&modelNumber=…`), adds an optional error code and
symptoms, and submits through `createDiagnosisSession` / `POST /diagnosis`.

Already in place: the upload middleware (`middleware/upload.ts`: JPEG/PNG/WebP,
5 MB, magic-byte check, temp file deleted), the Tesseract pipeline behind
`POST /ocr/error-code`, `scan.tsx` capture/pick/preview, and the shared intake
form and API client. Not decided: provider/approach (reuse local Tesseract vs.
a vision model already in the stack) and whether to keep or deprecate
`POST /ocr/error-code`. Propose a short plan and get approval before
implementing. Requirements: per-field status/candidates, never invent values,
handle invalid, oversized, corrupt or unreadable images with clear errors, and
do not persist images unless decided.

## 9. Backend completion sequence (after OCR)

1. Finish, test and integrate OCR with diagnosis.
2. Verify manual and sticker flows end to end.
3. Freeze and document API contracts; verify OpenAPI matches the routes.
4. Run the backend locally against a test environment; real HTTP tests
   (validation, errors, safety, outcomes, confirmation).
5. Fix the microwave-context follow-up before the final checkpoint.
6. User approval for the final backend checkpoint.

## 10. Git state

- Branch `feat/backend-setup`, HEAD `75ddcb3`. Phase 2E is entirely in the
  working tree.
- **Phase 2E files** (proposed checkpoint; stage explicit paths only):
  - Backend: `prisma/schema.prisma`, new `prisma/migrations/20261129120000_remove_appliance_category/`,
    `src/docs/openapi.ts`, `src/scripts/seed.ts`,
    `src/services/{knowledge.service,diagnosis.service}.ts`,
    `src/services/ai/{appliance-identity,orchestrator,prompt,tool-definitions}.ts`,
    `src/types/appliance.dto.ts`, `src/validators/appliance.validator.ts`,
    and 19 test files under `tests/` (incl. 4 DB-suite files).
  - Frontend: `src/app/(app)/{_layout,index,scan}.tsx`, new
    `src/app/(app)/diagnose/new.tsx`, new `src/components/diagnosis/`,
    `src/components/appliances/{ApplianceRow,CreateApplianceForm}.tsx`,
    `src/components/home/{ApplianceSection,ScanHero}.tsx`,
    `src/hooks/useHomeData.ts`,
    `src/lib/{appliance-validation,home-api,home-presentation}.ts`, new
    `src/lib/{diagnosis-api,diagnosis-validation}.ts`,
    `src/types/{appliance,home}.ts`, new `src/types/diagnosis.ts`.
  - Docs: `CURRENT_STATUS.md`, `PROJECT_PLAN.md`, `fixit-backend/CONTEXT.md`,
    `fixit-backend/database_design/DATABASE_DESIGN.md`,
    `fixit-backend/fixit-knowledge-base-starter-dataset.md`.
- **Unrelated working-tree changes — preserve, do not include:**
  `.claude/settings.json`, `AGENTS.md`, `app.json`,
  `assets/images/fixit-auth-mark.png`, `assets/images/fixit-auth-wordmark.png`.

## 11. Workflow rules for every session

- Read `AGENTS.md`, `PROJECT_PLAN.md`, `CURRENT_STATUS.md` first.
- Small, controlled phases; Sonnet implements, Opus reviews important work.
- **Never stage or commit without explicit user approval.** Never use
  `git add .` / `git add -A`; never push, reset, amend or discard without approval.
- Never read real `.env` files or expose secrets.
- Never run migrations, seeds, `npm run test:db` or live provider calls without
  separate explicit authorisation.
- Preserve unrelated working-tree changes. Report actual results only.
- Backend checks (from `fixit-backend/`): `npm test`, `npm run typecheck`,
  `npm run typecheck:test`, `npm run build`, `npx prisma validate`.
  Frontend: `npx expo lint`, `npx tsc --noEmit`. Use `npx expo install` for
  Expo packages and read the SDK 58 versioned docs first.
- Update this file at each milestone by **replacing** stale content; keep it
  under 300 lines.
