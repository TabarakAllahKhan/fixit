# Fix-It — Current Status

Handoff snapshot. Read `CLAUDE.md` (rules), `PROJECT_PLAN.md` (product and phases) and this file at the start of every
session. Backend contracts are in `fixit-backend/CONTEXT.md`. Replace stale sections rather than appending; history
lives in Git. Do not trust this file blindly: check `git status`.

**Last updated:** 2026-12-08.

## 1. Git state

- Branch `feat/backend-setup` (upstream `origin/feat/backend-setup`, the only remote branch).
- `0b9e9ad` (backend: parts search, fix confirmation, session deletion) and `281fa1c` (app: deletion, fix
  confirmation, history UI) were committed 2026-12-08 on top of `f8cdc85`. **Not pushed.** Documentation follows them.
- `.claude/settings.json` has local changes that are deliberately not committed.
- `fixit-backend/flow-docs/` is local only. Obsidian vault `D:\fixit-vault` mirrors this file in `Project/`.
- Milestones: `96c1cc9` (Home issue grid), `22643eb` (§2a, EAS, the `flow-docs/` ignore and `app.json` entries),
  `14c0153` (Profile, dock), `9a6bda4` (Phase 3.3, Home Rev 3).

## 2. What exists now (frontend)

**Navigation:** `src/app/(app)/(tabs)/` (JS tabs) holds Home, Appliances, Diagnoses, Profile behind the in-flow
`FloatingTabBar` dock. Scan, intake, chat, new-appliance and `appliances/[id]` (Details, History) live in the parent
stack, so the dock hides there. Signed-out users go to `/welcome`.

**Auth (approved, phone-tested 2026-12-01):** Welcome + shared Login/Signup (`AuthFormScreen`, `useLoginForm`,
`useSignupForm`, `authMotion`). No password recovery. Auth hooks have no unit tests.
**Logo:** V2 rev 5 "Visor Appliance" with eye blink (`AuthLogoAnimation`, SVGs in `assets/brand/`).

**Home Rev 3 (approved 2026-12-02):** hero + two quick actions, Active diagnosis card, `PastDiagnosisSection` (2 newest
non-active sessions), `StartByIssue` (`?starter=<key>` mapped by `lib/symptom-starters.ts`). Three approved ambient
loops (scan beam, corner glow, IN PROGRESS dot) run only while Home is focused and stop under reduced motion; the Saved
Appliances empty-state logo float is a fourth loop. The Saved appliances grid and its delete menu left Home.
`diagnoses.tsx` lists sessions (`useDiagnosisHistory`, `GET /diagnosis`, 50 max); its own page design is still pending.

**Common issue grid (`96c1cc9`):** `approved` 2026-12-04, Penpot `Home — 06 Common issue grid (proposal)`.
`StartByIssue.tsx` is one divided 2×2 card. **Not run:** device or emulator. The captions "Motor & drum" and "Temp &
coil" are the user's wording.

**Phase 3.3 Appliance details + history (approved 2026-12-02; Penpot page `Appliance`, 12 boards):**
- Backend: `GET /diagnosis` accepts `applianceId` (owner-checked) and `sort=created|updated`.
- Client: `listApplianceDiagnoses`, hooks `useApplianceDetails` / `useApplianceHistory`, `lib/appliance-diagnoses.ts`;
  screens `appliances/[id]/index.tsx`, `[id]/history.tsx`, `SavedApplianceIntake`, `DeleteApplianceModal`.
- The chat mirrors `turn.progress` onto its session (`applyTurnProgress`). Delete cascades to sessions and messages.
- Refinements (in `14c0153`): no `+ Add` on Saved Appliances; icon derived on the frontend only
  (`lib/appliance-icon.ts`); `shadows.dock` token; dock (`FloatingTabBar.tsx`) has no active capsule, active tab in
  `brand`, Diagnoses icon `chatbubble-outline`; `ApplianceEmptyState.tsx` floating logo (`emptyMotion.float`, Penpot
  `Appliances — 02 … (Rev 2)` / `03 Empty state motion spec`). The Home Rev 3 boards still show the old dock.

**Profile + Change Password (`14c0153`; Penpot page `Profile`, boards `01`–`04` approved 2026-12-03):** avatar header,
totals (`useProfileStats`), account card, Change password (`(app)/change-password.tsx`, `useChangePasswordForm`, success
→ `signOut()`), Sign out. Local-only photo (`ProfileAvatarProvider`); the 28dp chat avatar has no Penpot board. Sheets:
`components/profile/BottomSheet.tsx` (`sheetMotion`, swipe to dismiss); the Android bottom-padding fix is **not
confirmed on a device**. `authenticatedRequest` does not retry a 401 `INVALID_CREDENTIALS`.

## 2a. Diagnosis Chat + voice-to-text (2026-12-03)

- Approved Penpot boards (page `Diagnosis Chat`): `Chat — 01`, `01b`, `02`, `03`, `04`/`04b`/`04c`; `05` is the states
  and motion reference. The mic listening pulse is **not yet listed** among the approved loops in `CLAUDE.md` §4.
- `diagnose/[id].tsx`: own app bar, assistant answer split into text / safe checks / parts bubbles (`assistantDetails`
  in `lib/diagnosis-chat.ts`), `TechnicianRequiredBanner`, closed footer, `ChatComposer` (no `maxLength`; over 4,000
  shows a counter and disables Send).
- Voice: `lib/voice-dictation.ts`, `hooks/useVoiceDictation.ts`, `diagnosis/MicButton.tsx`, `expo-speech-recognition`
  (loaded optionally). Tokens `radius.bubble`, `chatType`, `micMotion`. Not confirmed on a device.
- EAS: `eas.json` (`development` profile, internal APK) and `expo-dev-client`; build with `npx eas-cli@latest build
  --profile development --platform android`.
- Intake keyboard: `DiagnosisIntakeForm` and `SavedApplianceIntake` use `hooks/useKeyboardScroll.ts` (`KeyboardAvoidingView`, measured
  offset, scroll to end while the problem field has focus). The user confirmed the fix on an Android phone (form not
  recorded); iOS not run.

## 4. Backend and completed milestones

Phases 1–3.1 are committed and pushed: general appliance input, Gemini diagnosis with backend safety and outcome gate,
optional Groq research and parts (both off by default), sticker OCR (`POST /ocr/sticker`, local Tesseract), chat that
starts with `/initial-reply`, appliance delete with full history. Phase 3 was verified on the Android emulator
(2026-11-29); Phase 3.1 on 2026-11-30 (`test:db` 59/59 on `fixit-test`).

## 5. Verification

- Latest runs (2026-12-08): backend `npm test` 2,178/2,178, `typecheck` and `typecheck:test`; frontend Vitest 167/167,
  `tsc --noEmit` and `eslint src` (`expo lint` last run 2026-12-07). `git diff --check` clean.
- Device: only the §11 Android scenarios. **Not run:** `test:db`, migrations, live OCR, iOS, TalkBack.
- `updatedAt` stamping on turn updates (History sort) is pinned structurally only; runtime proof needs `test:db`.

## 6. Databases

`fixit-test` is the isolated DB-test target (guard allowlist). The development Neon DB has 7 migrations, no drift and no
seed run. Throwaway accounts there: `ocrcheck_…` (2 test diagnoses) and `p31v…` (empty). It is production-bound: no
migrations, seeds, `test:db` or destructive SQL without separate approval (explain, inspect read-only, back up, ask).

## 7. Outstanding bugs, warnings and gaps

- **Add appliance:** with `+ Add` removed there is no clear way to add a new appliance from Saved Appliances (the intake
  and scan flows still create one). Decision needed.
- **iOS:** still uses the template `assets/expo.icon`, not the Fixit logo.
- **Chat:** does not show research citations or a NEEDS_PART / TECHNICIAN_REQUIRED "complete" action; back from the chat
  returns to the previous stack screen.
- **FormMessage contrast:** auth and other screens still use `error` text on `error-soft`, below AA. The chat uses its
  own `ChatErrorNotice` with `error-strong`.
- **Auto-completion (§9):** "runs / works fine" and "back to normal" need a whole-appliance subject
  (`WHOLE_APPLIANCE` in `orchestrator.ts`; other subjects, e.g. "the temperature", do not auto-confirm). Known limit,
  left on purpose: "I checked the compressor and it runs fine" is still EXPLICIT (ambiguous pronoun). Older quirk:
  "It is back to normal" reads as a step failure ("it is back"); "It's …" confirms.
- **Safety gate:** escalated two ordinary test messages (kettle cut-out, fridge frost); may be over-cautious.
- **Gemini 503 (observation, future reliability work):** `gemini-3.5-flash-lite` intermittently returned high-demand
  503s on 2026-12-07; manual retries succeeded. Code review found no request storm, application retry or unintended
  duplicate call, and SDK retries are disabled. Google-side model capacity is the leading, unconfirmed explanation.
- **OCR / device:** accuracy measured on one real photo; Tesseract data downloads from jsDelivr on first use; `sharp`
  not run on Linux; real camera sticker photo, HEIC from the iOS gallery and long conversations not tested.
- **Penpot wording:** `Profile — 03 … b` password hint differs from the app ("Use at least 8 characters.").
- **Metro:** a stale API URL can't reach the backend. On the emulator use `adb reverse tcp:3000 tcp:3000` and
  `EXPO_PUBLIC_API_URL=http://127.0.0.1:3000`.
- `npm install` reports 3 moderate advisories; `expo-doctor` not run.

## 8. Next action

1. Device-test §9 and §10; check the Home issue grid, chat layout and voice dictation on the phone.
2. The user will give further password-related guidelines; wait for them before more password changes.
3. Device-test Profile, both sheets (3-button navigation), swipe to dismiss, the photo picker and account switching, the
   Home and chat avatars, and Change Password on a throwaway account.
4. Run Phase 3.3, Home Rev 3, the new dock and the empty state (blink + float) on a device. The empty state needs an
   account with no saved appliances.
5. Run `npm run test:db` (needs approval) to prove `updatedAt` stamping.
6. Update the Home Rev 3 Penpot boards to the new dock, draw a chat-avatar board, and decide how users add an appliance
   without `+ Add`.
7. Pending design: the Diagnoses tab page and the Appliances list redesign follow-ups.

## 9. Diagnosis auto-completion (2026-12-04): committed, **not device-tested**

**Approval:** the user approved Penpot `Diagnosis Chat` boards `Chat — 06`, `06b`–`06h` on 2026-12-04. Page has two
overlapping copies of board 06 (a timed-out call applied late); not removed.

**Rules:** a clear user statement (`classifyResolution`) issues the single-use challenge whatever Gemini answers; safety
restrictions and a technician escalation win. `progress.resolution` → the app auto-submits to `/confirm`; any other
challenge shows the card. TECHNICIAN_REQUIRED gets no challenge and `/confirm` rejects it. NEEDS_PART, UNRESOLVED may
complete. Reopened chats and the first reply only offer, never auto-confirm.

**Verification:** §5, plus Android `expo export`. Hook tests mock React; no screen rendering tests.
**Next:** restart the backend and device-test (auto-confirm, card, Not yet, offline retry, expiry, reopen, Part needed,
Technician required, keyboard/scroll/voice, Home / appliance / history labels).

## 10. Diagnosis Session Deletion (2026-12-07): committed, not device-tested

**Objective:** `DELETE /diagnosis/:id` permanently deletes one owned session and its messages, in any status, never the
appliance, other sessions or reference data. No migration.

**Phase A — Backend (done):** `deleteSession` in the diagnosis service, controller and route (limiter
`diagnosis-write`), OpenAPI (9 diagnosis operations), `CONTEXT.md` §4/§5, SetNull wording fixed in
`DATABASE_DESIGN.md` and the git-ignored, local `sequence-diagrams.md`. The HTTP tests cover the controller.
**Independent Opus review of Phase A (user-reported 2026-12-07): "Approved with concerns"**, meaning the concurrency
items below, chiefly the possible concurrent `deleteSession` / `deleteAppliance` deadlock. Not fixed.
**Concurrency (reasoned from code, READ COMMITTED; not proven at runtime, needs `test:db` approval).** Turn writers
update the session row before any `message.create`, so a delete leaves no orphan messages. Open, do not "fix" without
approval:
- A session delete racing the delete of its appliance can deadlock (appliance delete removes messages before it locks
  the sessions). Postgres would abort one transaction → likely 500, rolled back, retry works.
- A writer that loses to a delete returns **409 `SESSION_CLOSED`** (turn path: `latest?.status !== OPEN` on a null row;
  `/confirm` → `INVALID_FIX_CONFIRMATION`; `/complete` → `SESSION_CLOSED`), not 404.
- The Gemini call runs before the transaction, so a delete during a turn wastes that provider call.
- `/initial-reply` shares an in-process in-flight promise per session; a delete mid-flight just fails it as above.

**Phase B — Penpot design.** **Approval:** the user replied `approved` on 2026-12-07 to page `Diagnosis Chat`, boards
`Delete — 01`–`12` (no separate "Diagnoses" page exists). Approval covers the `⋮` buttons, menu, modal, toast and
unavailable state; the screens behind them are simplified redraws, not a restyle. Board 12 holds the behaviour rules.
Accepted: copy adds "This cannot be undone."; list gaps stay 12px; an unsent draft is lost when board 10 replaces a
chat.

**Phase C — Frontend (done 2026-12-07, not device-tested)**
- Rules in `lib/diagnosis-deletion.ts`. `⋮` is on Home, Diagnoses and appliance history cards and in the chat header
  (appliance Details keeps its chevron).
- Lists filter deleted ids; History also refetches page 1 (total and paging). `useFixConfirmation` gained an optional
  `onConfirmError`. In chat, a missing session now shows board 10 instead of the old error + retry.

**Verification:** §5, plus Android `expo export`. No screen or hook rendering tests. **Not run:** device or emulator,
manual API calls, `test:db`, live Gemini.
**Next:** restart the backend and device-test every entry point, menu position (Android edge-to-edge, near the dock),
cancel / Back, offline retry, chat delete (also while replying) and the toast.

## 11. Parts search (2026-12-07): A–C accepted, Android-tested, committed

Behaviour: `CONTEXT.md` §12. Opus review items M1–M3, R1, R2, R4, R5 of Phase A applied (R3, R6 not). Report:
`C:\Users\Sonic\.claude\plans\pasted-content-id-2deb-invest-piped-sutton-of-b66f70c7-21ed-49f1-98b8-1c16ac62f806.md`
**Accepted:** A, deterministic intent and backend handling; B, Gemini prompt and tool description; C, corrections to
compatibility classification, duplicate-URL evidence and listing wording. Tests: §5.
**Final live check (user-reported):** no regressions; results varied, so some original failing inputs did not recur.
No live approval carries to a new session.
**Physical Android (user-reported):** Samsung RF28T5001SR chat → parts request → real Groq search for defroster parts →
listings with compatibility labels and clickable links; no false compatibility claim seen. A separate LG WM3400CW
diagnosis escalated to `TECHNICIAN_REQUIRED` (electrical work): a passed safety case, not proof of normal flows.
**Config:** the schema default is `PARTS_PROVIDER=none`. The development `.env` sets `groq_browser` for live testing
(user-reported); production enablement is a later deployment decision.
**Untested:** most cue / exclusion words, page-wide negation, longer-over-shorter duplicate text, plural names.
**Limits:** Groq did not apply `include_domains` and returned no search-result text. English wording rules: a fit
statement split across lines, or a plural part name, is under-claimed; other "found it" phrasings may pass; a "does
not fit" anywhere on a page still gives `UNKNOWN`. In L1 an explicit request still got "a few safe checks are needed"
with a troubleshooting question and no technician note. Default retry allows two Groq calls per lookup. "How do I
replace it?" after an unflagged restricted request reaches Gemini. A forced call with no known part makes Gemini
supply one; Gemini's `component` is searched even if the user named another.
**Next:** D, optional "Find parts" action (Penpot + `approved` first), is not authorized.
