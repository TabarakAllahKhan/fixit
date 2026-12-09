# Fix-It — Project Plan

Long-term source of truth for intended product behaviour and architecture.
Operational progress lives in `CURRENT_STATUS.md`; coding conventions live in
`AGENTS.md` and `fixit-backend/CONTEXT.md`. Update this file only when approved
requirements or architecture change.

## 1. Product purpose

Fix-It helps people troubleshoot household appliances (any type, not only
washing machines) through a guided, safety-first conversation. Users get
specific troubleshooting steps they can safely do themselves. When that is not
enough, they get an honest outcome: a likely replacement part, a recommendation
to call a technician, or a clarifying question.

## 2. Diagnosis input

Fix-It diagnoses **any** electrical household appliance. There is **no
appliance type/category** anywhere (database, API, UI). The user never picks
or types an appliance type.

| Field | Required |
| --- | --- |
| Brand | Yes |
| Model number | No (strongly encouraged) |
| Error code | No |
| Problem description / symptoms | Yes |

Two input paths feed the **same** diagnosis API (`POST /diagnosis`) and the
same diagnosis service. There is no OCR-specific diagnosis endpoint or flow:

1. **Manual entry** *(implemented)*. The user types the brand, an optional
   model number, an optional error code and the symptoms
   (`/diagnose/new`, `DiagnosisIntakeForm`).
2. **Sticker scan** *(implemented)*. Capture (camera) or pick
   (gallery) a photo of the model sticker, read brand and model locally
   (`POST /ocr/sticker`, Tesseract) without inventing uncertain values, let the
   user review and correct them in the same intake form (DETECTED prefilled,
   UNCERTAIN as tappable suggestions), optionally add an error code, describe
   the symptoms, and submit through the same API. *(`POST /ocr/error-code`
   only reads error codes from a display.)*

Either path submits once and opens the diagnosis chat directly: the submitted
details are the first USER message and the first AI reply is generated
automatically (`POST /diagnosis/:id/initial-reply`, idempotent). There is no
intermediate result or confirmation screen.

Appliances are created inline when a session is created. The AI infers the
likely kind of appliance from the brand, model number, error code and
symptoms. That inference is an **unverified working assumption**: it is never
stored as identity and never used to claim model-specific facts, error-code
meanings, procedures, parts or compatibility. If it is unclear, the AI asks
one question. `NEEDS_MODEL_NUMBER` is used when model-specific information
materially affects accuracy or safety.

**Profile and account** *(implemented 2026-12-03, committed `14c0153`)*: the Profile tab shows the username,
email, saved-appliance and diagnosis totals, Change password and Sign out (with a confirmation). An
optional profile photo is stored **only on the device**, one file per user id; it is never uploaded or
stored in the database, and it appears on Profile, Home and beside the user's chat messages. Changing
the password signs this device out; other sessions end when their access token expires (up to 15
minutes).

**Password recovery** *(approved 2026-12-08; backend and app screens implemented; user-tested on a device)*: the user
enters their email, receives a 6-digit code, has the app check it, then sets a new password and signs in. Email, code
and new password are separate steps. Checking the code does not use it up; the reset checks it again. Responses never
reveal whether an account exists, and no reset signs the user in. Contract, limits and client handling:
`fixit-backend/CONTEXT.md` §5.1.

## 3. System architecture

| Layer | Technology | Responsibility |
| --- | --- | --- |
| Mobile app | React Native, Expo Router, TypeScript | Input flows, diagnosis chat UI, confirmation and completion actions |
| API | Express 5, TypeScript, Zod | Auth, ownership, validation, idempotency, policy enforcement |
| Database | PostgreSQL, Prisma 7 | Users, appliances, sessions, messages, knowledge base |
| Diagnosis reasoning | Gemini (bounded tool loop) | Conversational troubleshooting and proposed outcome |
| External research | Groq browser search | One bounded, optional evidence lookup per turn |
| Knowledge base (KB) | PostgreSQL tables | Reviewed error codes and approved, user-safe repair sequences |

Layering is route → controller → service → Prisma. All AI output is advisory:
the backend validates it and decides what is persisted or shown.

## 4. Diagnosis turn flow

1. Validate request, ownership and replay/idempotency.
2. Resolve trusted appliance identity (fresh appliance row and USER messages
   only; AI text is never an identity source).
3. Check for immediate hazards (backend classifier). Physical hazards stay
   active for the rest of the session; a request for dangerous work is
   refused in the turn it is made.
4. On a hazard: skip research and Gemini, and return a backend-written,
   hazard-specific safety response with `TECHNICIAN_REQUIRED`.
5. Otherwise, run one bounded Groq research call if research is enabled.
   Reuse cached research when the research key is unchanged.
6. Run the existing KB lookups.
7. Run the Gemini tool loop with research passed in as untrusted evidence.
8. Apply backend outcome validation, safety restrictions and evidence rules.
9. Persist the turn, the research summary and the updated context in the
   existing conditional transaction.

There is deliberately one research step followed by the existing Gemini flow.
There are no agent loops or duplicate decision layers.

## 5. Responsibilities

- **Gemini:** troubleshooting conversation, safe checks, clarifying questions,
  and a proposed outcome through `submit_diagnosis_outcome`. It cannot set
  identity, verdicts, compatibility or `FIXED`.
- **Groq research:** finds external documentation for the trusted brand,
  trusted model, the session's user-entered error code and the symptom. Results
  are sanitised, bounded, allowlisted, and treated as untrusted data. They
  cannot override instructions, identity, safety or outcome validation.
- **Knowledge base:** authoritative, reviewed repair sequences. Error codes
  are unique by **(brand, code, modelScope, source)** and looked up by brand
  (case-insensitive) + code. A brand + code match alone never establishes
  which appliance the user has: when one code has different meanings on
  different appliances of the brand, the candidates are returned **untrusted**
  with an explanatory note (only an approved, exact-scope match that leaves a
  single meaning stays trusted). A sequence is returned only when the code,
  every link and every step are approved and user-safe, with an exact scope
  match; `UNSPECIFIED` is never authoritative. KB tools, citations and
  `errorCodeId` linkage (single unambiguous trusted match only) are preserved.
- **Safety system:** backend-enforced. It classifies `GAS`, `FIRE_SMOKE`,
  `ELECTRICAL`, `REFRIGERANT`, `WATER_ELECTRICAL`, `UNVERIFIED_HAZARD`,
  `UNSAFE_REQUEST` and `UNSAFE_MODEL_INSTRUCTION` (safety categories, unrelated
  to appliance type). Responses are backend-written and hazard-specific. Safety rules:
  - A possible gas leak is recognised from natural wording, not fixed
    phrases: a gas term near a smell / hiss / leak / escape term, gas hardware
    reported loose, broken, removed or disconnected, or "the gas" reported
    disconnected. It always gets the backend gas response with no provider
    call. The word "gas" alone (a gas oven that will not heat) is not a leak.
  - High-risk subjects (capacitors, the microwave high-voltage section and
    internals, magnetrons, gas hardware and connections, thermal fuses, TCOs
    and limiters, live / neutral / mains wiring) are blocked in any
    actionable model or user wording whatever the verb (imperatives,
    "you should ...", "how do I ...", tool phrases, passive instructions,
    self-encouragement). Prohibitions, warnings, technician referrals and
    approved safe observations (such as watching an igniter glow) are kept.
  - Physical hazards are sticky across turns. Requests for dangerous work and
    unsafe model drafts are handled in their own turn and are not persisted.
    A hazard named only in a general or hypothetical question ("Is there a
    risk of shock when cleaning the filter?", "What if it sparks?") is not a
    report and is answered normally; a gas question of that kind gets the gas
    guidance for that turn but is not persisted. A hazard reported in a
    question ("Is it normal that it smells like gas?") is a report.
    For the next six user turns after a refused request (configurable
    upwards with `SAFETY_FOLLOW_UP_USER_TURNS`, never below six, and
    independent of the Gemini history limit), the session is in a restricted
    follow-up mode for that subject only: follow-ups pointing back at the
    procedure (including shorthand such as "posts", "the fitting", "what
    wrench size?", and pronoun or procedure-detail questions with no topic
    of their own such as "How long do I hold it?") are refused, model
    instructions about the subject (or whose only object is a pronoun) are
    blocked, and no fix challenge, part or parts candidate is offered for it.
    A generic follow-up ("What next?") is answered by the model under these
    output rules, without a fix challenge. Unrelated topics, and safe
    external operations such as resetting a breaker, continue normally.
  - A report of completed work that leaves a hazard behind (an opened
    appliance, a bypassed interlock, a shorted capacitor, a disconnected gas
    line) followed by any request is refused; a jumpered or bypassed safety
    device is refused even without a request; a disconnected or damaged gas
    connection is also a `GAS` hazard.
  - A negation cancels a hazard only when it directly governs the hazard
    phrase ("no smoke"), not when it negates something else ("won't stop
    smoking").
  - Facts and suspected components from a blocked model draft are never
    persisted.
  - Persisted safety state that cannot be read back fails closed
    (`UNVERIFIED_HAZARD`); it is never silently discarded.
  - Combined hazards get one consistent response. When an electrical or
    water hazard is present, power is isolated at the circuit breaker, never
    by touching the plug; with gas, no switch or plug advice is given.
  - When the user reports a leak or wet floor, advice to touch or pull the
    plug is replaced with circuit-breaker guidance. This applies to
    knowledge-base steps too: a KB sequence that says to unplug is withheld for
    that turn (the KB record itself is unchanged).
  - Safe, documented external operations (resetting a breaker, checking that a
    door is latched, listening for the compressor) are distinguished from
    invasive work (opening panels, testing live circuits, bypassing interlocks,
    microwave high-voltage parts).
  - When in doubt, the classifier restricts.

## 6. Evidence and manufacturer verification

| Tier | Meaning |
| --- | --- |
| `MANUFACTURER_CONFIRMED` | Official domain of the appliance's own manufacturer, exact trusted model match, directly relevant, not contradicted |
| `THIRD_PARTY_SUPPORTED` | Credible technical reference with exact model support, or exact error-code support on a page about this brand and no other; or official manufacturer information without exact-model confirmation |
| `WEAK` | Background or incomplete evidence. It may suggest possibilities and general safe checks, but never model-specific claims |
| `INSUFFICIENT` / `UNAVAILABLE` | No usable evidence. Continue with safe checks or clarifying questions |

Manufacturer status comes only from a reviewed brand → official-domain mapping.
For example, a Samsung page is never the manufacturer of an LG appliance. An
unmapped brand cannot reach `MANUFACTURER_CONFIRMED`. Citations carry their
evidence tier. A backend guard removes any claim that manufacturer
documentation confirms something when no valid manufacturer evidence exists.

## 7. Diagnosis outcomes

- `NEEDS_CLARIFICATION`: more information is needed. This is also the outcome
  of the forced-tool fallback.
- `NEEDS_MODEL_NUMBER`: a model-specific step (for example, parts) needs a
  trusted model.
- `READY_FOR_CONFIRMATION`: meaningful, safe troubleshooting (or a justified
  resolution) was provided, all safety checks pass, and nothing is blocking. A
  backend-issued single-use challenge is attached.
- `FIXED`: only after the user explicitly confirms the challenge. Gemini can
  never set it.
- `NEEDS_PART`: a replacement is justified by evidence about the named
  component, and a trusted model is known. Parts candidates establish
  compatibility only and never justify a replacement. Failed safe checks count
  only when a step of the most recent troubleshooting round involved the same
  component. Research evidence needs at least one troubleshooting round,
  unless the user reports damage to the component or the meaning of a trusted
  KB error code that the user reported (the session's code or the user's own
  messages) names it. A generic component name ("pump", "motor") never
  justifies a replacement, and a name made only of generic words ("pump
  motor") must match that exact component, not a more specific one
  ("circulation pump motor").
- `TECHNICIAN_REQUIRED`: professional work or a hazard.
- `UNRESOLVED`: the model concluded no further progress is possible.

If a user reports that a step did not work, the result is a new diagnostic
decision, not a repeat of the same confirmation challenge.

## 8. Troubleshooting and replacement-parts principles

- Prefer safe checks and cleaning before recommending replacement.
- Restricted components (microwave high-voltage parts including inverter
  boards, capacitors, thermal and safety devices including TCOs and thermal
  limiters, gas hardware including gas control/safety and burner valves, the
  sealed refrigeration system, mains-level wiring, safety interlocks including
  door switches and any assembly that may contain one) are never recommended
  for user replacement. This includes every microwave internal part (HV
  diode, internal / ceramic fuses, transformer, primary / secondary /
  monitor switches, interlocks, inverter and control boards); for a
  microwave, only user-serviceable parts (turntable and its supports,
  filters, waveguide cover, racks, knobs, handles, mounting kits) may be
  offered. Such a proposal becomes a professional-repair outcome with no
  parts candidates.
- Part numbers come only from a trusted source or a KB record. Never invent
  prices, stock or compatibility.
- Compatibility levels: `VERIFIED`, `POSSIBLE_MATCH`, `UNKNOWN`. When
  compatibility is unverified, say so and recommend professional verification.
- Parts lookups use allowlisted URLs and have a configurable timeout.
- There is no e-commerce or affiliate system.
- Parts discovery is independent of technician escalation (Phase A
  implemented 2026-12-07, reviewed and accepted). An explicit user
  request with a trusted model triggers a backend-enforced search, and the
  results or an honest "unavailable / none found" note are shown with any
  non-hazard verdict. A purchase-only request for a restricted component gets
  a professional-only reply; asking for one does not itself set a technician
  verdict. Hazard rules are unchanged. Later phases are in
  `CURRENT_STATUS.md` §9 and §10; review limits in `fixit-backend/CONTEXT.md` §14.4.
- Phase B (accepted 2026-12-07): Gemini's prompt and the parts
  tool description state the same rules: serve a parts request instead of
  repeating troubleshooting, ask for a missing model, never present a suspected
  component as confirmed, never suggest restricted parts, report searches,
  compatibility, price and availability honestly, and do not repeat the call.
  Backend enforcement is unchanged.
- A listing is never described as the requested part unless its evidence names
  it; a model's parts catalogue may be shown, labelled as not verified for that
  part. Compatibility evidence must be a statement about that part and model.
- Phase C (accepted 2026-12-07): targeted corrections to
  compatibility classification, retention of page evidence for duplicate URLs,
  and honest listing descriptions. The DB-free backend suite and
  `typecheck:test` passed after the final classifier change, and a final live
  provider check found no regressions (some original failing inputs were not
  reproduced because search results varied).
- Verified on a physical Android device (2026-12-07, Samsung RF28T5001SR): the
  diagnosis chat led to a real search for defroster parts, shown with
  compatibility labels and clickable links, with no false compatibility claim
  observed. This covers that scenario only.
- Parts search is explicitly enabled in the development environment for live
  testing. It is not approved as a default; production enablement is a separate
  deployment decision. The schema default for `PARTS_PROVIDER` is `none`.

## 9. Approved architectural decisions

- Gemini is the diagnosis provider. Groq is used only for optional parts
  discovery and optional research. Both are disabled by default.
- Research runs once per turn, with no Groq retry and an 8000 ms default
  timeout. Results are cached in session context by research key and
  re-attempted after an `UNAVAILABLE` result.
- Research uses the persisted, user-entered session error code. It never
  infers codes from free text.
- A corrupt optional research cache never resets trusted appliance identity.
- No database migrations are made unless a concrete blocker requires one.
  JSON context and metadata columns hold the new state. *Exception approved
  2026-11-29:* `20261129120000_remove_appliance_category` drops the appliance
  category enum and columns and re-keys `ErrorCode` uniquely on
  (brand, code, modelScope, sourceId). *Exception approved 2026-12-08:*
  `20261208070401_add_password_reset_code` adds the `PasswordResetCode` table;
  applied to `fixit-test` and `fixit-development-preserved` (8 applied, 0
  pending on each).
- No appliance category or fixed appliance-type list, and no mandatory
  free-text appliance type. Model-scope identifiers (`TOP_LOAD`,
  `FRONT_LOAD`, `FRENCH_DOOR_BOTTOM_FREEZER`) are appliance-agnostic and come
  only from explicit USER statements.
- The persisted user-entered error code and symptom are sent to Gemini in
  every turn as a labelled "user-authored, unverified" intake block.
- Manual entry and sticker OCR share one intake contract (`POST /diagnosis`,
  `CreateDiagnosisInput`) and one form component.

## 10. Deferred features and future direction

- Richer chat presentation: research evidence, citations, and the
  fix-confirmation / completion actions (the chat shows messages,
  troubleshooting steps, replacement-part candidates and safety notices today).
- Human review of manufacturer-domain mappings before production use.
- Production knowledge promotion and review audit records.
- Distributed rate limiting, streaming responses.

## 11. Delivery phases

| Phase | Scope | State |
| --- | --- | --- |
| 1 | General appliance input | Approved, committed (`e0f54d7`) |
| 2B | Allowlisted Groq research service | Approved, committed (`2852780`) |
| 2C + 2D | Research integration, backend safety, outcome gate, evidence guards | Approved, committed (`75ddcb3`) |
| 2E | Remove appliance category; universal intake; manual diagnosis intake screen | Committed and pushed (`3b99c41`); migrations applied |
| 3 | Sticker OCR + diagnosis starts as a chat (first AI reply, chat screen) | Committed and pushed (`5a12e03`); verified on an Android emulator; physical-phone test pending |
| — | Claude Code workflow: `CLAUDE.md`, Penpot UI/UX skill | Committed and pushed (`ba589e9`) |
| 3.1 | Home: two-column grids for saved appliances and diagnosis history; confirmed in-place appliance delete that permanently removes the appliance and all its diagnosis sessions and messages in one transaction (`DELETE /appliances/:id`) | Verified 2026-11-30 (unit, `test:db` 59/59, API, Android emulator); approved, PASS WITH WARNINGS; committed and pushed (`0f6d864`) |
| — | Main UI/UX redesign, Penpot first (`CLAUDE.md`) | **In progress**, see the sub-steps below |
| — | ↳ Brand logo V2 (Penpot Brand Assets), SVG + Reanimated logo replacing Lottie, icons and splash | Rev 4.1 committed and pushed (`10e60e9`); rev 5 + blink approved, committed and pushed (`58af8f7`) |
| — | ↳ Design-token sync (`theme.ts` ↔ `tailwind.config.js`), `primary` → `brand` migration | Committed and pushed (`9f9a19e`) |
| — | ↳ Auth: Welcome screen + shared Login/Signup screen with in-place tab switch and motion spec | Penpot boards 01–05 approved; committed and pushed (`9f9a19e`); lint/typecheck pass; user-tested on a physical device |
| — | ↳ Profile + Change Password, device-only profile photo (also on Home and chat) | Penpot `Profile` page approved 2026-12-03; implemented, committed `14c0153` (pushed); lint/typecheck/tests pass; not device-verified |
| — | ↳ Remaining screens: Diagnoses tab, diagnosis intake, scan, appliances follow-ups | Planned (each needs its own Penpot design + `approved`) |
| — | ↳ Diagnosis chat redesign + voice-to-text dictation (`en-US`, review before Send, never auto-sends; `expo-speech-recognition`, needs a new development build) | Penpot `Diagnosis Chat` page approved 2026-12-03; implemented with the intake keyboard fix, committed `22643eb`; lint/typecheck/tests/Android export pass; intake keyboard fix user-verified on an Android phone, voice and chat layout not yet confirmed |
| 3.3 | Appliance details + per-appliance diagnosis history (§12) | Plan and Penpot boards approved 2026-12-02. Implemented, committed `9a6bda4` (with Home Rev 3, pushed 2026-12-02): `GET /diagnosis` `applianceId` + `sort=updated`, Details, History, saved-appliance intake, `TECHNICIAN_REQUIRED` chat banner, Delete appliance. DB-free checks pass; emulator not run. The `test:db` suite passed 72/72 on `fixit-test` (2026-12-08; not run against development), but has no test of this phase's `applianceId` filter or `sort=updated` |
| 3.4 | Diagnosis session deletion: authenticated `DELETE /diagnosis/:id` removes only the selected session and its conversation; the saved appliance and all other sessions stay. Frontend delete flow with confirmation (Penpot first) | Penpot `Delete — 01`–`12` approved 2026-12-07. Backend and frontend committed `0b9e9ad`, `281fa1c`; DB-free checks pass; not device-tested. The `test:db` suite passed 72/72 on `fixit-test` (2026-12-08; not run against development), but has no test of session deletion. Details in `fixit-backend/CONTEXT.md` §14.2 |
| — | Forgot Password: emailed 6-digit reset code (§2) | **Backend and app implemented and user-tested on a device.** Sub-steps below |
| — | ↳ 1. Backend: request and reset endpoints, mail service, migration `20261208070401_add_password_reset_code` | Done, committed `6bd199d`; migration applied to `fixit-test` and `fixit-development-preserved` |
| — | ↳ 2. Backend: `POST /auth/verify-reset-code`, reset/resend deadlock fix, PostgreSQL concurrency tests | Implemented and verified 2026-12-08 (DB-free 2,288/2,288; `test:db` 91/91 on `fixit-test`); committed `7654bc6` (not yet pushed) |
| — | ↳ 3. Penpot design: `Auth` page, `Forgot — 01`–`05` | Approved 2026-12-08 |
| — | ↳ 4. App: API calls, form hook, screens, "Forgot password?" link, device test | Implemented 2026-12-08, committed `7654bc6` (not yet pushed); Vitest, typecheck, lint and Android export pass. Console-mode reset flow user-tested on a physical Android device (`CURRENT_STATUS.md` §4); iOS not tested |
| — | ↳ 5. Backend: auth concurrency hardening: change-password invalidates unused reset codes and re-reads the hash under the user lock; login and refresh take `FOR SHARE` on the user row | Implemented and verified 2026-12-09, **uncommitted** (DB-free 2,304/2,304, build passed, Opus review without blockers; `test:db` 116/116 in 7 files on `fixit-test`, none against development; `fixit-backend/CONTEXT.md` §5.1) |
| — | ↳ Before production: Render env and `trust proxy` review, email deliverability | Not started. Real Brevo delivery verified (user-tested 2026-12-08); spam placement and a send to another recipient not recorded; each needs approval (`fixit-backend/CONTEXT.md` §5.1) |
| 4 | Backend contract freeze, local HTTP verification, final backend checkpoint | Planned |
| — | Release readiness: Render QA deployment (Neon `fixit-development-preserved`), standalone EAS QA APK, physical-device (Android + iOS) testing, iOS icon, auth/UI tests, dependency advisories | In progress (no phase number assigned yet). `expo-doctor` 20/20 and an Android device check passed after Expo SDK 58.1.2 (`2986a61`, 2026-12-09). Render QA and the EAS QA APK are pending (`CURRENT_STATUS.md` §3) |

Current progress, checkpoint state and known limitations: `CURRENT_STATUS.md`.

## 12. Phase 3.3 — Appliance details and diagnosis history (technical plan)

Stage 1 audit, 2026-12-02. The user approved the plan with these decisions (2026-12-02): group by
`applianceId`; Details shows info, Start new diagnosis, 5 recent sessions, View all history and Delete;
History loads 20 per page without messages; `TECHNICIAN_REQUIRED` sessions stay continuable behind a
persistent safety banner; status labels COMPLETED → OPEN+TECHNICIAN_REQUIRED → NEEDS_PART → FIXED →
UNRESOLVED → In Progress (verdict and status stay separate); saved-appliance intake is read-only brand/model,
no sticker scan; Delete appliance keeps the 3.1 cascade (sessions and messages go with it) and says so.
The Penpot boards on the `Appliance` page are approved, and §12.11 is answered by the above.

### 12.1 Current architecture (verified from source)

| Area | Files |
| --- | --- |
| Schema | `fixit-backend/prisma/schema.prisma` (`Appliance`, `DiagnosisSession`, `Message`) |
| Appliance API | `routes/appliance.routes.ts`, `controllers/appliance.controller.ts`, `services/appliance.service.ts`, `types/appliance.dto.ts` |
| Diagnosis API | `routes/diagnosis.routes.ts`, `validators/diagnosis.validator.ts`, `services/session.service.ts` (create/list/get), `services/diagnosis.service.ts` (messages, turns, confirm/complete), `types/diagnosis.dto.ts` |
| Client API | `src/lib/appliance-api.ts`, `src/lib/diagnosis-api.ts`, `src/lib/home-api.ts`, `src/lib/authenticated-api.ts` |
| Screens | `(tabs)/appliances.tsx` + `components/appliances/ApplianceListView.tsx`/`ApplianceRow.tsx`; `diagnose/new.tsx` + `components/diagnosis/DiagnosisIntakeForm.tsx`; `diagnose/[id].tsx` (chat); `(tabs)/diagnoses.tsx` + `hooks/useDiagnosisHistory.ts` + `components/home/DiagnosisHistoryCard.tsx` |
| Stack | `src/app/(app)/_layout.tsx` registers `scan`, `appliances/new`, `diagnose/new`, `diagnose/[id]` (no `appliances/[id]`) |

### 12.2 Verified data relationships

- `User 1─* Appliance 1─* DiagnosisSession 1─* Message`. One appliance already has many sessions,
  linked by `DiagnosisSession.applianceId` (nullable, `@@index([applianceId])`; also `@@index([userId])`).
  Two appliances with identical brand/model are separate rows with separate UUIDs; nothing groups by text.
- Each session owns `symptom`, `errorCode` (user text), `status` (`OPEN|COMPLETED|ABANDONED`),
  `verdict` (nullable), `context`, `createdAt`, `updatedAt` and its messages. The appliance has only
  `brand`, `modelNumber`, legacy `nickname` (never exposed), `createdAt`, `updatedAt`. **No appliance
  type exists**, so none is shown (the Home icon keyword guess in `lib/appliance-card.ts` is a guess, not data).
- `updatedAt` moves on every persisted AI turn (conditional `updateMany` claim), on `/confirm` and on
  `/complete`, so "most recently updated" = last activity. (Prisma's `@updatedAt` on `updateMany`;
  pin it with a test.)
- `DELETE /appliances/:id` removes the appliance, its sessions and their messages in one transaction,
  so an appliance's sessions cannot outlive it through the app.

### 12.3 Existing APIs and what they can do

| Endpoint | Capability | Gap for this feature |
| --- | --- | --- |
| `GET /appliances/:id` | Owner-scoped; foreign or missing → identical 404 `APPLIANCE_NOT_FOUND`. DTO: id, brand, modelNumber, createdAt, updatedAt | None for appliance info |
| `GET /diagnosis?page&limit` | Owner-scoped, `SessionDto` summaries (no messages), `createdAt DESC, id DESC`, max 100 | **No `applianceId` filter, no `updatedAt` order** |
| `GET /diagnosis/:id`, `GET /diagnosis/:id/messages` | Owner-scoped (`requireOwnedSession`), messages `createdAt ASC`, paginated; reading creates nothing | None. The chat already reopens any session (`listAllDiagnosisMessages`, ≤500 messages) |
| `POST /diagnosis` | Accepts **exactly one** of `applianceId` (owned, else 404) or inline `brand`; the saved path reuses the row and creates no appliance | Backend ready; **the client never sends `applianceId`** (`normalizeCreateDiagnosis` emits brand only; `CreateDiagnosisForApplianceInput` type exists unused) |
| `POST /diagnosis/:id/messages`, `/initial-reply` | Continue a session: only checks `status === OPEN` and an appliance present (`SESSION_CLOSED` / `APPLIANCE_NOT_AVAILABLE`) | None |

**Continuation rules (audited):** a session is continuable iff `status === 'OPEN'` (the appliance is
always present while it exists). `TECHNICIAN_REQUIRED`, `NEEDS_PART` and `UNRESOLVED` are verdicts on a
still-OPEN session: the backend accepts further messages, and safety stays backend-enforced (sticky
hazards in `context`, the 6-turn restricted follow-up window, no fix challenge or parts for the hazard).
`COMPLETED` only comes from `/confirm` (FIXED) or `/complete`; neither has client UI yet, and ABANDONED
has no endpoint. So today practically every session is OPEN, and the chat already hides the composer
when it is not.

### 12.4 Gaps

1. No efficient per-appliance session query (the client would have to load all sessions and filter, and
   could only sort by `createdAt` past 100 sessions).
2. The Appliances tab pushes `/appliances/<id>` but that route does not exist (a tap today lands on
   Expo Router's unmatched screen).
3. No Appliance Details or per-appliance history screens.
4. The intake cannot start from a saved appliance (always creates a new appliance row → duplicates).
5. The status pill reads "IN PROGRESS" for nearly everything (see 12.3); the verdict is the meaningful label.
6. Appliance delete has had no UI since Home Rev 3 (logic kept in `useHomeData`, `lib/appliance-deletion*`).

### 12.5 Recommended API change (one, small, backward compatible)

Extend **`GET /diagnosis`** (no new endpoint, no DTO change, no schema change, no migration):

- `applianceId` (optional UUID): when present, first check `appliance.findFirst({ id, userId })`; a
  foreign or missing id → 404 `APPLIANCE_NOT_FOUND` (same as `GET /appliances/:id`). The session
  query is `where: { userId, applianceId }`, always ANDed with the token's user.
- `sort` (optional, `created` | `updated`, default `created`): `updated` orders by
  `updatedAt DESC, id DESC`. The default keeps today's order, so Home and the Diagnoses tab are unchanged.
- Existing `page`/`limit` (≤100) and the `{ items, page, limit, total, totalPages }` envelope are reused;
  `total` gives the "View all (N)" count.
- Update `docs/openapi.ts` (query params only; the 8 pinned operations stay 8) and `CONTEXT.md` §5.

Rejected: filtering all sessions client-side (unbounded, wrong order); embedding `recentSessions` in
`GET /appliances/:id` plus a nested `/appliances/:id/diagnoses` (two new contracts for the same query).
**Indexing:** not justified now. Per-appliance session counts are small and `@@index([applianceId])` covers
the filter; a composite `(applianceId, updatedAt)` index would need a migration, which §9 forbids
without a concrete blocker. Revisit if a slow query is measured.

### 12.6 Frontend routes and components

| Item | Plan |
| --- | --- |
| `src/app/(app)/appliances/[id]/index.tsx` | Appliance Details (stack screen, dock hidden). Static `appliances/new` keeps precedence over `[id]` |
| `src/app/(app)/appliances/[id]/history.tsx` | Full history for that appliance, incremental loading |
| `(app)/_layout.tsx` | Register both screens |
| `diagnose/new?applianceId=<uuid>` | Same route and form in a **saved-appliance mode**: brand/model shown read-only from `GET /appliances/:id`, error code + symptom editable, submits `{ applianceId, errorCode, symptom }`, then the unchanged `router.replace('/diagnose/<id>')`. The sticker scan is not offered in this mode (identity is known); the inline and OCR paths are unchanged |
| `diagnose/[id].tsx` | Works as-is for reopening. Optional, design-gated: a verdict banner (for example "Technician required: follow the safety advice") and closed-state copy pointing back to the appliance rather than Home |
| `(tabs)/appliances.tsx` | Already pushes `/appliances/${id}`; no change needed (encode the id when touched) |
| Client lib | `listApplianceDiagnoses(token, applianceId, { page, limit, sort: 'updated' })` in `diagnosis-api.ts`; `normalizeCreateDiagnosis` handles the `applianceId` variant; `parseIntakeParams` validates `applianceId` as a UUID |
| Hooks | `useApplianceDetails(id)` (appliance + 5 recent, `Promise.allSettled`, refetch on focus), `useApplianceHistory(id)` (pages of 20, append, dedupe by id, pull-to-refresh resets) |
| Components | Details header/info card (brand, model, "Saved <date>", diagnosis count, last activity), Start New Diagnosis CTA, recent list reusing `DiagnosisHistoryCard` with an updated-date option and verdict-first labelling, "View all history" (hidden when total ≤ shown) |

Back stack: Appliances → Details → intake → (replace) chat; Back from the chat returns to Details.

### 12.7 Data loading

- Details: in parallel, `GET /appliances/:id` and `GET /diagnosis?applianceId=…&sort=updated&limit=5`.
  Refetch on focus so a chat you just left moves to the top.
- History: `limit=20`, load the next page on end reached while `page < totalPages`; dedupe by id
  (offset paging over `updatedAt` can shift when a session is updated mid-scroll); pull-to-refresh
  restarts at page 1.
- Lists never load messages; messages load only in the chat (existing behaviour).

### 12.8 Security and ownership

- Every query keeps `userId` from `req.user.id`; `applianceId` is only an extra AND filter, and the
  foreign-id 404 is indistinguishable from a missing id. Zod validates the UUID and the `sort` enum;
  `requireAuth` stays before validation.
- Opening a session keeps `requireOwnedSession`; `POST /diagnosis` keeps its owned-appliance check.
- No backend safety, verdict, idempotency or completion rule changes. The client never decides
  continuation beyond reading `status`, and it never logs tokens.

### 12.9 Empty, loading and error states

| Case | Behaviour |
| --- | --- |
| Loading | Skeleton info card + 3 skeleton rows; history shows a footer spinner while paging |
| No history | "No diagnoses yet" card with the Start New Diagnosis CTA; no View all |
| Appliance 404 (deleted or foreign) | "This appliance is no longer available" + back to Appliances (Details, History and the saved-mode intake) |
| Sessions request fails, appliance ok | Info card still shows; the list section has an inline retry |
| Session 404 in chat | Existing "could not be found" state (design may add a Back action) |
| `POST /diagnosis` 404 in saved mode | Form error and a way back; no silent fallback to creating a new appliance |
| `SESSION_CLOSED` while chatting | Existing handling (composer swaps to the closed notice) |

### 12.10 Test plan

- **Backend (DB-free, existing mock patterns):** validator (`applianceId` UUID, `sort` enum, defaults
  unchanged); service (`where` has `userId` + `applianceId`, ownership 404 before listing, `updated`
  order with `id` tiebreak, default path identical); HTTP (401 before 400, 400 bad UUID or sort, 404
  foreign appliance, envelope); OpenAPI tests updated. `npm run typecheck` + `npm test`.
- **Backend DB (needs separate approval, `fixit-test` only):** two users; two appliances with the same
  brand/model stay separate; order follows the latest turn; cross-user 404.
- **Frontend Vitest:** `parseIntakeParams` with `applianceId`; normalize the `applianceId` variant (no brand
  sent); history page merge/dedupe; verdict-first card text with the updated date. Plus `tsc`, `expo lint`.
- **Manual (emulator):** tap an appliance → Details → open a session → continue → Back (list reordered);
  start a new diagnosis from Details (no new appliance row); empty appliance; deleted appliance; paging past 20.

### 12.11 Risks and open questions (need user decisions)

1. **`TECHNICIAN_REQUIRED` sessions:** the backend lets them continue (still OPEN, safety enforced
   server-side). Recommendation: allow it, and show a safety banner. The alternative is to make them
   read-only in the UI.
2. **Status label:** show the verdict when set, otherwise "In progress"? (Today the pill says IN PROGRESS for almost all.)
3. **Delete appliance** on the Details screen (reusing the existing prompts and service)? Recommended, since it has no UI today.
4. **Edit brand/model** (`PATCH` exists): out of scope unless requested.
5. **Saved-appliance intake:** confirm there is no sticker scan in that mode, and the read-only identity.
6. The confirm/complete UI is still deferred (§10), so `COMPLETED` stays rare.
7. Home Rev 3 was committed together with this phase as `9a6bda4` (they share files).
8. Offset paging can drift under concurrent updates (mitigated by dedupe). The chat caps at 500 messages (existing).

### 12.12 Proposed phases (stop for review after each)

| Step | Scope | Gate |
| --- | --- | --- |
| A | This audit + plan | User approves the plan and answers 12.11 |
| B | Penpot boards: `Appliance — 01 Details`, `01b Details (no history)`, `02 History`, `03 States` (loading, error, not available), `Intake — Saved appliance`, optional chat verdict banner. 375×812, Flex, 8px, ≥44px, WCAG AA | `approved` per board |
| C | Backend: `applianceId` + `sort` on `GET /diagnosis`, tests, OpenAPI, `CONTEXT.md` | typecheck + `npm test`; `test:db` only with approval |
| D | Client data layer: API function, normalize/parse helpers, hooks, Vitest (no UI files) | tsc, lint, Vitest |
| E | Details + History screens, route registration | Approved boards only |
| F | Intake saved-appliance mode (an approved logic addition to `DiagnosisIntakeForm`; existing paths untouched) | Approved board + diff review |
| G | Verification (emulator), `CURRENT_STATUS.md`, commit on request | User review |
