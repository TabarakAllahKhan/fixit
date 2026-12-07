# fixit-backend — Project Context

Backend architecture and integration contracts. Operational state (branch, uncommitted work,
latest verification, next task) lives in the root `CURRENT_STATUS.md`; approved product
behaviour lives in `PROJECT_PLAN.md`. Per-phase implementation diaries were removed on
2026-11-29; they remain in Git history (this file before that date).

**Last consolidated:** 2026-11-29 (diagnosis-starts-as-a-chat + sticker OCR integration).
**Audited against source:** 2026-12-01 (routes, 7 migrations, 9 models matched). Later changes
are described in the sections below and in `CURRENT_STATUS.md`. Frontend consumers: `src/lib/` (auth: register/login/refresh/logout/me/change-password;
diagnosis; appliances incl. delete; `/ocr/sticker`).

## 1. What this is

HTTP API for the Fix-It mobile app (Expo app at the repo root, API in `fixit-backend/`).
Fix-It diagnoses **any electrical household appliance**; there is no appliance category
anywhere (no enum, column, API field or prompt input). The user identifies the appliance
(brand required, model optional — typed, or read from the model sticker by OCR), describes the
problem, and lands directly in an AI troubleshooting chat. A conversation can end in
`FIXED`, `NEEDS_PART`, `TECHNICIAN_REQUIRED` or `UNRESOLVED`.

All AI and OCR output is advisory. Backend code alone controls verdicts, repair steps,
citations, parts compatibility, confirmation challenges, persistence and completion.

## 2. Stack

| Concern | Choice |
| --- | --- |
| Runtime / language | Node.js ESM (`"type": "module"`), TypeScript 7 strict, nodenext |
| Server | Express 5 |
| Database | PostgreSQL (Neon) via Prisma 7.10.1 + `@prisma/adapter-pg` (keep `prisma`, `@prisma/client`, adapter in lockstep; Prisma 8 renames `@default(uuid(7))`) |
| Validation | Zod 4 (env, requests, tool I/O, AI outcomes, persisted JSON) |
| Auth | bcryptjs hashes, HS256 JWT access tokens (`sub` = user id, 15 min), opaque SHA-256-hashed rotating refresh tokens (30 days) |
| Diagnosis AI | Gemini Interactions API (`@google/genai`), model locked to `gemini-3.5-flash-lite`; bounded tool loop with forced final `submit_diagnosis_outcome` |
| Optional providers | Groq (`groq-sdk`) only for opt-in browser research (`RESEARCH_PROVIDER`) and parts search (`PARTS_PROVIDER=groq_browser`); both off by default. Groq is **not** a diagnosis provider (tool-calling attempts failed 2026-11-23) |
| OCR | Local `tesseract.js` 7 (both OCR endpoints) + `sharp` 0.35 (sticker preprocessing). No external vision provider; photos never persisted |
| Tests | Vitest 5 + Supertest 7. `npm test` DB-free; `test:db` isolated `fixit-test` only; `test:ocr-real` real Tesseract on local fixtures |
| Lint | None configured — run `typecheck` and `git diff --check` |

## 3. Layout

```
fixit-backend/
├─ prisma/schema.prisma, prisma/migrations/   # 7 migrations (§5)
├─ database_design/DATABASE_DESIGN.md         # safety/review rules — read before schema work
├─ src/
│  ├─ server.ts, app.ts                        # env first; mounts /health /auth /diagnosis /appliances /ocr [/docs]
│  ├─ config/        env.schema.ts (pure Zod), env.ts (dotenv + exit), prisma.ts, database.ts
│  ├─ routes/ controllers/ validators/         # one per area: auth, appliance, diagnosis, ocr (+ ai, research, text validators)
│  ├─ middleware/    auth, validate, cors, rateLimit (in-memory), upload (multer → OS temp), errorHandler, notFound
│  ├─ services/
│  │  ├─ session.service.ts       # POST /diagnosis: appliance + session + initial USER message
│  │  ├─ diagnosis.service.ts     # AI turns (/messages, /initial-reply), idempotency, confirm/complete
│  │  ├─ ai/                      # orchestrator, provider (Gemini), prompt, tool-definitions, safety, appliance-identity, parts-intent
│  │  ├─ knowledge.service.ts     # approval/scope/safety-aware KB retrieval
│  │  ├─ research.service.ts, parts.service.ts, groq.service.ts   # optional, off by default
│  │  ├─ appliance-scan.service.ts                 # error-code OCR
│  │  ├─ sticker-scan.service.ts, sticker-extraction.ts   # sticker OCR (brand + model)
│  │  └─ auth/appliance/token/password services; ai.service.ts is an empty legacy placeholder
│  ├─ types/         diagnosis.dto.ts, appliance.dto.ts, ocr.dto.ts (explicit DTO allowlists)
│  ├─ docs/          openapi.ts (all live endpoints), swagger.ts (opt-in)
│  └─ utils/         apiResponse, httpError, aiDiagnostics (redacted), manufacturerDomains, …
└─ tests/            DB-free suites by area; tests/db (isolated); tests/ocr-real (fixtures git-ignored)
```

## 4. HTTP conventions

- Envelope: success `{ success: true, data }`; error `{ success: false, error: { code, message } }`.
  Expected failures are `HttpError(status, CODE, message)`; unknown errors become
  `INTERNAL_ERROR` 500 without leaking internals. New codes are SCREAMING_SNAKE_CASE.
- Order per router: `requireAuth` → rate limit (where present) → Zod params/query/body → controller.
  Ownership always comes from the verified token (`req.user.id`), never from the request.
- CORS: native clients (no `Origin`) allowed; browser origins checked against
  `CORS_ALLOWED_ORIGINS` (403 `ORIGIN_NOT_ALLOWED`).
- Rate limits are per process, fixed window: auth routes, `diagnosis-message` (shared by
  `/messages` and `/initial-reply`, `RATE_LIMIT_MESSAGE_MAX`), `diagnosis-write`
  (`DELETE /diagnosis/:id`, per user), `ocr-scan` and `ocr-sticker`
  (`RATE_LIMIT_AUTH_MAX`). Production refuses `RATE_LIMIT_ENABLED=false`.
- Swagger UI `/docs` and `/docs/openapi.json` only when `ENABLE_API_DOCS=true`.
  `tests/docs/openapi.contract.test.ts` pins the diagnosis paths (9 operations).

## 5. Endpoints

| Method / path | Contract |
| --- | --- |
| `GET /health/live`, `/health/ready` (`/health` alias) | liveness; bounded DB readiness (503 `DATABASE_UNAVAILABLE`) |
| `POST /auth/register` `{ email, username, password }` | 201 `{ user, tokens }`; 409 on duplicates |
| `POST /auth/login` `{ email \| username, password }` | 200 `{ user, tokens }` |
| `POST /auth/refresh` `{ refreshToken }` | rotates within the token family; reuse of a revoked token → 401 `REFRESH_TOKEN_REUSED` and the whole family is revoked |
| `POST /auth/logout`, `POST /auth/change-password`, `GET /auth/me` | change-password revokes all refresh tokens |
| `/appliances` CRUD (5 routes) | owner-scoped; foreign/missing id → identical 404; delete (one transaction, row locked `FOR UPDATE`) permanently removes the appliance **and all its sessions and their messages** |
| `POST /diagnosis` | §6.1 |
| `GET /diagnosis`, `GET /diagnosis/:id` | owner-scoped, paginated (`page=1`, `limit=20`, max 100). `GET /diagnosis` also takes optional `applianceId` (UUID; ANDed with the token user; a missing or foreign appliance is `404 APPLIANCE_NOT_FOUND`) and `sort=created` (default, `createdAt DESC, id DESC`) or `sort=updated` (`updatedAt DESC, id DESC`, last activity first). Summaries only, no messages |
| `DELETE /diagnosis/:id` | owner-scoped, any status; one transaction (row locked `FOR UPDATE`) permanently removes that session and its messages only — never the appliance, other sessions or reference data. 200 `{ message: 'Diagnosis deleted' }`; foreign/missing id → identical `404 SESSION_NOT_FOUND`. A turn, `/confirm` or `/complete` that loses to a delete gets 409, not 404 |
| `GET /diagnosis/:id/messages` | `createdAt ASC, id ASC`, paginated |
| `POST /diagnosis/:id/initial-reply` | §6.2 |
| `POST /diagnosis/:id/messages` `{ requestId, content ≤4000 }` | §6.3 |
| `POST /diagnosis/:id/confirm` `{ challengeId }` | server-issued, hashed, single-use, unexpired challenge → `COMPLETED + FIXED`; turns carry `progress.resolution: USER_CONFIRMED` when the user plainly reported the fix, whatever outcome the model chose; `TECHNICIAN_REQUIRED` gets no challenge and is rejected |
| `POST /diagnosis/:id/complete` `{ acknowledged: true }` | only for backend-set `NEEDS_PART` / `TECHNICIAN_REQUIRED` / `UNRESOLVED` |
| `POST /ocr/error-code` | §7.1 |
| `POST /ocr/sticker` | §7.2 |

Diagnosis error codes: `SESSION_NOT_FOUND`, `SESSION_CLOSED`, `SESSION_CONFLICT`,
`SESSION_NOT_COMPLETABLE`, `APPLIANCE_NOT_FOUND`, `APPLIANCE_NOT_AVAILABLE`,
`INVALID_FIX_CONFIRMATION`, `AI_TURN_INCOMPLETE`, `INITIAL_REPLY_NOT_AVAILABLE`; AI codes
`AI_NOT_CONFIGURED`, `AI_RATE_LIMITED`, `AI_TIMEOUT`, `AI_PROVIDER_UNAVAILABLE`,
`AI_PROVIDER_REJECTED`, `AI_INVALID_RESPONSE`.

## 6. Diagnosis conversation

Product rule: **one submission → session created → chat opens → the intake is the first USER
message → the first AI reply is generated automatically → normal chat.** Manual entry and
sticker OCR use the same request and the same chat.

### 6.1 `POST /diagnosis` — session + initial USER message

- Body: exactly one of `applianceId` (owned) or `brand` (1–120, + optional `modelNumber` ≤80);
  optional `errorCode` ≤64; required `symptom` 1–2000. Unknown keys (e.g. `category`) stripped.
- One transaction (`session.service.ts`): appliance (created on the inline path) → OPEN session
  (`symptom`, `errorCode` persisted) → **initial USER message** (`clientRequestId` NULL). No AI
  call and no idempotency key at creation (the form guards double submit).
- Initial message text (`initialMessageContent`), absent optional lines omitted:
  ```
  Samsung, model RT21M6215SG/AA
  Error code: 4C
  The fridge side is not cooling.
  ```
  Brand/model come from the appliance row (saved-appliance path uses the saved row). The text
  is conversation/display only: identity resolution prefers the appliance row, and
  `session.errorCode` / `session.symptom` remain the lookup clues; none is parsed back from it.

### 6.2 `POST /diagnosis/:id/initial-reply` — first AI reply (no body)

- Answers the existing initial USER message; **never writes a USER message.** Returns 200
  `TurnDto` (`userMessage` = the initial message, `assistantMessage`, `progress`, …).
- The ASSISTANT row uses `clientRequestId = <initial USER message id>` (and
  `metadata.requestId` the same), so the existing unique index
  `(sessionId, clientRequestId, role)` admits exactly one first reply per session.
- Order of checks (`performInitialReply`): owned session (404) → the first message must be a
  USER message with NULL `clientRequestId` (else 409 `INITIAL_REPLY_NOT_AVAILABLE`) → **stored
  first reply exists → return it without provider work, whatever the session state** → any
  other message exists (normal turns started) → 409 `INITIAL_REPLY_NOT_AVAILABLE` → session
  must be OPEN (`SESSION_CLOSED`) with an appliance (`APPLIANCE_NOT_AVAILABLE`) → AI turn.
- The AI turn is the same shared core as `/messages` (`runTurn`): the initial message is the
  current user content and is excluded from history and the safety restriction window.
- Persistence: in-transaction re-check for a stored reply → conditional session claim on the
  `updatedAt` snapshot → create the ASSISTANT message. Provider failure persists nothing.
- Duplicate protection, precisely:
  - **Within one process:** concurrent calls share one in-flight promise → one provider call.
  - **Across processes:** two requests may **both call Gemini**, but only one can persist
    (claim + unique index); the loser's `SESSION_CONFLICT` or P2002 is converted into the
    winner's stored reply. Accepted trade-off (user decision 2026-11-29): no locks or schema
    change to prevent the extra provider call.
  - Retries after a lost response, remounts and reopened chats return the stored reply.

### 6.3 `POST /diagnosis/:id/messages` — normal turns (unchanged behaviour)

- `requestId` (client UUID) is the idempotency key: a replay returns the stored turn without a
  provider call; concurrent duplicates share one in-flight turn; a lost uniqueness race returns
  the winner. Persists one USER + one ASSISTANT message (both keyed by `requestId`) and the
  session context in one conditional transaction; a stale snapshot → 409 `SESSION_CONFLICT`.
- Turn flow (shared core): bounded history (`GEMINI_HISTORY_LIMIT`) → trusted appliance
  identity (appliance row first; model scope only from USER messages; persisted in
  `session.context`) → backend hazard check (sticky; skips research) → optional research
  (cached by brand/model/error code/symptom) → KB lookup (`session.errorCode` + code-shaped
  tokens) → Gemini tool loop → backend outcome gate, safety and evidence guards → persist.
- The prompt adds a "User-entered intake (user-authored, unverified)" block with the session's
  `errorCode` and `symptom`; Gemini may infer the kind of appliance only as an unverified
  working assumption.
- Outcomes: `NEEDS_CLARIFICATION`, `NEEDS_MODEL_NUMBER`, `READY_FOR_CONFIRMATION` (issues a fix
  challenge), `FIXED` (only via `/confirm`), `NEEDS_PART`, `TECHNICIAN_REQUIRED`, `UNRESOLVED`.
  Safety categories: `GAS`, `FIRE_SMOKE`, `ELECTRICAL`, `REFRIGERANT`, `WATER_ELECTRICAL`,
  `UNVERIFIED_HAZARD`, `UNSAFE_REQUEST`, `UNSAFE_MODEL_INSTRUCTION`.
- Forced-final-tool fallback: only for the exact provider rejection on the forced round
  (HTTP 400 `tool_use_failed`, "did not call a tool") → neutral `NEEDS_CLARIFICATION` retry
  message (hazards still escalate). An HTTP 200 without a tool call is `AI_INVALID_RESPONSE`.
  Live activation of the fallback is unverified.

## 7. OCR (local Tesseract, advisory, nothing persisted)

Shared pipeline: `requireAuth` → own rate-limit bucket → multer (one file, field `image`,
JPEG/PNG/WebP, ≤5 MB, OS temp file `fixit-ocr-<uuid>`) → magic-byte check → service → temp file
always unlinked. Errors: 400 `VALIDATION_ERROR`, 401, 429 `RATE_LIMITED`, 500.
`tesseract.js` downloads `eng.traineddata` from jsDelivr on first use (cached in OS temp).

### 7.1 `POST /ocr/error-code`

200 `{ status: DETECTED|AMBIGUOUS|UNREADABLE, code, candidates (≤10), message, ocrConfidence }`.
PSM 11, generic code families (`E1`, `F05`, `FE`, `dE`, `H1`, numeric `83` only with strong
isolation/context, separated `E 03` only with geometric evidence), confusion normalization in
digit tails only, strict confidence gates; model/serial labels, units, clocks, dates suppressed.
Known limits: numeric-prefix codes (`1E`, `83E`) unsupported; favours UNREADABLE over guesses.
No frontend caller yet.

### 7.2 `POST /ocr/sticker` (frontend-integrated)

- Extra: `OCR_STICKER_ENABLED` (default true; 503 `OCR_STICKER_DISABLED`), ≤2 concurrent scans
  per process (503 `OCR_BUSY`), header-first size check (>10 000 px side or >40 MP → 400).
- 200 `{ brand, modelNumber, message }`, each field `{ value, status, candidates }`:
  `DETECTED` (value set, `candidates = [value]`), `UNCERTAIN` (value null, ≤3 candidates),
  `NOT_FOUND` (null, none). `message`: retake / uncertain / partial guidance, or null.
- Engine (`sticker-scan.service.ts`): `sharp` (EXIF rotate, flatten, greyscale) → 4 variants ×
  PSM 11/3 = 8 passes; hard 10 s deadline terminates the worker (timeouts → fewer passes →
  more UNCERTAIN). Extraction (`sticker-extraction.ts`): model = token next to a model label
  (serial/part labels skipped, no character substitution); brand = literal match against the
  reviewed brand list (`findKnownBrands`, `utils/manufacturerDomains.ts`). DETECTED needs one
  distinct value with ≥4 supporting passes, ≥75% of reading passes, ≥half of all passes, both
  layouts and both binarised/plain variants.
- Real fixture results (`tests/ocr-real/fixtures`, images git-ignored): Samsung → brand
  DETECTED `Samsung`, model UNCERTAIN with `RT21M6215SG/AA` first; blur/noise → NOT_FOUND +
  retake message. Accuracy is measured on one real photo only.
- Client upload note: in Expo SDK 58 the global `fetch` on iOS/Android is `expo/fetch`, which
  rejects React Native `{ uri, name, type }` FormData parts before sending; the app appends an
  `expo-file-system` `File` (or a `bytes()` part) instead. curl/HTTP clients are unaffected.
- The client re-encodes photos to JPEG (≤2400 px, quality 0.85) before upload, prefills only
  DETECTED values, offers UNCERTAIN candidates as tappable suggestions, and submits through
  `POST /diagnosis`; no OCR metadata reaches diagnosis.

## 8. Data model (9 models, 7 migrations)

```
User 1─* Appliance 1─*o DiagnosisSession *o─1 ErrorCode *─* RepairStep (ErrorCodeRepairStep)
User 1─* DiagnosisSession 1─* Message;  User 1─* RefreshToken;  KnowledgeSource 1─* ErrorCode/RepairStep
```

- `Appliance`: `brand` required, `modelNumber` / legacy `nickname` optional, no category.
- `DiagnosisSession`: `applianceId` nullable (DB rule still SetNull — the appliance delete
  service removes linked sessions first, so the rule only matters for direct SQL),
  `errorCodeId` nullable (Restrict),
  `symptom`, `errorCode` (user text), `status` OPEN/COMPLETED/ABANDONED (no ABANDONED endpoint),
  `verdict` nullable, server-managed `fixConfirmation*`, `context Json?` (validated cross-turn
  state: trusted identity, research cache, safety, diagnostic facts).
- `Message`: `role` USER/ASSISTANT, `clientRequestId` UUID nullable, `metadata Json?`
  (validated assistant turn), unique `(sessionId, clientRequestId, role)` (NULLs distinct).
- `ErrorCode` unique `(brand, code, modelScope, sourceId)`; `modelScope` required
  (`UNSPECIFIED` is never a wildcard). Review statuses on codes, steps and links.
- Migrations: `init`, `add_user_auth`, `add_refresh_token_family`,
  `verdict_pending_confirmation`, `ai_diagnosis_metadata`, `general_appliance_diagnosis_input`,
  `remove_appliance_category`. The DB smoke test expects seven.

Invariants in code: UUID v7 ids generated by Prisma only; any edit to approved knowledge resets
it to `UNREVIEWED`; repair steps are returned only when the code, every link and every step are
`APPROVED` and every step is `USER_SAFE` (no partial sequences); the seed is the only knowledge
write path; provider calls stay outside transactions; AI never supplies `errorCodeId` (backend
re-resolves manufacturer codes, ≤36 chars, by brand + exact model scope).

Knowledge data (development DB): 15 sources, 77 error codes (22 APPROVED), 117 steps
(74 APPROVED `USER_SAFE`, 43 `TECHNICIAN_ONLY` unreviewed), 188 links (46 APPROVED); exactly one
complete returnable sequence (LG `FE`, `TOP_LOAD`). Not promoted to production.

## 9. Configuration

`.env` is git-ignored and never read by agents; `.env.example` documents every variable.

| Group | Variables (defaults) |
| --- | --- |
| Core | `NODE_ENV` (required), `PORT` 3000, `CORS_ALLOWED_ORIGINS`, `ENABLE_API_DOCS` false, `HEALTH_CHECK_TIMEOUT_MS` 3000 |
| DB | `DATABASE_URL` (pooled runtime), `DIRECT_URL` (migrations/seed), `SEED_TARGET=development` (seed only) |
| Auth | `JWT_ACCESS_SECRET` (≥32, required), `ACCESS_TOKEN_TTL_SECONDS` 900, `REFRESH_TOKEN_TTL_DAYS` 30 |
| Rate limits | `RATE_LIMIT_ENABLED` true, `RATE_LIMIT_WINDOW_MS` 60000, `RATE_LIMIT_AUTH_MAX` 30, `RATE_LIMIT_MESSAGE_MAX` 60 |
| Gemini | `GOOGLE_API_KEY` (required in production), `GEMINI_MODEL` (locked), `GEMINI_TIMEOUT_MS` 30000, `GEMINI_MAX_OUTPUT_TOKENS` 3000, `GEMINI_THINKING_LEVEL` minimal, `GEMINI_MAX_TOOL_ROUNDS` 2, `GEMINI_MAX_TOOL_CALLS` 3, `GEMINI_HISTORY_LIMIT` 12, `SAFETY_FOLLOW_UP_USER_TURNS` 6 (never fewer than 6) |
| Diagnosis | `FIX_CONFIRMATION_TTL_SECONDS` 600, `ALLOW_UNREVIEWED_KNOWLEDGE` false (startup failure in production) |
| Optional Groq | `GROQ_API_KEY` (required in production only when a Groq provider is enabled), `GROQ_MODEL` `openai/gpt-oss-20b`, `GROQ_TIMEOUT_MS`, `GROQ_MAX_RETRIES` (other `GROQ_*` bounds are legacy, validated but unused) |
| Research / parts | `RESEARCH_PROVIDER` (off by default) + `RESEARCH_*` allowlists/bounds; `PARTS_PROVIDER` none \| groq_browser, `PARTS_ALLOWED_DOMAINS`, `PARTS_MAX_RESULTS`, `PARTS_TIMEOUT_MS` |
| OCR | `OCR_STICKER_ENABLED` true |

Test-only (`.env.test`, git-ignored): `TEST_DATABASE_URL`, `TEST_DIRECT_URL`, `RUN_DB_TESTS=1`;
the DB runner fails closed unless both hosts match the exact `fixit-test` allowlist.

Databases are separate Neon projects: `fixit-development-preserved` (development;
**production-bound — never reset, migrate, reseed or run destructive SQL without explicit
approval**, see `CURRENT_STATUS.md`), `fixit-test` (isolated DB tests), production (never
touched by tooling).

## 10. Commands (from `fixit-backend/`)

```bash
npm run dev                 # tsx watch src/server.ts
npm run build | typecheck | typecheck:test
npm test                    # DB-free suites
npm run test:ocr-real       # real Tesseract on local fixtures (not in npm test)
npm run test:db             # isolated fixit-test only — needs explicit approval
npm run db:seed             # development only, SEED_TARGET=development — needs explicit approval
npx prisma validate | generate        # migrate/deploy only with explicit approval
```

Mobile clients must reach the API at `http://<LAN-IP>:3000` (`EXPO_PUBLIC_API_URL`), not
`localhost`.

## 11. Conventions

- ESM: relative imports end in `.js`; no path aliases; named exports; `import type` for types.
- Layering `route → controller → service → prisma`; controllers only handle HTTP and `next(error)`.
- Follow the surrounding file's formatting (no formatter configured).
- Comments explain *why* (security intent, invariants), not what.

## 12. Approved decisions and agent safety rules

- Verdicts `FIXED | NEEDS_PART | TECHNICIAN_REQUIRED | UNRESOLVED`; `status` and `verdict` are
  separate and backend-controlled. `FIXED` only through the server-issued confirmation
  challenge. `NEEDS_PART` needs backend-validated evidence; part compatibility
  (`VERIFIED|POSSIBLE_MATCH|UNKNOWN`) is never claimed without authoritative evidence.
- Electrical, gas and sealed-refrigerant work always escalates to `TECHNICIAN_REQUIRED`.
  `TECHNICIAN_ONLY` steps are never shown as DIY. Missing knowledge alone never escalates
  (use `NEEDS_CLARIFICATION` / `UNRESOLVED`).
- Error-code and symptom-based diagnosis are both supported (hybrid; AI candidate codes are
  hypotheses validated against applicable knowledge).
- Tools: `search_error_codes`, `get_repair_steps`, `find_replacement_parts`,
  `submit_diagnosis_outcome`; trusted appliance context is injected, not a tool.
- Open decisions: D6 (parts provider enablement in production; a separate deployment decision), D7
  (streaming/SSE — JSON only today).
- Parts search status (2026-12-07, committed `0b9e9ad`): Phases A (intent and backend handling), B (model
  instructions) and C (listing corrections) are accepted.
- Configuration: the development `.env` sets `PARTS_PROVIDER=groq_browser` for live testing (user-reported).
  That is separate from the schema default, which is `none`.
- Parts intent is deterministic (`services/ai/parts-intent.ts`, English patterns over the user's words);
  `find_replacement_parts` may also still be chosen by Gemini. No parts route exists.
- Forcing: round 0 forces that tool only with a trusted model and either an explicit request this turn, or a
  pending request that just got what it awaited (the model number, or a part name). The lookup also runs if
  Gemini skips the tool. Other turns keep `{mode:'any'}`.
- Model instructions (Phase B, 2026-12-07): `SYSTEM_PROMPT` and the `find_replacement_parts` description tell
  Gemini to serve a parts request without more troubleshooting, ask for a missing model, keep the verdict
  separate, never search restricted parts, claim a search only from this turn's tool result, and not repeat
  the call. This is guidance only; the deterministic rules here remain the enforcement.
- Listing rules (`parts.service.ts`): one listing per URL, keeping the richer page text. `VERIFIED` needs the
  exact model, the part and compatibility wording in the same line or sentence; questions and "check / if /
  make sure" wording do not count. A listing that never names the part carries
  `PARTS_COMPONENT_UNVERIFIED_REASON`; when none names it, "I found" claims are removed from the reply.
- Phase C live check (2026-12-07, simulated Samsung RF28T5001SR; 2 Groq searches, 2 Gemini requests): the
  connection worked, restricted and disabled paths made no call. Found three defects (`VERIFIED` possible
  from unrelated words; fetched page text dropped on a duplicate URL; a model catalogue announced as the
  part), since corrected and accepted. Observed: Groq did not apply `include_domains` (the backend
  allowlist removed the rest) and search results carried no page text.
- Final verification (2026-12-07, user-reported): the DB-free suite and `typecheck:test` passed after the last
  classifier change. A final live provider check found no regressions; search results varied, so some of the
  original failing inputs were not reproduced.
- Physical Android check (2026-12-07, user-reported; Samsung RF28T5001SR): a diagnosis chat reached a parts
  request, Groq ran a real search for defroster parts, and listings showed with compatibility labels and
  links. No false compatibility claim was seen in those results. One scenario, not general coverage.
- Pending and retry: `context.pendingPartsRequest { component?, awaiting: MODEL | COMPONENT }` is kept only
  while waiting. A search that ran, is disabled or failed ends it (one honest note); only a new request retries.
  A cancel or a clear "it's fixed" also ends it. Listings never justify `NEEDS_PART` or change a verdict.
- Restricted requests: professional-only reply with no Gemini or parts call and no listings;
  `NEEDS_CLARIFICATION` unless the session is already `TECHNICIAN_REQUIRED`. This includes purchase-only
  wording the safety gate flags as `UNSAFE_REQUEST` (no other or earlier hazard, no repair-work wording);
  everything else keeps the hazard path. If Gemini picks a restricted part for a request, another eligible
  suspect is searched; with none, `TECHNICIAN_REQUIRED`.
- Never access production; DB tests only on `fixit-test` with the guard. Never print secrets,
  keys or full DB URLs. Never read `.env`.
- Do not weaken Zod validation, knowledge approval, exact model scope, `USER_SAFE` filtering,
  no-partial-sequence rules, ownership checks, forced final tool choice, `requestId` /
  initial-reply idempotency, or provider-outside-transaction rules.
- Never stage, commit, push, migrate, seed or call live providers without explicit approval.

## 13. Remaining backend work and known gaps

1. **Safety-gate over-escalation (open):** two ordinary emulator test messages (kettle
   cut-out, fridge frost) got the generic technician escalation — possibly over-cautious; not
   investigated. (DB tests incl. initial-reply and appliance delete ran 59/59 on `fixit-test`
   on 2026-11-30; the live intake → `/initial-reply` → `/messages` flow was exercised from the
   Android emulator on 2026-11-29.)
2. Cross-process duplicate first-reply provider calls are possible (only one persists) — §6.2.
3. Microwave/safety context reads only recent turns (targeted fix needed).
4. Real-knowledge `/confirm` end to end untested (`fixit-test` has no approved knowledge).
5. Gemini fallback live activation unverified; `groq_browser` research externally unverified
   (parts: live and device checks, §12); production knowledge promotion not done.
6. Operational: in-memory per-process rate limits and OCR concurrency cap; no SSE; no email
   verification/password reset/lockout; `sharp` not yet run on Linux; Tesseract language data
   fetched from jsDelivr on first use; seed host allowlist names an old Neon project.
