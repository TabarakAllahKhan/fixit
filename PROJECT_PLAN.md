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
  (brand, code, modelScope, sourceId).
- No appliance category or fixed appliance-type list, and no mandatory
  free-text appliance type. Model-scope identifiers (`TOP_LOAD`,
  `FRONT_LOAD`, `FRENCH_DOOR_BOTTOM_FREEZER`) are appliance-agnostic and come
  only from explicit USER statements.
- The persisted user-entered error code and symptom are sent to Gemini in
  every turn as a labelled "user-authored, unverified" intake block.
- Manual entry and sticker OCR share one intake contract (`POST /diagnosis`,
  `CreateDiagnosisInput`) and one form component.

## 10. Deferred features and future direction

- Richer chat presentation: parts, research evidence, citations, and the
  fix-confirmation / completion actions (the chat shows messages,
  troubleshooting steps and safety notices today).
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
| — | ↳ Brand logo V2 (Penpot Brand Assets), SVG + Reanimated logo replacing Lottie, icons and splash | Rev 4.1 committed and pushed (`10e60e9`); rev 5 + blink approved, committed (`58af8f7`, not pushed) |
| — | ↳ Design-token sync (`theme.ts` ↔ `tailwind.config.js`), `primary` → `brand` migration | Committed (`9f9a19e`, not pushed) |
| — | ↳ Auth: Welcome screen + shared Login/Signup screen with in-place tab switch and motion spec | Penpot boards 01–05 approved; committed (`9f9a19e`, not pushed); lint/typecheck pass; user-tested on a physical device |
| — | ↳ Remaining screens: Home, diagnosis intake, scan, chat, appliances, profile | Planned (each needs its own Penpot design + `approved`) |
| 4 | Backend contract freeze, local HTTP verification, final backend checkpoint | Planned |
| — | Release readiness: physical-device (Android + iOS) testing, iOS icon, auth/UI tests, `expo-doctor`, dependency advisories | Planned (no phase number assigned yet) |

Current progress, checkpoint state and known limitations: `CURRENT_STATUS.md`.
