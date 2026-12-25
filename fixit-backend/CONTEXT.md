# fixit-backend — Project Context

Backend architecture and integration contracts. Operational state (branch, uncommitted work,
latest verification, next task) lives in the root `CURRENT_STATUS.md`; approved product
behaviour lives in `PROJECT_PLAN.md`. Durable technical history, decisions and lessons are in §14.
Per-phase implementation diaries were removed on 2026-11-29; they remain in Git history (this file before
that date).

**Last consolidated:** 2026-11-29 (diagnosis-starts-as-a-chat + sticker OCR integration). **Last updated:** 2026-12-14
(Groq Vision sticker OCR device test).
**Audited against source:** 2026-12-01 (routes, migrations and models matched at that date). Later changes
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
| Diagnosis AI | Provider chosen by `AI_PROVIDER`: `gemini` (default; Interactions API, `@google/genai`, model locked to `gemini-3.5-flash-lite`) or `openai` (Responses API, `openai` 7.80.0; never run live); bounded tool loop with forced final `submit_diagnosis_outcome`. Tools are provider-neutral; each provider has an adapter (§3) |
| Optional providers | Groq (`groq-sdk`) only for opt-in browser research (`RESEARCH_PROVIDER`), parts search (`PARTS_PROVIDER=groq_browser`) and sticker OCR (`OCR_STICKER_PROVIDER=groq`); all off by default. Groq is **not** a diagnosis provider (tool-calling attempts failed 2026-11-23) |
| OCR | Local `tesseract.js` 7 (both OCR endpoints) + `sharp` 0.35 (preprocessing). `/ocr/sticker` can use Groq Vision first (`OCR_STICKER_PROVIDER=groq`, §7.2). Photos never persisted |
| Tests | Vitest 5 + Supertest 7. `npm test` DB-free; `test:db` isolated `fixit-test` only; `test:ocr-real` real Tesseract on local fixtures |
| Lint | None configured — run `typecheck` and `git diff --check` |

## 3. Layout

```
fixit-backend/
├─ prisma/schema.prisma, prisma/migrations/   # 10 migrations, 10 applied (§8)
├─ database_design/DATABASE_DESIGN.md         # safety/review rules — read before schema work
├─ src/
│  ├─ server.ts, app.ts                        # env first; mounts /health /auth /diagnosis /appliances /ocr [/docs]
│  ├─ config/        env.schema.ts (pure Zod), env.ts (dotenv + exit), prisma.ts, database.ts
│  ├─ routes/ controllers/ validators/         # one per area: auth, appliance, diagnosis, ocr (+ ai, research, text validators)
│  ├─ middleware/    auth, validate, cors, rateLimit (in-memory), upload (multer → OS temp), errorHandler, notFound
│  ├─ services/
│  │  ├─ session.service.ts       # POST /diagnosis: appliance + session + initial USER message
│  │  ├─ diagnosis.service.ts     # AI turns (/messages, /initial-reply), idempotency, confirm/complete
│  │  ├─ ai/                      # orchestrator, prompt, safety, appliance-identity, parts-intent, turn-context, types (neutral)
│  │  │  ├─ tools/                #   canonical tool definitions (Zod), schema compiler, executor
│  │  │  └─ providers/            #   gemini.ts and openai.ts adapters, errors.ts, index.ts (selects by AI_PROVIDER)
│  │  ├─ knowledge.service.ts     # approval/scope/safety-aware KB retrieval
│  │  ├─ research.service.ts, parts.service.ts, groq.service.ts   # optional, off by default
│  │  ├─ appliance-scan.service.ts                 # error-code OCR
│  │  ├─ sticker-scan.service.ts, sticker-extraction.ts   # sticker OCR (brand + model)
│  │  ├─ sticker-vision.service.ts, sticker-vision.ts     # Groq Vision call; prompt, schema, field validation
│  │  ├─ sticker-roi.ts, sticker-table.ts, sticker-diagnostics.ts   # crop, table-line removal, dev log
│  │  └─ auth/passwordReset/mail/appliance/token/password services; ai.service.ts is an empty legacy placeholder
│  ├─ types/         diagnosis.dto.ts, appliance.dto.ts, ocr.dto.ts (explicit DTO allowlists)
│  ├─ docs/          openapi.ts (all live endpoints), swagger.ts (opt-in)
│  └─ utils/         apiResponse, httpError, aiDiagnostics (redacted), manufacturerDomains, …
└─ tests/            DB-free suites by area; tests/db (isolated); tests/ocr-real (fixtures git-ignored);
                     tests/vision-poc (Vision proof of concept, shares sticker-vision.ts; see its README)
```

## 4. HTTP conventions

- Envelope: success `{ success: true, data }`; error `{ success: false, error: { code, message } }`.
  Expected failures are `HttpError(status, CODE, message)`; unknown errors become
  `INTERNAL_ERROR` 500 without leaking internals. New codes are SCREAMING_SNAKE_CASE.
- Order per router: `requireAuth` → rate limit (where present) → Zod params/query/body → controller.
  Ownership always comes from the verified token (`req.user.id`), never from the request.
- CORS: native clients (no `Origin`) allowed; browser origins checked against
  `CORS_ALLOWED_ORIGINS` (403 `ORIGIN_NOT_ALLOWED`).
- Rate limits are per process, fixed window: auth routes, password reset (§5.1), `diagnosis-message` (shared by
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
| `POST /auth/forgot-password` `{ email }`, `POST /auth/verify-reset-code` `{ email, code }`, `POST /auth/reset-password` `{ email, code, newPassword }` | public; §5.1 |
| `/appliances` CRUD (5 routes) | owner-scoped; foreign/missing id → identical 404; delete (one transaction, row locked `FOR UPDATE`) permanently removes the appliance **and all its sessions and their messages** |
| `POST /diagnosis` | §6.1 |
| `GET /diagnosis`, `GET /diagnosis/:id` | owner-scoped, paginated (`page=1`, `limit=20`, max 100). `GET /diagnosis` also takes optional `applianceId` (UUID; ANDed with the token user; a missing or foreign appliance is `404 APPLIANCE_NOT_FOUND`) and `sort=created` (default, `createdAt DESC, id DESC`) or `sort=updated` (`updatedAt DESC, id DESC`, last activity first). Summaries only, no messages |
| `DELETE /diagnosis/:id` | owner-scoped, any status; one transaction (row locked `FOR UPDATE`) permanently removes that session and its messages only — never the appliance, other sessions or reference data. 200 `{ message: 'Diagnosis deleted' }`; foreign/missing id → identical `404 SESSION_NOT_FOUND`. A turn, `/confirm` or `/complete` that loses to a delete gets 409, not 404 |
| `GET /diagnosis/:id/messages` | `createdAt ASC, id ASC`, paginated |
| `POST /diagnosis/:id/initial-reply` | §6.2 |
| `POST /diagnosis/:id/messages` `{ requestId, content ≤4000 }` | §6.3 |
| `POST /diagnosis/:id/confirm` `{ challengeId }` | server-issued, hashed, single-use, unexpired challenge → `COMPLETED + FIXED`; turns carry `progress.resolution: USER_CONFIRMED` when the user plainly reported the fix, whatever outcome the model chose; `TECHNICIAN_REQUIRED` gets no challenge and is rejected |
| `POST /diagnosis/:id/photos` multipart `image` + `requestId` (uuid) | sticker photo in chat; needs the sticker reader enabled (else 503 `OCR_STICKER_DISABLED`). No AI call: reads the sticker (advisory), keeps only a ~360px JPEG thumbnail in `Message.metadata` (`USER_PHOTO`), adds a USER message and a fixed ASSISTANT reply asking the user to confirm the model number; idempotent by `requestId`. A model number enters the diagnosis only when the user confirms it as a normal text message |
| `POST /diagnosis/:id/complete` `{ acknowledged: true }` | `NEEDS_PART` / `TECHNICIAN_REQUIRED` / `UNRESOLVED` keep their verdict; an OPEN chat with no verdict closes as `UNRESOLVED` ("Not fixed, close"); `FIXED` is only via `/confirm` (409 `SESSION_NOT_COMPLETABLE`) |
| `POST /diagnosis/:id/messages/:messageId/report` `{ reason, comment? }` | report an AI reply. `reason`: `UNSAFE_ADVICE` / `WRONG_FOR_APPLIANCE` / `NOT_HELPFUL` / `OTHER`; `comment` ≤500, only with `OTHER`. Session ownership from the token (`404 SESSION_NOT_FOUND`); the message must be an ASSISTANT message of that session (`404 MESSAGE_NOT_FOUND`). Links `userMessageId` when the answered USER message is identifiable (shared `clientRequestId`, or the initial message id for the first reply), else null. Creates a `PENDING` `AiResponseReport`, 201 `{ id, messageId, reason, status, createdAt }`; a repeat → `409 REPORT_ALREADY_EXISTS` (unique `messageId`). Write rate limit. No admin API yet |
| `POST /ocr/error-code` | §7.1 |
| `POST /ocr/sticker` | §7.2 |

Diagnosis error codes: `SESSION_NOT_FOUND`, `SESSION_CLOSED`, `SESSION_CONFLICT`,
`SESSION_NOT_COMPLETABLE`, `APPLIANCE_NOT_FOUND`, `APPLIANCE_NOT_AVAILABLE`,
`INVALID_FIX_CONFIRMATION`, `AI_TURN_INCOMPLETE`, `INITIAL_REPLY_NOT_AVAILABLE`; AI codes
`AI_NOT_CONFIGURED`, `AI_RATE_LIMITED`, `AI_TIMEOUT`, `AI_PROVIDER_UNAVAILABLE`,
`AI_PROVIDER_REJECTED`, `AI_INVALID_RESPONSE`.

### 5.1 Password reset (backend and app screens implemented 2026-12-08)

Phase 1 is `/forgot-password` and `/reset-password` (`6bd199d`). Phase 2 is `/verify-reset-code`, the lock-order fix
and the concurrency tests. Git state: `CURRENT_STATUS.md`.

Migration `20261208070401_add_password_reset_code` is applied to `fixit-test` and `fixit-development-preserved` (§8).
**Review Render's production environment variables before deploying** (§9; production refuses to start without the
secret and Brevo settings). Do not set `PASSWORD_RESET_HMAC_SECRET` on a server whose database lacks the migration:
`/verify-reset-code` and `/reset-password` would answer 500 for registered emails and 400 for others. The app then shows its "not available" message.

**Design (approved 2026-12-08):** a 6-digit emailed code entered in the app; Brevo transactional HTTPS API
(`services/mail.service.ts`, because Render's free tier blocks outbound SMTP); no custom domain or deep links; the
backend owns the whole code lifecycle (`services/passwordReset.service.ts`).

**Contracts:**
- `POST /auth/forgot-password` → always `200 { message: "If an account exists for that email, we sent a code." }`.
- `POST /auth/verify-reset-code` `{ email, code }` (same email normalisation and code rule as reset-password) →
  `200 { message: "Code verified." }` with no token or ticket, or the same `400 INVALID_RESET_CODE` (also for a
  replaced code).
- `POST /auth/reset-password` (`code` is `/^\d{6}$/`, `newPassword` uses `passwordSchema`) → `200 { message:
  "Password reset. Please sign in." }` with no tokens, or one `400 INVALID_RESET_CODE` for an unknown email or a
  wrong, expired, used or locked code.
- All three → `503 PASSWORD_RESET_UNAVAILABLE` when `PASSWORD_RESET_HMAC_SECRET` is unset; `429 RATE_LIMITED`.

**Client integration (what the app must handle):**
- Flow: email → `/forgot-password` → code → `/verify-reset-code` → new password → `/reset-password` (sends `email`
  and `code` again, so the app keeps both in memory only; never persist or log them) → sign in.
- Input rules: email is trimmed and lower-cased by the server (≤254); `code` is a string of exactly six digits, keeping
  leading zeros; `newPassword` is 8–72 characters. A bad body is `400 VALIDATION_ERROR`, message `<field>: <reason>`,
  and spends no code attempt.
- `INVALID_RESET_CODE` (message `The code is invalid or has expired`) never says which case applies: wrong, expired
  (15 min), used, replaced by a resend, locked after five attempts, or unknown email. There is no attempts-remaining
  value. Offer both re-entry and a new code, also on the password step.
- Success replies carry only `data.message`. No token is issued; nothing signs the user in.
- Resend: forgot-password answers the same 200 even when the 60 s cooldown or hourly cap sends nothing, so the app
  runs its own 60 s timer. Per email per hour it allows **3** requests (the first send and two resends), then `429`.
- Verify and reset share **10** requests per email per hour; a normal run uses two. `429 RATE_LIMITED` can also come
  from the per-IP limits, and its window can be up to an hour. A `Retry-After` header is sent, but `src/lib/api.ts`
  does not expose headers.
- Only the newest code is checked, so typing an older code uses one of the new code's five attempts.
- Replies are padded to at least 1.5 s: show a pending state and block double submits.
- `503 PASSWORD_RESET_UNAVAILABLE` means the server has no reset secret.
- Local runs need `PASSWORD_RESET_HMAC_SECRET`; `MAIL_PROVIDER=console` with `NODE_ENV=development` prints the code in
  the server log. The user sets these (agents never read or edit `.env`). A local run writes to the development
  database, so use a throwaway account.

**App implementation** (2026-12-08; Penpot `Auth` page, `Forgot — 01`–`05`):
- Route `app/(auth)/forgot-password.tsx` (no params) → `components/auth/ForgotPasswordScreen.tsx`; steps email → code
  → password → done. Reached from "Forgot password?" in `AuthFormScreen` (the old "not available yet" notice and its
  `useLoginForm` state are gone).
- `hooks/useForgotPasswordForm.ts` holds email, code and passwords in memory only; one request at a time; replies the
  user has moved away from are dropped. A code already verified is not re-checked after going back.
  `INVALID_RESET_CODE` returns to the code step; `PASSWORD_RESET_UNAVAILABLE` returns to the email step.
- `lib/password-reset.ts`: code sanitising, password rules, error copy. `lib/auth-api.ts`: `requestPasswordReset`,
  `verifyResetCode`, `resetPassword`.
- `components/auth/ResetCodeInput.tsx`: six drawn boxes over one nearly invisible input (paste and one-time-code
  autofill hints).
- Back goes one step; it is blocked while the reset request runs. Success offers a button to Login, with no sign-in.
- A failed resend keeps the typed code (the previous code is still valid); a successful one clears it. A 429 on resend
  has its own message ("You've requested too many codes. Use your last code or try again later.").
- The confirmation password is checked in the app only. The app runs a 60 s resend countdown.
- Tests: `lib/password-reset.test.ts`, `hooks/useForgotPasswordForm.test.ts` (React mocked; no screen rendering tests).
**Rules and security decisions:**
- Stored: `HMAC-SHA256(PASSWORD_RESET_HMAC_SECRET, "${userId}:${code}")` only. Code from `crypto.randomInt`,
  zero-padded; compared with `timingSafeEqual`.
- Verify issues no ticket on purpose: reset-password is the only thing that changes anything and checks the code
  itself. Both routes share one attempt counter and one email budget, so verify adds no extra guesses.

**Rate limits** (in order; each is in addition to the ones before):

| Layer | `/forgot-password` | `/verify-reset-code` and `/reset-password` |
| --- | --- | --- |
| Shared `auth` bucket per IP (`RATE_LIMIT_AUTH_MAX` 30 / `RATE_LIMIT_WINDOW_MS` 60 s) | yes | yes |
| `pwreset-ip` per IP | **5 / `RATE_LIMIT_WINDOW_MS`** (60 s) | none (user decision) |
| Per normalised email, fixed **1 hour** | `pwreset-email` **3** | `pwreset-verify-email` **10**, one budget for both |
| Database, per account | **60 s** cooldown; **5** codes per **rolling** hour | **5** attempts per code, one counter for both |

- Limiter rejections are `429 RATE_LIMITED`, identical for registered and unknown emails. Database blocks return the
  generic 200 with no send. A missing secret answers 503 before any limiter counts.
- In-memory limiters: fixed window from a key's first request (rejections do not extend it), per process, cleared on
  restart, so up to twice the number can pass around a window boundary. The email key is a SHA-256 hash. Invalid
  bodies count against the IP limits, not the email limits. `RATE_LIMIT_ENABLED=false` (not in production) disables.
- The 3-per-hour email limit counts requests that fell inside the cooldown and sent nothing. While one process runs,
  it is reached before the database cap of 5, which matters after a restart or with several instances.
- The window constants and maxima are in `routes/auth.routes.ts`; cooldown, cap and attempts are env defaults (§9).

**Code lifecycle:**
- Issuing runs in one transaction that first locks the user row (`FOR NO KEY UPDATE`), then checks the 60 s cooldown
  and the hourly cap (superseded rows count), marks older codes used and creates the new one. A blocked request still
  gets the generic 200 with no send. The app must show its own resend timer.
- Delivery is awaited with `MAIL_TIMEOUT_MS`, never retried, and a failure keeps the generic 200. Every
  forgot-password reply is padded to `PASSWORD_RESET_MIN_RESPONSE_MS`.
- `/verify-reset-code` and `/reset-password` pad their success and `INVALID_RESET_CODE` replies to the same floor (added to reset-password at the
  user's request after the Phase 1 review). Unexpected 500s and middleware replies (400 validation, 429, 503) are not padded.
- **Verify (non-consuming):** one transaction finds the newest unused, unexpired code, locks that row
  (`FOR UPDATE`), reads it again with `attempts < MAX`, then compares. A wrong code adds one attempt and the
  transaction **commits** before the error is thrown; a correct code writes nothing. So a correct fifth try (four
  counted) leaves the counter at 4 and reset-password can still use it.
- Verify only reports the state at that moment. Reset-password checks the code again, and it spends an attempt even
  on a correct code.
- Reset-password: attempts are consumed **before** comparison with a conditional `updateMany` (`usedAt` null, unexpired,
  `attempts < MAX`).
- Success: password hashed, then one transaction locks the user row (`FOR NO KEY UPDATE`), claims the code (single-use
  gate), updates the hash and revokes all unrevoked refresh tokens.
- **Lock order: user row, then code rows** (issuing and reset). **Deadlock fixed 2026-12-08:** since `6bd199d` the
  reset transaction claimed the code before touching the user row, the reverse of issuing, so a reset overlapping a
  resend could deadlock (reset: 500 with the attempt spent; resend: 200 with no code sent). Found by reading the code,
  later reproduced on `fixit-test` (below). A reset that now waits behind a resend finds its code superseded →
  `INVALID_RESET_CODE`. Verify locks only a code row and must not take the user lock after it.
- Structured log events (one JSON line each): `password_reset_mail_failed` (`reason`: error name or Brevo status) and
  `password_reset_code_issued` (`console` provider in development only; Brevo sends do not emit it). A failure to
  store the code logs `Password reset email not sent: <error name and Prisma code>`.
- Logs carry no code, key, email or provider body. The one exception is a separate plain line printing the code when
  `NODE_ENV=development` **and** `MAIL_PROVIDER=console`.
- **Access tokens** stay valid up to `ACCESS_TOKEN_TTL_SECONDS` after a reset (accepted by the user 2026-12-08;
  `requireAuth` unchanged).

**Known limits:** a Brevo call (or any work) slower than the response floor can reveal that an account exists
(accepted for delivery); someone who knows an email can use up its hourly request or verify budget and block that
user's reset for up to an hour. A reset that fails after spending the fifth attempt (for example a 500) leaves the code
locked, so a new one is needed. Concurrency limits of the tests are below.

**Auth concurrency hardening (implemented and verified 2026-12-09; committed and pushed in `21e38db`).** Every path that touches a user's
password or tokens locks the user row first and the dependent rows after, under READ COMMITTED (a test asserts the
isolation level, because the lock-then-re-read design relies on it):
- `changePassword` takes `FOR NO KEY UPDATE` on the user row and re-reads the hash. The bcrypt check runs outside the
  transaction, so if the hash changed since, it rejects with 401 `INVALID_CREDENTIALS` (a deleted account gives 401
  `UNAUTHORIZED`). In the same transaction it marks the user's unused reset codes used (`usedAt`, earlier values kept,
  other users untouched) and revokes the refresh tokens. Deploy only where the `PasswordResetCode` table exists.
- `applyReset` is unchanged apart from a comment: a reset that verified its code before a password change fails at the
  code claim, because the change used up every unused code under the same user lock.
- `login` re-checks the hash under `FOR SHARE` on the user row before creating its token, so a change or reset that
  committed while bcrypt ran cannot leave a surviving token. A change waits for an in-flight login and then revokes
  the token it issued.
- `refresh` takes `FOR SHARE` first in its rotation transaction: either the revocation commits first and the rotation
  matches nothing (no successor), or the rotation commits first and the revocation sees the successor. The conditional
  rotation (one winner per token) is kept.
- `FOR SHARE` locks do not conflict with each other, so simultaneous logins and rotations do not wait for each other.
- Not changed: access tokens stay valid up to `ACCESS_TOKEN_TTL_SECONDS` (accepted earlier).

**Before production (none implemented; each needs approval):**
1. **Render trust proxy hop count:** `TRUST_PROXY_HOPS` is implemented (below) but defaults to 0, so behind Render's
   proxy all clients likely share one IP bucket (5 forgot-password requests per minute in total). Render's real hop
   count is **unverified**: establish it from observed behaviour, never guess. Trusting too many hops lets clients
   spoof their IP and evade rate limits.

**Trusted proxy (`TRUST_PROXY_HOPS`).** Optional; unset or blank means `0` (no proxy headers trusted). Digits only,
0–5; anything else (`-1`, `1.5`, `true`, `1e1`, `6`) fails startup validation naming the variable. `app.ts` passes the
validated number to `app.set('trust proxy', …)`; `req.ip`, which every rate limiter uses, then honours that many
`X-Forwarded-For` hops. Rate limiting is unchanged and stays mandatory in production.

**Test evidence (2026-12-08):** DB-free `npm test` 2,288/2,288, `typecheck` and `typecheck:test` passed.
`npm run test:db` on `fixit-test` 91/91 in 6 files. No database tests were run against development, agents made no
Brevo call and `build` was not run on this work. App: Vitest 186/186, `tsc`, `expo lint` and Android export passed.
**Device, console mode (user-reported, physical Android device, 2026-12-08):** the reset flow worked end to end with
`MAIL_PROVIDER=console` (code read from the backend terminal); individual results were not listed and iOS was not tested.

**Auth concurrency evidence (2026-12-09):**
- DB-free (user-reported): focused service tests (`tests/services/auth.concurrency.service.test.ts`) 16/16,
  `npm test` 2,304/2,304, `typecheck`, `typecheck:test` and `build` passed. Independent Opus review (user-reported):
  no critical or blocking issues.
- `tests/db/auth-concurrency.integration.test.ts` (helpers in `tests/db/concurrency-helpers.ts`) covers: transaction
  isolation; change vs change; change vs reset codes (including a resend holding the user row); login vs change;
  refresh vs change; login and refresh vs reset; change vs reset. Cases force each interleaving and confirm the lock
  wait. **Control cases** that skip the re-read or the user lock show the stale change overwriting the newer password,
  a login surviving the change, and a successor token surviving, so the old defects were reproduced, not only reasoned.
- On `fixit-test` only: the two concurrency files together 44/44 in 287 s (run by the user), then the **full
  `npm run test:db` 116/116 in 7 files, 0 failed, none skipped, 458.65 s** (one run by an agent). The runner's
  guards were unchanged (`.env.test` only, two-host allowlist, development hosts denied, serial files). Output was
  totals only, so per-file counts and cleanup were not itemised. One deadlock was logged during the run; its source was not
  independently verified.
  Nothing ran against development or any provider.
- Still untested: heavier contention than the tests use, and the margin against Prisma's transaction timeouts.

**Real PostgreSQL tests** (`tests/db/password-reset.integration.test.ts`, mailer mocked): the `FOR NO KEY UPDATE` row
lock, concurrent issuing, the conditional attempt and single-use updates under concurrency, rollback and cascade delete.

**Concurrency tests** (`tests/db/password-reset-concurrency.integration.test.ts`, 19 tests through the HTTP routes,
mailer mocked, rate limiter off) passed on `fixit-test` (alone, then in the full suite): five-attempt limit under parallel guesses, verify then reset, verify racing reset and resend, reset racing
resend, replaced codes, single consumption. Most force an interleaving and confirm the lock wait in
`pg_stat_activity`. A control case that skips reset's user lock (test-only wrapper) **deadlocks** (`P2034`, reset
aborted), so the old defect is real. No lock-wait timeout appeared with up to eight queued requests; the margin against
Prisma's default transaction timeouts was not measured, and heavier contention is untested.

**Brevo real delivery (verified, user-tested 2026-12-08):** with `MAIL_PROVIDER=brevo` on the local backend, the user
requested a reset and received the real password-reset code email through Brevo. This is the only live Brevo check;
agents made no Brevo call. All automated tests above (DB-free, HTTP, PostgreSQL and concurrency) **mock the mailer**
and do not prove delivery. Not recorded: inbox versus spam placement, and a send to a recipient other than the
developer. Render is not configured or checked.

**Brevo (documented limits; one real send and receipt observed):** 300 emails per day on the free tier, and the account may need
approval. Confirm a single Gmail sender can be verified without a domain. An unauthenticated free-mail sender fails
DMARC alignment and may be rewritten or land in spam; never use a `p=reject` sender (Yahoo, AOL). A domain with SPF,
DKIM and DMARC fixes this later by env change only. Sign-up never verifies email ownership, so a mistyped email
cannot recover.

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
- Turn flow (shared core): bounded history (`AI_HISTORY_LIMIT`) → trusted appliance
  identity (appliance row first; model scope only from USER messages; persisted in
  `session.context`) → backend hazard check (sticky; skips research) → optional research
  (cached by brand/model/error code/symptom) → KB lookup (`session.errorCode` + code-shaped
  tokens) → provider tool loop → backend outcome gate, safety and evidence guards → persist.
- The prompt adds a "User-entered intake (user-authored, unverified)" block with the session's
  `errorCode` and `symptom`; Gemini may infer the kind of appliance only as an unverified
  working assumption.
- Outcomes: `NEEDS_CLARIFICATION`, `NEEDS_MODEL_NUMBER`, `READY_FOR_CONFIRMATION` (issues a fix
  challenge), `FIXED` (only via `/confirm`), `NEEDS_PART`, `TECHNICIAN_REQUIRED`, `UNRESOLVED`.
  Safety categories: `GAS`, `FIRE_SMOKE`, `ELECTRICAL`, `REFRIGERANT`, `WATER_ELECTRICAL`,
  `UNVERIFIED_HAZARD`, `UNSAFE_REQUEST`, `UNSAFE_MODEL_INSTRUCTION`.
- Forced tool not called: when one specific tool is forced and the provider answers without
  any tool call, the adapter raises `ForcedToolNotCalledError`. On a forced
  `submit_diagnosis_outcome` round → fixed backend `NEEDS_CLARIFICATION` retry message
  (hazards still escalate). On the forced first-round parts lookup → go on to the final round;
  the backend still runs the search. A missing call when any tool was allowed is
  `AI_INVALID_RESPONSE`. An HTTP 400 from the provider is `AI_PROVIDER_REJECTED`, not the
  fallback. Live activation of the fallback is unverified.

## 7. OCR (advisory, nothing persisted)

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
- **Provider (decided 2026-12-12): Groq Vision is the primary reader when `OCR_STICKER_PROVIDER=groq`; Tesseract
  remains the fallback.** The code default is `tesseract`, where no image leaves the server. The choice is made only in
  `scanSticker()`; the route, limits and response are the same either way.
  - Vision (`sticker-vision.service.ts`, shared logic `sticker-vision.ts`): header check → JPEG (EXIF rotate, flatten,
    ≤2400 px, quality 85, no metadata) → one `createChatCompletion` call (`OCR_VISION_MODEL`, strict JSON schema,
    `OCR_VISION_TIMEOUT_MS`, no retry) → Zod → field validation → `safeField` and `stickerMessage`. A valid answer is
    final, even with both fields `NOT_FOUND`; Tesseract and its preprocessing do not run, and results are never merged.
  - Brand: `DETECTED` only for a reviewed brand, grounded in the quoted evidence and marked clear; unknown or partial →
    `UNCERTAIN`. Model: **never `DETECTED`** (at most 3 suggestions), because the evidence comes from the same model as
    the value. Ungrounded values, serial or part numbers, specifications and IP ratings are dropped.
  - Fallback to Tesseract (result unchanged), with a fixed reason: `NOT_CONFIGURED` (no key), `DAILY_LIMIT`,
    `COOLDOWN` (60 s after a 429), `IMAGE_PREPARATION`, `TIMEOUT`, `RATE_LIMIT`, `AUTH`, `REJECTED`, `SERVER`,
    `PROVIDER_ERROR` (network and other), `UNEXPECTED_OUTPUT`, `MALFORMED_JSON`, `INVALID_SCHEMA`, `INTERNAL`.
    Worst case is about the Vision timeout plus the 10 s Tesseract deadline.
  - Limits: `OCR_VISION_DAILY_LIMIT` requests per UTC day, counted in memory per process. A restart resets the count
    and the cooldown: a best-effort guard, **not** an account-wide spending limit.
  - Privacy: the photo goes to Groq. Zero Data Retention and Preview-model terms are **not confirmed**.
  - Log: one `[ocr-sticker:provider]` line per scan in every environment (provider, fallback, reason, timings, token
    counts, field statuses, daily count; never image, response, values, paths or user data). The shared client's
    provider-failure log is off for this call (`logFailures: false`), and its SDK `logLevel` is `off`.
- 200 `{ brand, modelNumber, message }`, each field `{ value, status, candidates }`:
  `DETECTED` (value set, `candidates = [value]`), `UNCERTAIN` (value null, ≤3 candidates),
  `NOT_FOUND` (null, none). `message`: retake / uncertain / partial guidance, or null.
- Tesseract engine (`sticker-scan.service.ts`): `sharp` (EXIF rotate, flatten, greyscale) → 4 variants ×
  PSM 11/3 = 8 passes; hard 10 s deadline terminates the worker (timeouts → fewer passes →
  more UNCERTAIN). Extraction (`sticker-extraction.ts`): model = token next to a model label
  (serial/part labels skipped, no character substitution); brand = literal match against the
  reviewed brand list (`findKnownBrands`, `utils/manufacturerDomains.ts`). DETECTED needs one
  distinct value with ≥4 supporting passes, ≥75% of reading passes, ≥half of all passes, both
  layouts and both binarised/plain variants.
- Real fixture results (`tests/ocr-real/fixtures`, images git-ignored): Samsung → brand
  DETECTED `Samsung`, model UNCERTAIN with `RT21M6215SG/AA` first; blur/noise → NOT_FOUND +
  retake message. `test:ocr-real` asserts only the manifest's Samsung and unreadable images.
- Timing baseline (2026-12-10, local, `85fac41`): the close-up takes about 4.2 s for 8 passes; the noise fixture hits
  the 10 s deadline after 2 passes.
- **Preprocessing:** the upload is decoded once to a greyscale working image (≤1400 px long edge, never enlarged,
  transparency flattened onto white). From it come four variants in this order: 1000 px plain, 1000 px binarised
  (threshold 110), 1400 px plain, 1400 px binarised (Lanczos3, normalised; small photos are enlarged here). Each is
  read with PSM 11, then PSM 3.
- **Worker and deadline:** one Tesseract worker per request. The 10 s deadline starts after preprocessing; every await
  races it, the worker is terminated on exit (also one that starts late), and completed passes are still used.
- **File lifecycle:** the controller unlinks the upload as soon as `scanSticker` settles, so nothing may read the file
  after that. The concurrency slot is held for the whole call.
- **EXIF and coordinates:** orientation is applied when decoding (`rotate()`). The header dimensions used for the size
  limits and `originalLongEdge` are pre-rotation, which is safe only because both are orientation-independent. Word
  boxes are in the coordinates of the rotated variant that pass read; anything mapping them back to the source must
  use the rotated dimensions, with separate X and Y factors.
- **Model parsing:** the value is the token right of a model label on the same row (skipping up to 3 filler words) or
  directly below it; a serial or part label stops the read. A model token is 4–30 characters with both letters and
  digits, and is not a specification: electrical ratings and measurements (`220-240V`, `18000BTU/H`, `10.5KG/30KG`,
  `7.6A`; amperes only with a decimal point, since `AB1234A` is a normal model), refrigerants (`R410A`) and `IP24`.
  Toll-free numbers spelled with letters (`1-800-SAMSUNG`) are rejected too; both separators are required.
  A model written as several capital words (`MONO 30 SL-I`) is joined and only ever suggested.
- **Brands:** a literal match against the known-brand list. An unknown brand is suggested (never `DETECTED`) only from
  a whole line `Brand: Name`.
- **Confidence safeguards:** passes of one photo are correlated, so any conflicting full reading forces `UNCERTAIN`; a
  shorter reading contained in a more frequent one is treated as truncation and still counts against the share;
  a field failing `safeField` validation becomes `NOT_FOUND`; fewer passes can never make `DETECTED` easier.
  Photos under 800 px only add an advisory hint.
- **Distant photos (plan and results in `PROJECT_PLAN.md` §13):** the parser also reads `MODEL NAME`,
  `ModelName` and glued `MODEL:X`. The first pass is the *locator*; if its words are small enough,
  `sticker-roi.ts` plans a crop, the upload is decoded again (≤2400 px) and 4 crop variants × 2 layouts replace the
  full-frame passes. Pipelines are never mixed; a crop that reads no word in its first two passes is abandoned and the
  locator pass restored. `scanSticker` waits for refinement to stop touching the file before it settles.
- **Lazy crop variants:** `refine` decodes the photo once and returns 4 builders; each variant is made only just before
  its two passes (the binarised one reuses the plain one of the same size). No variant is built after the deadline, after
  `release()`, or for an abandoned crop; `release()` waits for a build in progress, and a failed build frees the crop
  slot. Complete scans read the same images in the same order as the earlier eager version.
- **Locator-only results:** if the deadline passes before any crop pass completes, the locator pass (or both locator
  passes) is returned instead of nothing. One or two passes are below the 4 that `DETECTED` needs, so every reading is
  `UNCERTAIN`. Once any crop pass has completed, only crop passes are returned.
  If the 1000 px locator has fewer than 3 qualifying words, the 1400 px plain sparse pass runs early as a second
  locator; with no crop it is reused in its normal position, so that path costs no extra pass.
- **Table-label fallback** (`sticker-table.ts` + `sticker-extraction.ts`): runs only when normal OCR read no model,
  at least 3 s are left before the 10 s deadline, the crop slot is free and the image has at least 2 long horizontal
  rules. It thresholds locally, deskews 1–10°, erases long straight lines and reads the result with PSM 11 and 3.
  Passes are marked `tableFallback`: they never vote with normal passes, and everything taken from them is
  `UNCERTAIN`.
  - Model: single tokens beside a model label, including `Indoor` / `Outdoor` sub-rows and a bracketed suffix
    (`AB-123(04)`).
  - **Tilt:** deskewing leaves perspective tilt (about 7° on the Dawlance photo, almost a full row between a label
    and its value). The row slope is measured from adjacent word pairs (median; needs 5; ≤ 0.2) and removed from the
    word boxes before pairing. Row tolerance is unchanged. Normal passes are not levelled.
  - **Model names** (`Coolmax Inverter 30`): 1–3 Capitalised or upper-case words then a short number, on a model
    label's row, with no lower-case, specification or description word. The same words must be read by **both**
    fallback passes (only one needs the label). Returned upper-cased.
  - Brand: when normal OCR read none, a known brand read by both fallback passes is suggested.
- **Diagnostics:** `sticker-diagnostics.ts` logs one `[ocr-sticker:scan]` line per scan in development only (counts,
  statuses, timing, known-brand keys; no OCR text). Kept for troubleshooting; never written in production or test.
- **Known failure patterns** (accepted; OCR will not read every sticker):
  - Table labels are sensitive to angle, crop and scale: the Dawlance model is read from the original photo but not
    from rotated, padded or rescaled copies. The model label or one of the two matching reads is simply missed.
  - Character misreads are never corrected, so a suggestion can be wrong (the TCL cassette fixture offers three wrong
    ones, TCL split a wrong one before the right one). The app asks the user to pick only an exact match.
  - Model names in lower case, without digits, with more than three words, wrapped over two lines, or in tables that
    normal OCR partly reads as a model (so the fallback never runs) are not recovered.
  - A stray known-brand string can give a wrong brand suggestion (`GE` on a Kenwood label).
  - Very small or distant text, glare and blur fail because of the input, not the parser.
- **Phone QA (2026-12-11, user-reported, initial and not comprehensive):** TCL stickers were inconsistent (some scans
  read brand and model, some only the brand). Of three Dawlance scans, one read brand and model correctly, one only the
  brand and one nothing.
- **Final validation (2026-12-11, local):** 77 images made from only 7 real stickers (Samsung, TCL ×3, Dawlance,
  Kenwood ×2; all but Samsung are air conditioners) and 2 unreadable images. Complete scans: brand read on 52 of 73
  readable images, the right model offered first on 11 and anywhere on 14; 18 offered only wrong model suggestions;
  wrong brand suggestions on 3; **no wrong `DETECTED`**. The lazy-crop change was identical to `927e0c2` on 77 / 77; the
  toll-free rejection changed one result (removed `1-800-SAMSUNG`). Representative of little beyond these labels.
- **Render (measured on the old deploy `927e0c2`, 2026-12-11):** the Free instance is limited to 0.15 CPU and 512 MB. A
  local scan needs about 1.6 CPU-seconds for the first pass and 5.6 for a whole scan (medians). On Render the 9
  fixtures (app-style JPEG, sequential) all returned 200 in 12.4–14.5 s (avg 13.6 s), i.e. at the 10 s deadline: 3
  correct (incl. 2 unreadable), 1 partial, 5 not found, 0 wrong, nothing `DETECTED`; peak memory about 250 MB. The pending
  change has not been measured on Render.
- **Why results vary:** brand and model are extracted independently. A brand only has to match the known-brand list (or
  a `Brand: Name` line), while a model must be read character for character, tied to a model label and pass the
  specification checks. So a scan can return both, only the brand (usually the model or its label was not read well
  enough to accept) or neither. Sticker layout, image quality, angle, distance, glare and blur all change what
  Tesseract reads; the cause of each phone result above was not investigated.
- **Why extraction is conservative:** a wrong model is worse than a missing one. A blank field is obvious and the user
  fills it in; a plausible wrong model can be accepted unnoticed and then steer the diagnosis and any part suggestions
  towards a different appliance. Hence the strict `DETECTED` rule, no character substitution, rejection of
  specifications, and `UNCERTAIN` values offered only as suggestions the user must choose.
- **Manual entry is a deliberate part of the design, not a temporary workaround:** stickers and photos vary too much
  for any local OCR to guarantee a read, and the user can check the sticker directly. It uses the same intake form and
  `POST /diagnosis`, with nothing from OCR required; the model is optional, so a brand-only scan is an acceptable
  result.
- **Decided, do not reopen without a request (2026-12-11):** OCR development is complete. No manufacturer-specific
  regexes or exceptions (they do not generalise and add wrong matches elsewhere), no extra preprocessing passes
  (CPU, memory and deadline), no second local OCR engine (Groq Vision, §7.2 above, was approved later), and no relaxing of the `DETECTED` rule to gain recall.
- **Step 3 findings (2026-12-10, internet-sourced, derived and synthetic images only; no camera photo validated):**
  - Cropping is not reliably better: of five cropping cases, one improved, two got worse, two did not change.
  - The 5th–95th percentile position trim dropped the outermost word on each side once there were more than 20 words,
    which cut the model row from a real sticker. **It is removed (2026-12-10, `1840791`); only the height filter
    (>3× median) remains. Do not reintroduce a rank-based position trim.** That image now reads the correct model as
    `DETECTED`; the other 30 evaluation images gave the same outcome as before. The larger crop makes it about 15–25%
    slower (one of 10 runs hit the deadline, still `DETECTED`), and one pass adds a wrong `UNCERTAIN` brand `GE`.
    With no position filter, a stray high-confidence word far from the sticker now widens the crop (not seen to cause
    harm in this set).
  - Three to five junk words are enough to trigger a bad crop; a minimum of 6 avoided both harmful cases seen.
  - A crop edge can truncate a model number and make several passes agree on the truncated value. Only the
    plain-and-binarised requirement stopped one such `DETECTED`. Agreement between passes does not protect against an
    error that every pass shares.
  - Very distant text fails because of size, not preprocessing or page mode.
  - On small internet images the limiting factors are OCR reading the label and value together, and the brand list
    (then without TCL, Kenwood or Dawlance), more than resolution. Models with parentheses or spaces could not be
    parsed then; see the table fallback above for what is read now.
- **One crop at a time:** refinement is the memory peak (two cropping scans reached ~600 MB). A process-wide slot in
  `sticker-scan.service.ts` is claimed without waiting, only once a crop is worthwhile and before the photo is decoded
  again. A refused scan reads the full frame (so it can get a weaker result than it would alone). The slot is freed at
  once if refinement yields nothing or throws, otherwise by `release()`, because the crop buffers live through OCR.
  Any caller of `refine` must call `release()`. Local server peak with two scans: 470–489 MB RSS on Windows; Render peaked at about 250 MB with sequential scans
  (2026-12-11).
- **Running the server without `.env`:** `dotenv/config` reads `.env` from the working directory only, so starting
  `src/server.ts` from another directory with dummy env values (unreachable `DATABASE_URL`) exercises OCR over HTTP
  with no database.
- **Measuring lesson:** on this laptop sustained OCR on battery throttles the CPU about 3×, enough to hit the 10 s
  deadline; pause between runs and check pass counts. A script calling `Tesseract.createWorker` without `cachePath`
  writes `eng.traineddata` into the working directory.
- Decisions that outlast that work (2026-12-10): stay on local Tesseract with an unchanged API (superseded
  2026-12-12 for the primary reader only, see Provider above; the API is still unchanged); Tesseract confidence
  never establishes that a value is correct; better recall must not relax the DETECTED rule.
- Client upload note: in Expo SDK 58 the global `fetch` on iOS/Android is `expo/fetch`, which
  rejects React Native `{ uri, name, type }` FormData parts before sending; the app appends an
  `expo-file-system` `File` (or a `bytes()` part) instead. curl/HTTP clients are unaffected.
- The client re-encodes photos to JPEG (≤2400 px, quality 0.85) before upload, prefills only
  DETECTED values, offers UNCERTAIN candidates as tappable suggestions, and submits through
  `POST /diagnosis`; no OCR metadata reaches diagnosis.

## 8. Data model (12 models, 10 migrations — 10 applied)

```
User 1─* Appliance 1─*o DiagnosisSession *o─1 ErrorCode *─* RepairStep (ErrorCodeRepairStep)
User 1─* DiagnosisSession 1─* Message;  User 1─* RefreshToken;  KnowledgeSource 1─* ErrorCode/RepairStep
User 1─* PasswordResetCode
User 1─* AiResponseReport *─1 DiagnosisSession;  Message 1─o AiResponseReport (assistant reply; optional user message)
```

- `PasswordResetCode`: `codeHash`, `expiresAt`, `attempts`, `usedAt` (succeeded **or** superseded), `createdAt`;
  Cascade from `User`; index `(userId, createdAt)`.

- `AiResponseReport`: a user's report against one exact assistant reply, kept for review. Names, emails and message
  text are never copied; they are read through relations. Fields: `id` (UUID v7), `userId` (reporter, always the session
  owner), `sessionId`, `messageId` (the reported ASSISTANT message), `userMessageId` (nullable, the USER message it
  answered), `reason` `ReportReason` (`UNSAFE_ADVICE`, `WRONG_FOR_APPLIANCE`, `NOT_HELPFUL`, `OTHER`), `comment`
  (nullable text), `status` `ReportStatus` (`PENDING` default, `IN_REVIEW`, `RESOLVED`, `DISMISSED`), `createdAt`,
  `updatedAt`. Cascade delete/update from `User`, `DiagnosisSession` and `Message`. Unique `(messageId)` (one report per
  reply). `Message` gains unique `(id, sessionId)`, the target of the composite FKs `(messageId, sessionId)` and
  `(userMessageId, sessionId)`, which force both messages into the report's session. Indexes: `(status, createdAt)`,
  `userId`, `sessionId`, `userMessageId`. A hand-written SQL CHECK `AiResponseReport_comment_only_other_check`
  (`"reason" = 'OTHER' OR "comment" IS NULL`) is not expressible in Prisma. The service (`reportMessage`) verifies
  message roles and ownership; Zod caps the comment.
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
  `remove_appliance_category`, `add_password_reset_code`, `20261220120000_ai_response_report` and `20261221090000_add_admin`.
- Applied state (2026-12-21): `fixit-test` and `fixit-development-preserved` each have all 10 applied, 0 pending
  (`ai_response_report` applied to both on 2026-12-20, a backup snapshot/branch of development taken first; `add_admin`
  applied to both on 2026-12-21, `Admin` table and unique `Admin_email_key` verified in both). The
  2026-12-08 development apply had no pre-migration Neon snapshot.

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
| Admin API | `ADMIN_JWT_SECRET` (≥32, optional; must differ from `JWT_ACCESS_SECRET`; unset → every `/admin` route 503 `ADMIN_UNAVAILABLE`), `ADMIN_ACCESS_TOKEN_TTL_SECONDS` 1800. `ADMIN_BOOTSTRAP_EMAIL` / `ADMIN_BOOTSTRAP_PASSWORD` are read only by `npm run admin:create` (not in the env schema) |
| Password reset | `PASSWORD_RESET_HMAC_SECRET` (≥32; required in production; must differ from `JWT_ACCESS_SECRET`; unset → 503), `PASSWORD_RESET_CODE_TTL_MINUTES` 15, `PASSWORD_RESET_MAX_ATTEMPTS` 5, `PASSWORD_RESET_RESEND_COOLDOWN_SECONDS` 60, `PASSWORD_RESET_MAX_PER_HOUR` 5, `PASSWORD_RESET_MIN_RESPONSE_MS` 1500 |
| Mail | `MAIL_PROVIDER` none \| console \| brevo (default none; production requires brevo), `MAIL_TIMEOUT_MS` 5000 (1000–10000), `BREVO_API_KEY` and `BREVO_SENDER_EMAIL` (required when brevo), `BREVO_SENDER_NAME` `Fixit` |
| Rate limits | `RATE_LIMIT_ENABLED` true, `RATE_LIMIT_WINDOW_MS` 60000, `RATE_LIMIT_AUTH_MAX` 30, `RATE_LIMIT_MESSAGE_MAX` 60, `TRUST_PROXY_HOPS` 0 (0–5, digits only; verified Render value unknown) |
| Diagnosis AI | `AI_PROVIDER` `gemini` (default) \| `openai` (no fallback between providers), `AI_MAX_TOOL_ROUNDS` 2 (1–5), `AI_MAX_TOOL_CALLS` 3 (1–10), `AI_HISTORY_LIMIT` 12 (1–50), `SAFETY_FOLLOW_UP_USER_TURNS` 6 (never fewer than 6). The older `GEMINI_MAX_TOOL_ROUNDS`, `GEMINI_MAX_TOOL_CALLS`, `GEMINI_HISTORY_LIMIT` apply when the `AI_*` name is unset or empty |
| Gemini | `GOOGLE_API_KEY` (required in production when `AI_PROVIDER=gemini`), `GEMINI_MODEL` (locked), `GEMINI_TIMEOUT_MS` 30000, `GEMINI_MAX_OUTPUT_TOKENS` 3000, `GEMINI_THINKING_LEVEL` minimal |
| OpenAI | Read only when `AI_PROVIDER=openai`: `OPENAI_API_KEY` (required in production), `OPENAI_MODEL` (required, no default), `OPENAI_TIMEOUT_MS` 30000, `OPENAI_MAX_OUTPUT_TOKENS` 3000 (256–32768; includes reasoning tokens) |
| Diagnosis | `FIX_CONFIRMATION_TTL_SECONDS` 600, `ALLOW_UNREVIEWED_KNOWLEDGE` false (startup failure in production) |
| Optional Groq | `GROQ_API_KEY` (required in production only when a Groq research or parts provider is enabled; Vision OCR without it falls back to Tesseract), `GROQ_MODEL` `openai/gpt-oss-20b`, `GROQ_TIMEOUT_MS` and `GROQ_MAX_RETRIES` (no current effect: parts, research and Vision set their own timeout and do not retry; other `GROQ_*` bounds are legacy, validated but unused) |
| Research / parts | `RESEARCH_PROVIDER` (off by default) + `RESEARCH_*` allowlists/bounds; `PARTS_PROVIDER` none \| groq_browser, `PARTS_ALLOWED_DOMAINS` (`VERIFIED` label only), `PARTS_MAX_RESULTS`, `PARTS_TIMEOUT_MS` |
| OCR | `OCR_STICKER_ENABLED` true, `OCR_STICKER_PROVIDER` tesseract \| groq (default tesseract), `OCR_VISION_MODEL` `qwen/qwen3.8-27b` (only value), `OCR_VISION_TIMEOUT_MS` 8000, `OCR_VISION_DAILY_LIMIT` 200; `groq` uses `GROQ_API_KEY` |

Test-only (`.env.test`, git-ignored): `TEST_DATABASE_URL`, `TEST_DIRECT_URL`, `RUN_DB_TESTS=1`;
the DB runner fails closed unless both hosts match the exact `fixit-test` allowlist.

Databases are separate Neon projects: `fixit-development-preserved` (development;
**production-bound — never reset, migrate, reseed or run destructive SQL without explicit
approval**, see `CURRENT_STATUS.md`), `fixit-test` (isolated DB tests), production (never
touched by tooling).

## 9a. Admin API (dashboard backend, added 2026-12-21; code uncommitted and undeployed, migration applied)

Serves the separate Vercel dashboard for reviewing `AiResponseReport` rows. Independent of the mobile-user auth.

- **State (2026-12-21):** `add_admin` is applied to `fixit-test` and `fixit-development-preserved`. The first admin exists on
  development only. `ADMIN_JWT_SECRET` is set locally and on the Render service `fixit`. The Vercel dashboard origin is
  **not yet** in Render's `CORS_ALLOWED_ORIGINS` (the dashboard frontend is not built or deployed). The `Admin` table has no
  username/display-name field (email only).

- **Model:** `Admin` (`id`, unique lowercase `email`, bcrypt `passwordHash`, `tokenVersion`, timestamps), migration
  `20261221090000_add_admin`. Deliberately not a `User.role`. No registration endpoint exists.
- **Tokens:** HS256 JWT, `ADMIN_JWT_SECRET`, audience `fixit-admin`, `type: admin-access`, claim `tv` = tokenVersion,
  30 min default. `services/adminToken.service.ts`. Mobile tokens (other secret, audience `fixit-app`) never validate here
  and the reverse. Sent as `Authorization: Bearer`; no cookies, so CORS needs only the dashboard origin in
  `CORS_ALLOWED_ORIGINS` (`PATCH` is already allowed). The dashboard keeps the token in `sessionStorage` (survives refresh, cleared with the tab).
- **Middleware** `requireAdmin`: verifies the token, loads the `Admin` row (one PK lookup), rejects a deleted admin or
  `tv !== tokenVersion`. Logout increments `tokenVersion` (revokes all of that admin's tokens). No refresh tokens: after
  expiry the admin logs in again.
- **Login:** unknown email costs the same bcrypt work as a wrong password (dummy hash); both give 401
  `INVALID_CREDENTIALS`. Rate limits: `admin-login` (max 10 per window, per IP) and `admin` (2× `RATE_LIMIT_AUTH_MAX`).
- **Routes** (all `{success, data}`; all but login need the admin token):
  `POST /admin/auth/login {email,password}` → `{admin, accessToken, expiresInSeconds}`; `POST /admin/auth/logout`;
  `GET /admin/auth/me`; `GET /admin/reports?page&limit(≤100)&status&reason&q&sort=newest|oldest` → `{items,page,limit,
  total,totalPages}` (item: id, createdAt, updatedAt, status, reason, sessionId, messageId, user{id,email,username});
  `q` = exact UUID of report / session / message, else case-insensitive substring of reporter email or username;
  `GET /admin/reports/:id` → summary fields + `comment`, `aiMessage`, `userMessage|null`, `session{status, verdict,
  symptom, errorCode, appliance{brand, modelNumber}|null}`; `PATCH /admin/reports/:id/status {status}` (strict body,
  updates only `status`). Missing report → 404 `REPORT_NOT_FOUND`.
- **Provisioning:** `npm run admin:create` (`src/scripts/create-admin.ts`) reads `ADMIN_BOOTSTRAP_EMAIL` and
  `ADMIN_BOOTSTRAP_PASSWORD` (12–72 chars), refuses if any admin exists, never prints the password or hash. It has
  already been run once, on development only; do not rerun it. For any future admin, supply the variables for that one
  command, with explicit approval, then remove them.
- **Tests (DB-free, Prisma mocked):** `tests/http/admin.routes.test.ts`, `admin.unavailable.test.ts`,
  `tests/docs/admin.openapi.test.ts`, admin cases in `tests/config/env.test.ts`.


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
`localhost`. On the Android emulator, `adb reverse tcp:3000 tcp:3000` with
`EXPO_PUBLIC_API_URL=http://127.0.0.1:3000` also works.

**Hosted API (Render) from the Expo app:**
- `src/lib/api.ts` reads `process.env.EXPO_PUBLIC_API_URL` (trimmed, trailing `/` removed). Expo
  inlines `EXPO_PUBLIC_*` values into the JS bundle **at build time**, so a built APK keeps the URL
  it was built with; changing it means a new build.
- EAS cloud builds do **not** use the developer's local `.env`: it is gitignored and not uploaded.
  The value must come from the EAS environment for that profile (EAS environment variables or the
  profile's `env` in `eas.json`).
- The QA build's EAS environment must set `EXPO_PUBLIC_API_URL` to the Render service's **HTTPS**
  root URL (no path, no trailing slash needed). Never put backend secrets in `EXPO_PUBLIC_*`
  variables: they are readable in the app bundle.
- Native clients send no `Origin`, so CORS does not block the app; `CORS_ALLOWED_ORIGINS` only
  matters for browsers.
- Status of the Render QA deployment and EAS QA build: `CURRENT_STATUS.md` §3.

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
- Provider-independent tools: each is defined once (`services/ai/tools/`), Fixit validates and
  runs it, and `services/ai/providers/` adapters only translate formats (they never run tools,
  read identity or drop schema keywords). Gemini is the default; OpenAI is selectable but not
  approved for production traffic (live evaluation and privacy review pending). No automatic
  fallback; one call per round. An adapter's schema check also rejects a `type` that is not a single
  string, an `additionalProperties` other than `false` and a nullable `null` branch holding more than
  its `type`; both adapters do.
- OpenAI adapter: strict function calling; optional properties are sent as required and nullable, and
  `null` is removed at exactly those paths before Zod. Stateless (`store: false`, output items
  replayed). The SDK's retry is off; the adapter retries only 500/503/504, at most 2 times under one
  `OPENAI_TIMEOUT_MS` deadline. `include` is not sent: OpenAI returns reasoning `encrypted_content`
  by default when `store` is `false` (docs checked 2026-12-22; no live call). Running out of output
  tokens before a complete tool call fails the turn (502), with no retry. OpenAI suggests reserving
  25,000 tokens when first trying a reasoning model.
- Sticker OCR (approved 2026-12-12): Groq Vision is the primary reader when enabled, Tesseract is the fallback
  (§7.2). No result merging, and a Vision model number is never `DETECTED`.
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
- Parts lookup bounds and logs (2026-12-22): one Groq attempt of `PARTS_TIMEOUT_MS`; `GROQ_MAX_RETRIES` does not
  apply, so a transient 5xx is not retried (SDK retries would also retry 429 and sleep past the deadline). Our timer
  raises `GroqTimeoutError` (504 `AI_TIMEOUT`), decided by the aborted signal, never by the error name, and no timeout
  is retried. `parts.search` logs `elapsedMs`, `timeoutMs`, `timedOut`, `toolsExecuted`, `parseFailures`, the raw and
  survivor counts, and up to 50 rejected hosts per stage with counts (URL: per raw result; relevance: per
  distinct page). `groq.provider_failure` carries the three timing fields. A failed lookup logs no `parts.search`.
  By default it omits the provider's free text (`omitProviderText`): no message or failed generation, type and code only
  when they are fixed identifiers, request id only from the response headers. The SDK's own timer is set 1 s behind
  ours, so a limit above its 60 s default is still reported as our timeout.
- Safety block log (2026-12-23): when model-side text makes the backend replace a turn, `ai.safety_block` logs one
  line per category with `field` (the field whose addition first produces it, since the detector carries subjects
  across texts) and `category` only, never the text or user content. User-reported hazards are not logged.
- Empty search wording (2026-12-23): the note to the user and to Gemini calls it a web search and says an empty result
  does not show the part is unavailable or incompatible. After a search with no listings, `withoutPartsAbsence` removes
  model claims that cite a database or say the part is not found, sold or compatible; hedged and advice sentences
  stay, as does safety or technician advice that shares a sentence with a claim. English patterns only, and only on the turn that searched.
- Sources (2026-12-23): the search is not restricted to any site (no `include_domains`) and any public HTTPS URL
  may be listed if it passes the relevance rule below. `PARTS_ALLOWED_DOMAINS` now only decides who can earn `VERIFIED`.
  Research keeps its own allowlists. `parts.search` logs `urlSurvivors` and `urlRejected` (formerly `allowlist…`).
- Listing rules (`parts.service.ts`): one listing per URL, keeping the richer page text. `VERIFIED` needs a listed source and the
  exact model, the part and compatibility wording in the same line or sentence; questions and "check / if /
  make sure" wording do not count.
- Relevance (2026-12-23): a listing is shown only with the exact part number, or every word of the part name in one
  line or sentence. For display, plurals count, as do fan/blower, indoor/evaporator/IDU and outdoor/condenser/ODU, and
  filler words ("assembly", "genuine", "replacement") are not required; `VERIFIED` still needs the requested words.
  A title naming only the other unit (outdoor for indoor) is dropped unless it has the exact part number. The appliance
  model alone is not enough, so a model catalogue that does not name the part is dropped.
- Broad names (2026-12-23): `lookupParts` searches the one stored suspected component that ends in the requested name
  ("fan motor" → "evaporator fan motor"); with none or several, the requested name is kept.
- Seller country (2026-12-24, `parts-location.ts`): a country the user names ("Pakistani websites", "in Pakistan") is
  added to the query, kept in `context.partsCountry` and lifted by "any country". It never hides a listing. Every
  result is judged, then likely local sellers (ccTLD or `/pk` path, else country or currency in the text) are ranked
  first and `PARTS_MAX_RESULTS` applies. `sellerSignal` is a hint: location and delivery are never confirmed, and it
  is separate from compatibility. "search Pakistani websites" repeats `context.lastSearchedPart` for the trusted
  model. Model claims of having no access to sites or stores are removed. `parts.search` logs hosts as `kept`,
  `localSignal`, `excludedByLimit`, `relevanceRejected` and `otherUnitRejected`. English phrases, listed countries only.
- Country fallback (2026-12-25): when fewer than 3 local part listings survive (one per URL, with a `sellerSignal`,
  and a title naming the part or a page with the exact part number), one more search runs as brand, appliance type,
  part, "spare part", country, without the model number. Both searches' pages are judged together against the trusted
  model, so compatibility rules are unchanged. The appliance type comes only from the user's words
  (`applianceSearchWords`) and is omitted when unnamed. Each search has its own `PARTS_TIMEOUT_MS`; a failed fallback
  keeps the first results. `parts.search` logs `localPartListings` and `fallback`: `not_needed`, `succeeded` (the
  search ran, whatever it found), `failed` or `skipped_rate_limit`.
- Fallback and Groq's token limit (2026-12-25): a live fallback was rejected with a `tokens` 429 about 154 ms after a
  9.5 s first search. The fallback is now skipped when the first response's `x-ratelimit-remaining-tokens` is below the
  fallback's own `max_completion_tokens` (900). No wait, retry or cooldown. **Mitigation only, not checked live:** it
  is not known whether that header includes `browser_search` tool usage, so the fallback can still be sent and get a
  429, which keeps the first results. Nor is it known whether a fallback that runs finds Pakistani part listings.
- Drain wording (2026-12-25): sellers list washing-machine drain hoses as "drain pipe" (seen on Daraz, which Fixit
  did not show). For a requested drain component the two words count as one only where the page says "washing machine
  drain pipe/hose" or "drain pipe/hose for ... washing machine", so sink, waste and AC drain pipes stay out. When the
  country search knows it is a washing machine, the query asks for "drain hose or drain pipe". No extra search.
  Universal listings stay `POSSIBLE_MATCH` at most. **Not checked live:** Groq may still not find these listings, which
  no filter change can fix. Listings worded another way ("Drain Pipe - Washing Machine") are still not shown.
- Daraz first (2026-12-25, user decision; it replaces "no Daraz hardcoding"): for `PK` the `primary` search is
  `buildMarketplaceQuery` (brand, appliance type, part, "Daraz daraz.pk Pakistan", no model), and the `fallback` search
  is the ordinary model query for other sellers. It runs whatever the first found, unless the token skip applies, so it
  costs more tokens and time. `daraz.pk` listings rank first; compatibility rules are unchanged. `browser_search` has no
  documented domain filter (Groq documents one for Compound models only), so Daraz results are not guaranteed. Other
  countries are unchanged. **Not checked live.**
- One `parts.lookup_attempt` line per provider search (`primary`, `fallback`): outcome, elapsed time, and either our
  error code or the tool count, result count and `remainingTokens`. No query or page text.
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
- Parts under a safety response (2026-12-23): an explicit (or resumed pending) request still searches during a
  current or sticky hazard, with no AI call and only for an unrestricted part, and keeps the listings when an
  unsafe model draft is discarded. The safety message and verdict are unchanged; parts notes and citations follow
  it. Listings are dropped if their provider note or reason is itself unsafe. The app shows parts beside safety.
- Never access production; DB tests only on `fixit-test` with the guard. Never print secrets,
  keys or full DB URLs. Never read `.env`.
- Do not weaken Zod validation, knowledge approval, exact model scope, `USER_SAFE` filtering,
  no-partial-sequence rules, ownership checks, forced final tool choice, `requestId` /
  initial-reply idempotency, or provider-outside-transaction rules.
- Never stage, commit, push, migrate, seed or call live providers without explicit approval.

## 13. Remaining backend work and known gaps

1. **Safety-gate over-escalation (open):** two ordinary emulator test messages (kettle
   cut-out, fridge frost) got the generic technician escalation — possibly over-cautious; not
   investigated.
2. Cross-process duplicate first-reply provider calls are possible (only one persists) — §6.2.
3. Microwave/safety context reads only recent turns (targeted fix needed).
4. Real-knowledge `/confirm` end to end untested (`fixit-test` has no approved knowledge).
5. Gemini fallback live activation unverified; `groq_browser` research externally unverified
   (parts: live and device checks, §12); production knowledge promotion not done.
6. Operational: in-memory per-process rate limits and OCR concurrency cap; no SSE; no email verification or lockout;
   password reset has pre-production tasks (§5.1); malformed JSON answers
   500 rather than 400 (only its type is logged); `sharp` not yet run on Linux; Tesseract language data fetched from
   jsDelivr on first use; seed host allowlist names an old Neon project.
7. Database tests do not cover `DELETE /diagnosis/:id`, the `GET /diagnosis` `applianceId` filter or `sort=updated`,
   or `updatedAt` stamping on turn updates (pinned structurally only). Session-delete concurrency: §14.2.
8. Groq Vision sticker OCR (§7.2): automated tests use mocked responses. The user tested it on a physical device
   against the Render deploy of `70df4d1` (user-reported 2026-12-14; results not recorded). QA testing on a preview
   APK is pending; accuracy on real phone photos is unmeasured; data-retention and Preview-model terms unconfirmed.
9. Groq timeout recognition and the parts and research error-log leaks were fixed on 2026-12-22 (§12; mocked tests with
   the real SDK error classes, not observed live). Provider text is omitted by default; only an explicit
   `omitProviderText: false` logs it (no caller does). Sticker Vision logs only status and code (`logFailures: false`).
10. **AI response reports (not built; design approved 2026-12-18).** The chat's Report action (`chat-combined.html`)
   and the web admin dashboard (`mockups/home-blue/admin-reports.html`, vault `Approved Design File Names.md` §13)
   have no backend. Checked against `schema.prisma` on 2026-12-18:
   - **Exists:** `User.id / username / email`; `DiagnosisSession.id / errorCode / status / verdict / createdAt`;
     `Appliance.brand / modelNumber`; `Message.id / role / content / createdAt / clientRequestId`.
   - **Derivable:** the original user message of a reported ASSISTANT reply is the USER `Message` in the same session
     with the same `clientRequestId`. For the first reply (`/initial-reply`), the reply's `clientRequestId` is the intake
     message's `id` (§6). The reporter is the session owner.
   - **Missing:** a report model, e.g. `AiResponseReport { id uuid(7), messageId → Message (ASSISTANT, unique),
     userMessageId? → Message, reporterId → User, reason ReportReason, details String? (OTHER only, length-capped),
     status ReportStatus @default(PENDING), createdAt, updatedAt }`, with `ReportReason { UNSAFE_ADVICE,
     WRONG_FOR_APPLIANCE, NOT_HELPFUL, OTHER }` and `ReportStatus { PENDING, IN_REVIEW, RESOLVED, DISMISSED }`; a
     migration; an owner-only `POST` report endpoint; admin list / detail / status endpoints; and admin access (no
     role or admin login exists).
   - **Open decisions:** messages cascade when a user deletes a chat, which would delete the report too (keep copies
     of the two texts or not: a privacy choice); who changed a status; where the dashboard is hosted.
   Nothing here is authorised yet: model, migration and endpoints each need approval (migrations: §12 and
   `CLAUDE.md` §8).

## 14. Technical history, decisions and lessons

Dated records. Current state is in the root `CURRENT_STATUS.md`.

### 14.1 Milestones and test evidence

| Date | Milestone | Evidence |
| --- | --- | --- |
| 2026-11-29 | Category removal; sticker OCR; diagnosis starts as a chat (`5a12e03`) | live intake → `/initial-reply` → `/messages` on the Android emulator |
| 2026-11-30 | Appliance delete with full history (`0f6d864`) | `test:db` 59/59 on `fixit-test` (incl. initial-reply and appliance delete); API; emulator |
| 2026-12-02 | `GET /diagnosis` `applianceId` and `sort` (`9a6bda4`) | DB-free checks |
| 2026-12-03 | Diagnosis chat redesign and voice (`22643eb`, which also added the `flow-docs/` ignore and `app.json` entries) | DB-free checks; Android export |
| 2026-12-07 | Auto-completion, session deletion, parts search (`0b9e9ad`, `281fa1c`, committed 2026-12-08) | DB-free (2,178/2,178 backend); Android export; live and Android checks for parts |
| 2026-12-08 | Password reset phase 1 and its migration (`6bd199d`) | DB-free 2,247/2,247; `test:db` 72/72 in 5 files on `fixit-test`, one run; none against development |
| 2026-12-08 | Password reset phase 2: verify endpoint, reset/resend deadlock fix, concurrency tests (uncommitted at this date) | DB-free 2,288/2,288; `test:db` 91/91 in 6 files on `fixit-test` (§5.1) |
| 2026-12-08 | Forgot Password app screens (uncommitted at this date) | Vitest 186/186, `tsc`, lint, Android export; user-reported device test of all cases |
| 2026-12-09 | Auth concurrency hardening: change-password lock, re-read and code invalidation; login and refresh `FOR SHARE` (committed `21e38db`) | focused 16/16; DB-free 2,304/2,304; build passed; `test:db` 116/116 in 7 files on `fixit-test` (§5.1) |
| 2026-12-12 | Groq Vision POC, then primary sticker OCR with Tesseract fallback (uncommitted at this date) | POC on 9 small web images: brand 7/7, model 7/7 exact, median 1.05 s locally. Integration: DB-free 2,729/2,729 with mocked Groq; typechecks, build, real OCR 3/3 passed |
| 2026-12-14 | Groq Vision sticker OCR on a physical device against Render (`70df4d1`) | user-reported; individual results not recorded |

### 14.2 Diagnosis session deletion (2026-12-07)

- `deleteSession` in the diagnosis service, controller and route (limiter `diagnosis-write`); no migration. The HTTP
  tests cover the controller. OpenAPI lists 9 diagnosis operations; the SetNull wording was corrected in
  `DATABASE_DESIGN.md`. Not run: device, manual API calls, live Gemini, a database test.
- Independent Opus review (user-reported): **"Approved with concerns"**, meaning the concurrency items below, chiefly
  the possible `deleteSession` / `deleteAppliance` deadlock. Open; do not "fix" without approval.
- Reasoned from code under READ COMMITTED, **not proven at runtime**. Turn writers update the session row before any
  `message.create`, so a delete leaves no orphan messages. But:
  - A session delete racing the delete of its appliance can deadlock (appliance delete removes messages before it
    locks the sessions). PostgreSQL would abort one transaction → likely 500, rolled back, retry works.
  - A writer that loses to a delete returns 409, not 404 (turn path `SESSION_CLOSED`, because
    `latest?.status !== OPEN` on a null row; `/confirm` `INVALID_FIX_CONFIRMATION`; `/complete` `SESSION_CLOSED`).
  - The Gemini call runs before the transaction, so a delete during a turn wastes that provider call.
  - `/initial-reply` shares an in-process in-flight promise per session; a delete mid-flight just fails it as above.

### 14.3 Diagnosis auto-completion (2026-12-04)

- A clear user statement (`classifyResolution`) issues the single-use challenge whatever Gemini answers; safety
  restrictions and a technician escalation win. `progress.resolution` makes the app auto-submit to `/confirm`; any
  other challenge shows a card. `TECHNICIAN_REQUIRED` gets no challenge. `NEEDS_PART` and `UNRESOLVED` may complete.
  Reopened chats and the first reply only offer, never auto-confirm.
- "Runs / works fine" and "back to normal" need a whole-appliance subject (`WHOLE_APPLIANCE` in `orchestrator.ts`;
  other subjects, e.g. "the temperature", do not auto-confirm).
- Left on purpose: "I checked the compressor and it runs fine" is still EXPLICIT (ambiguous pronoun). Older quirk:
  "It is back to normal" reads as a step failure ("it is back"); "It's …" confirms.

### 14.4 Parts search review and limits (2026-12-07; behaviour in §12)

- Opus review items M1–M3, R1, R2, R4 and R5 of Phase A were applied; R3 and R6 were not. Report:
  `C:\Users\Sonic\.claude\plans\pasted-content-id-2deb-invest-piped-sutton-of-b66f70c7-21ed-49f1-98b8-1c16ac62f806.md`
- Besides the Samsung check in §12, an LG WM3400CW diagnosis on Android escalated to `TECHNICIAN_REQUIRED`
  (electrical work): a passed safety case, not proof of normal flows (user-reported).
- Untested: most cue and exclusion words, page-wide negation, longer-over-shorter duplicate text, plural names.
- English wording rules: a fit statement split across lines, or a plural part name, is under-claimed; other
  "found it" phrasings may pass; a "does not fit" anywhere on a page still gives `UNKNOWN`.
- Groq did not apply `include_domains` and returned no search-result text. (The second Groq call per lookup noted here
  was removed on 2026-12-22, §12.)
- In one live check (L1) an explicit request still got "a few safe checks are needed" with a troubleshooting
  question and no technician note.
- "How do I replace it?" after an unflagged restricted request reaches Gemini. A forced call with no known part makes
  Gemini supply one; Gemini's `component` is searched even if the user named another.

### 14.5 Gemini availability (observed 2026-12-07)

`gemini-3.5-flash-lite` intermittently returned high-demand 503s; manual retries succeeded. Code review found no
request storm, application retry or unintended duplicate call. Google-side model capacity is the leading,
unconfirmed explanation. Mitigation (2026-12-18): the Gemini adapter (then `provider.ts`, now `providers/gemini.ts`) lets the SDK retry only 500/503/504 (at most 2
retries, 1 s → 4 s backoff, never 429) under one shared `AbortSignal.timeout(GEMINI_TIMEOUT_MS)` deadline per round.
Not done: a fallback model (needs separate approval; `GEMINI_MODEL` is locked).

### 14.6 Password reset, database and tooling lessons (2026-12-08)

- The first build limited forgot-password to 10 per IP and 5 per email per 60 s; corrected to the §5.1 values.
  Approved plan with the original numbers:
  `C:\Users\Sonic\.claude\plans\read-the-codebase-and-logical-honey-of-b776c97b-ea6c-463c-8846-c6370b8e6f3c.md`
- `tests/setup-env.ts` stops the DB-free test process reading `.env`.
- Compare lock order across **all** transactions on the same rows: a fake database that serialises transactions
  cannot show a deadlock. To prove one on PostgreSQL, pause a real transaction, confirm the other waits in
  `pg_stat_activity`, and keep a control case showing the interleaving fails without the fix. A supertest request is
  only sent once subscribed to (`.then`).
- `prisma.config.ts` loads `.env` and uses `DIRECT_URL`, so Prisma CLI commands run from this folder that connect
  will use that database. Verify the host before a migration. The development and retired hosts are in the deny list of
  `tests/db/setup-db-env.ts`; the `ep-winter-credit…` entry is `fixit-development-preserved`.
- `prisma migrate diff` needs a datasource even for file-to-file diffs; without one it exited 0 with no output.
- Prisma stores a checksum of each migration file. With `core.autocrlf=true` and no `.gitattributes`, a fresh Windows
  checkout could change line endings and so the checksums (a risk, not observed).
- The `pg` driver warns that `sslmode=require` currently behaves as `verify-full` and will weaken in pg v9;
  `sslmode=verify-full` keeps today's behaviour.

### 14.7 App implementation notes

Frontend facts kept for future work; code is in the repo root `src/`.

- **Navigation:** JS tabs in `app/(app)/(tabs)/` behind the in-flow `FloatingTabBar`; screens in the parent stack hide
  the dock. The dock has no active capsule (active tab in `brand`, Diagnoses icon `chatbubble-outline`,
  `shadows.dock`).
- **Auth:** Welcome and a shared Login/Signup screen (`AuthFormScreen`, `useLoginForm`, `useSignupForm`,
  `authMotion`).
- **Home Rev 3:** hero with two quick actions, Active diagnosis card, `PastDiagnosisSection` (2 newest non-active sessions), `StartByIssue` (`?starter=<key>`, mapped by
  `lib/symptom-starters.ts`; one divided 2×2 card, captions "Motor & drum" and "Temp & coil" are the user's wording).
  Ambient loops: scan beam, corner glow, IN PROGRESS dot (Home focused only, off under reduced motion), plus the
  empty-state logo float. The saved-appliances grid and its delete menu left Home. `diagnoses.tsx` uses
  `useDiagnosisHistory` (`GET /diagnosis`, 50 max).
- **Appliances:** `listApplianceDiagnoses`, `useApplianceDetails`, `useApplianceHistory`,
  `lib/appliance-diagnoses.ts`; `appliances/[id]/index.tsx` and `history.tsx`, `SavedApplianceIntake`,
  `DeleteApplianceModal`. The chat mirrors `turn.progress` onto its session (`applyTurnProgress`). The icon is
  derived on the frontend only (`lib/appliance-icon.ts`). Empty state: `ApplianceEmptyState.tsx`
  (`emptyMotion.float`).
- **Profile:** `useProfileStats`, `(app)/change-password.tsx` with `useChangePasswordForm` (success → `signOut()`),
  local-only photo
  (`ProfileAvatarProvider`), sheets in `components/profile/BottomSheet.tsx` (`sheetMotion`).
  `authenticatedRequest` does not retry a 401 `INVALID_CREDENTIALS`.
- **Chat:** `diagnose/[id].tsx` has its own app bar; answers split into text / safe checks / parts bubbles
  (`assistantDetails`, `lib/diagnosis-chat.ts`); `TechnicianRequiredBanner`; a closed footer; `ChatComposer` has no `maxLength` (over
  4,000 shows a counter and disables Send).
- **Voice:** `lib/voice-dictation.ts`, `hooks/useVoiceDictation.ts`, `diagnosis/MicButton.tsx`,
  `expo-speech-recognition` (loaded optionally); tokens `radius.bubble`, `chatType`, `micMotion`. EAS: `eas.json`
  `development` profile (internal APK) with `expo-dev-client`.
- **Intake keyboard:** `DiagnosisIntakeForm` and `SavedApplianceIntake` use `hooks/useKeyboardScroll.ts`
  (`KeyboardAvoidingView`, measured offset, scroll to end while the problem field has focus). Confirmed by the user
  on an Android phone (which form was not recorded); iOS not run.
- **Session deletion UI:** rules in `lib/diagnosis-deletion.ts`; `⋮` on Home, Diagnoses and history cards and the chat
  header (appliance Details keeps its chevron). Lists filter deleted ids; History also refetches page 1.
  `useFixConfirmation` has an optional `onConfirmError`. A missing session in chat shows board `Delete — 10`.
- **Design decisions on the delete boards:** approval covers the `⋮` buttons, menu, modal, toast and unavailable
  state, not the simplified screens behind them; board 12 holds the behaviour rules. Accepted: the copy adds "This
  cannot be undone."; list gaps stay 12px; an unsent draft is lost when board 10 replaces a chat. There is no separate
  Penpot "Diagnoses" page. The `Diagnosis Chat` page holds two overlapping copies of `Chat — 06`.

### 14.8 Implementation log moved from CURRENT_STATUS.md (2026-12-18)

Detail trimmed out of `CURRENT_STATUS.md` so it stays under 200 lines. Entries are verbatim, newest first. Labels such as
"uncommitted" reflect the time each entry was written: on 2026-12-18 the work through `748e0d8` was committed and
`feat/backend-setup` was level with `origin/feat/backend-setup`. Verification claims were not re-run.

#### Feature and fix entries (2026-12-11 to 2026-12-17)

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
  typechecks; no live Groq call. **Open:** `providerFailedGeneration` is still not filled from real errors.
  (`providerErrorMessage` is omitted by default since 2026-12-22, §13 item 9.)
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

#### Sticker OCR, Tesseract path

- 77-image corpus (7 real stickers plus variations): brand read 52 / 73, right model offered 14 / 73, no wrong
  `DETECTED`. Phone QA (2026-12-11, user-reported): TCL and Dawlance scans were inconsistent.
- Manual entry is the intentional fallback. The app prefills only `DETECTED` values.

#### Release readiness: Render QA and EAS QA APK (as of 2026-12-14)

**Render: live.** Service `fixit` (`https://fixit-kmmj.onrender.com`), Free plan, Singapore, 0.15 CPU / 512 MB,
auto-deploys `feat/backend-setup`; `70df4d1` deployed with `GROQ_API_KEY` and `OCR_STICKER_PROVIDER=groq`
(user-reported 2026-12-14). `/health/live` last agent-checked 2026-12-11 (on `4c51619`). No health check path is
configured. Database state was not inspected. **QA testing with the preview APK: pending.**

**Database (decided):** Render QA uses the existing Neon database `fixit-development-preserved`, which is also intended
for eventual production. Before deployment:
- Verify its migration status **read-only** (last recorded 2026-12-21: 10 applied, 0 pending, §8).
- Take a **Neon snapshot before any QA traffic**.

**Backend / Render settings (planned list; verify against the live service):**
- Checked read-only 2026-12-22: root `fixit-backend/`, build `npm ci --include=dev && npm run build`, start
  `npm start`, Node 22.24.0 (from `NODE_VERSION=22`), auto-deploy on commits pushed to `feat/backend-setup`, live
  commit `047cb22`, no health check path. Environment variable values were not read.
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

#### Older verification rows

| Check (latest run) | Result |
| --- | --- |
| Groq Vision sticker OCR on a physical device against Render `70df4d1` (user-reported 2026-12-14) | tested by the user; individual results not recorded |
| `flow-docs` update (2026-12-14, agent-run): `source.js` regenerated; a script loaded all 5 pages' flow data and checked every path's steps and pipeline nodes. Not viewed in a browser; no backend code changed, so no tests run | 0 problems |
| Groq Vision integration (2026-12-12, agent-run, local, mocked Groq, DB-free): `npm test` (includes the 57 POC tests), `typecheck`, `typecheck:test`, `build`, `test:ocr-real`, POC dry run | 2,729/2,729 in 60 files; passed; passed; passed; 3/3; hashes ok |
| Sticker OCR final (2026-12-11, agent-run, local): `npm test`, sticker/OCR tests, `typecheck`, `typecheck:test`, `build`, `test:ocr-real`, 77-image comparison with `927e0c2`. No device run; Render OCR measured on the OLD deploy `927e0c2` only: 9 images, 3 correct / 1 partial / 5 not found / 0 wrong, avg 13.6 s | 2,622/2,622; 368/368; passed; passed; passed; 3/3; 76 identical, 1 better |
| Auth concurrency work (2026-12-09, user-reported): focused service tests, `npm test`, `typecheck`, `typecheck:test`, `build` | 16/16; 2,304/2,304; passed; passed; passed |
| `TRUST_PROXY_HOPS` (2026-12-09, DB-free, agent-run): `npm test`, `typecheck`, `typecheck:test`, `build` | 2,320/2,320 in 50 files; passed; passed; passed. The backend has no lint script. |
| Backend `npm run test:db`, **full suite** (2026-12-09, **`fixit-test` only**, run by an agent, one run) | **116/116 in 7 files**, 0 failed, no skips reported, 458.65 s (7 min 39 s) |
| Frontend after Expo SDK 58.1.2 (2026-12-09, user-reported): `expo-doctor`, `tsc --noEmit`, `npx expo lint`, Vitest, Android export | 20/20, passed, passed, 186/186, passed |
| Physical Android device after Expo SDK 58.1.2 (2026-12-09, user-reported) | app launched without errors; tested features worked |

#### Older approval records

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
| `auth-combined.html` mockup: Welcome, Log in, Sign up, Account created (with app icon and dial loops) | 2026-12-15 |
| `home-combined.html` mockup: Home (dial, stats, timeline, promise; user asked to build it in chat) | 2026-12-15 |
| `notifications-screen.html` mockup: Notifications (4 screens; user asked to build it in chat) | 2026-12-15 |
| `profile.html` mockup: Profile, photo sheet, sign-out sheet (Remotion activity card, Lottie icons; user asked to build it in chat) | approved 2026-12-14, built 2026-12-15 |
| `appliance-details.html` mockup: Appliance details (user asked to build it in chat) | approved 2026-12-15, built 2026-12-16 |
| `appliances-combined.html` mockup: Appliances tab (user asked to build it in chat) | approved 2026-12-14, built 2026-12-16 |

| `diagnoses-combined.html` mockup: Diagnoses tab without appliance chips (user asked to build it in chat) | approved 2026-12-14, built 2026-12-16 |
| Diagnoses on one screen, past screen and stats removed (user chat request; no board) | 2026-12-16 |
| `appliance-loops.html`: loops for the other 8 appliance kinds (user asked to add them in chat) | 2026-12-16 |
