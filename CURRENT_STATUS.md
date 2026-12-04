# Fix-It — Current Status

Handoff snapshot. Read `CLAUDE.md` (rules), `PROJECT_PLAN.md` (product and phases) and this file at the
start of every session. Backend contracts are in `fixit-backend/CONTEXT.md`. Replace stale sections
rather than appending; history lives in Git. Do not trust this file blindly: check `git status`.

**Last updated:** 2026-12-04.

## 1. Git state

- Branch `feat/backend-setup` (upstream `origin/feat/backend-setup`, the only remote branch).
- HEAD `22643eb`. Uncommitted: `.claude/settings.json` (kept local), this file, `StartByIssue.tsx`,
  `symptom-starters.ts`. The user asked to commit and push (2026-12-04); Claude Code's permission check blocked it.
- `22643eb` includes files earlier kept local: `fixit-backend/.gitignore` (`flow-docs/`) and the `app.json`
  `android.package`, web `bundler` and EAS entries.
- `fixit-backend/flow-docs/` is local only. Obsidian vault `D:\fixit-vault` mirrors this file in `Project/`.

| Commit | Milestone |
| --- | --- |
| `22643eb` | Pushed. Diagnosis chat redesign, voice dictation (2a), intake keyboard fix (2b), EAS setup, docs |
| `21277ae` | Pushed. Docs: profile commit hash |
| `14c0153` | Pushed. Profile + Change Password, device-only profile photo, 401 retry fix, dock and empty-state change, docs |
| older | `9a6bda4` (Phase 3.3 + Home Rev 3) and earlier: see `git log` and `PROJECT_PLAN.md` |

## 2. What exists now (frontend)

**Navigation:** `src/app/(app)/(tabs)/` (JS tabs) holds Home, Appliances, Diagnoses, Profile behind the
in-flow `FloatingTabBar` dock. Scan, intake, chat, new-appliance and `appliances/[id]` (Details, History)
live in the parent stack, so the dock hides there. Signed-out users go to `/welcome`.

**Auth (approved, user-tested on a phone 2026-12-01):** Welcome, and one shared Login/Signup screen
(`AuthFormScreen`, tab pill switches in local state, no navigation). Form logic lives in `useLoginForm`
and `useSignupForm` (validation, normalization, double-submit guard, field errors, 900 ms success then
`finishSignUp()`). Password recovery is not available. Motion is in `authMotion`, UI thread, skipped under
reduced motion. Auth hooks have no unit tests.

**Logo:** V2 rev 5 "Visor Appliance" with eye blink (`AuthLogoAnimation`, SVGs in `assets/brand/`).
Changes go through the Penpot Brand Assets board and need `approved`.

**Home Rev 3 (approved 2026-12-02):** hero + two quick actions, Active diagnosis card, `PastDiagnosisSection`
(2 newest non-active sessions), `StartByIssue` (`?starter=<key>` mapped by `lib/symptom-starters.ts`).
Three approved ambient loops (scan beam, corner glow, IN PROGRESS dot; the Saved Appliances empty-state logo float is a fourth, see §2) run only while Home is focused and
stop under reduced motion. The Saved appliances grid and its delete menu left Home. `diagnoses.tsx` lists
sessions (`useDiagnosisHistory`, `GET /diagnosis`, 50 max); its own page design is still pending.

**Common issue grid (uncommitted):** the user replied `approved` on 2026-12-04 to Penpot
`Home — 06 Common issue grid (proposal)`. `StartByIssue.tsx` is now one divided 2×2 card (icon tile, arrow,
title, caption; no shadow); the `temperature` label is "Not heating" (starter text unchanged). `tsc`,
`expo lint`, Vitest 141/141 pass. **Not run:** device or emulator (watch the press shrink beside dividers).
The captions "Motor & drum" and "Temp & coil" are the user's wording, though not every appliance has these.

**Phase 3.3 Appliance details + history (approved 2026-12-02; Penpot page `Appliance`, 12 boards):**
- Backend: `GET /diagnosis` accepts `applianceId` (UUID, owner-checked, 404 `APPLIANCE_NOT_FOUND`) and
  `sort=created|updated`. No migration, no index. Sessions group by `applianceId`.
- Client: `listApplianceDiagnoses`; `createDiagnosisSession` accepts the saved-appliance body
  (`applianceId`, `errorCode`, `symptom`, never brand/model); hooks `useApplianceDetails` and
  `useApplianceHistory` (20 per page, dedupe); `lib/appliance-diagnoses.ts`.
- Screens: `appliances/[id]/index.tsx`, `[id]/history.tsx`, `SavedApplianceIntake` (used by `diagnose/new`
  when `applianceId` is valid; `DiagnosisIntakeForm` and the sticker path untouched),
  `TechnicianRequiredBanner` in the chat, `DeleteApplianceModal` (names the appliance and states the cascade).
- The chat mirrors `turn.progress` onto its session (status/verdict) to show the banner.
- Delete removes the appliance, its sessions and messages in one transaction (by design since 3.1).
- Device-test refinements (2026-12-02): no `+ Add` on Saved Appliances; plain `#176B5B` outlined icons with
  `gap-4`; icon derived on the frontend only (`lib/appliance-icon.ts`, plug fallback, no category column);
  single-line "DIAGNOSES" label; delete caption grammar (`formatDeleteWarning`); `shadows.dock` token
  (theme.ts + tailwind.config.js) plus the `#E7ECE8` dock border.
- **After `9a6bda4` (committed in `14c0153`; user-authorized 2026-12-02 to implement after the Penpot fix):**
  - Bottom nav (`FloatingTabBar.tsx`): the green active capsule and its fade are removed (and the unused
    `homeMotion.dock` token); the active tab shows an outlined icon and label in `brand`, the rest stay
    secondary. Home and Profile keep outlined icons when active. The Diagnoses icon is now a chat bubble
    (`chatbubble-outline`). Size, border and shadow are unchanged.
  - Saved Appliances empty state: new `ApplianceEmptyState.tsx` (replaces the inline card). `AuthLogoAnimation`
    at 68 (own idle blink) floats up 8px and back (`emptyMotion.float` in `theme.ts`, 1600 ms each way) via
    `useLoopingValue`: focus-only, UI thread, rests under reduced motion. No white card; the block is centered
    in the free space with `gap-4`. `ApplianceListView` grows its content when the list is empty.
  - Penpot (Appliance page): `Appliances — 02 Saved list empty (Rev 2)` and `03 Empty state motion spec` (the
    float loop). The `01 Saved list (Rev 2)` and `02` boards carry the new dock. The user authorized
    implementation after the fix, with no separate `approved` message.
  - **Not updated:** the Home Rev 3 Penpot boards still show the old capsule and clipboard icon.
  - Verified: `tsc`, `expo lint`, Vitest 110/110. **Not run:** emulator or device (the float, blink and dock
    are unseen on a phone).
**Profile + Change Password (2026-12-03, committed `14c0153`; Penpot page `Profile`: `01 Default`,
`02 Change Password`, `03 States & Compact` a/b/c, `04 Motion Spec`):**
- Approvals: the user replied `approved` to `01`, `02`, `03` and the sheet motion spec. Later changes were
  specified by the user in chat (no separate `approved`): no Cancel button, swipe to dismiss, bottom padding,
  notice wording. The Home photo board `Home — 05 Header with profile photo (proposal)` was shown and the
  user then asked to implement it.
- Profile tab: no native header; avatar header, appliance and diagnosis totals (`useProfileStats`, server
  `total`, dash when unknown), account card, Change password, Sign out.
- Local photo: `ProfileAvatarProvider`, `Paths.document/profile-avatar-<userId>.jpg`, never uploaded. Shown on
  Profile, the Home header and beside user messages in chat. **The 28dp chat avatar has no Penpot board.**
- Sheets (`components/profile/BottomSheet.tsx`, `sheetMotion`): 240 ms slide and fade, swipe down
  (`Gesture.Pan`, > 60dp or > 500dp/s), backdrop tap or Android back; swipe is off while signing out. The Modal
  has its own `SafeAreaProvider`; bottom padding is `max(inset, 56)` on Android and 24 elsewhere.
- `(app)/change-password.tsx` + `useChangePasswordForm`; success calls `signOut()`, so the guard lands on
  `/welcome`. The notice says other sessions may take up to 15 minutes to expire.
- `authenticatedRequest` no longer refreshes or retries on a 401 `INVALID_CREDENTIALS`.
- Device: the user saw the sheet buttons clipped by Android's navigation bar; the padding fix is **not yet
  confirmed on a device**.

## 2a. Diagnosis Chat + voice-to-text (2026-12-03)

**Approvals (2026-12-03, Penpot page `Diagnosis Chat`):** `Chat — 01`, `01b`, `02`, `03`, `04` (errors,
over-limit, keyboard; variants 04/04b/04c). After approval the user asked for one change on `02` (Send is
active whenever text is present), made in Penpot. `03b` matches the open-session banner behaviour; `05` is the
states and motion reference, followed for the waiting/error states. The mic listening pulse was requested by the
user; it is **not yet listed** among the approved loops in `CLAUDE.md` section 4.

- Screen `diagnose/[id].tsx`: own app bar (`headerShown: false`), sender rows above bubbles, one assistant
  answer split into text / safe checks / parts bubbles (6px), banner for `TECHNICIAN_REQUIRED` including closed
  sessions, closed footer, `ChatComposer`. `load`, `generateFirstReply` and `send` are unchanged.
- Parts: `assistantDetails` now reads `metadata.parts` (http(s) links only, hidden on safety replies).
- No `maxLength` on the input any more: text is never cut; over 4,000 shows a counter and disables Send.
- Voice: `lib/voice-dictation.ts`, `hooks/useVoiceDictation.ts`, `diagnosis/MicButton.tsx`. `en-US`,
  interim results, on-device on Android when the model is installed, Send during listening only stops.
  The module is loaded optionally, so an older build opens the chat and shows "not available" on mic tap.
- `expo-speech-recognition` ^58.1.2; `app.json` plugin with both permission descriptions.
- Tokens: `radius.bubble` 20, `chatType` 15/22, `micMotion`.
- Verified: `tsc`, `expo lint`, Vitest 141/141 (16 files), Android `expo export`, resolved config has
  `RECORD_AUDIO`. **Not run:** emulator, device, real speech recognition, iOS, TalkBack.
- Later fixes after the user's phone check: explicit bubble and composer radii (composer 24), voice notices
  clear after 5 s, muted mic when the module is missing. **Not confirmed on a device.**
- EAS is set up: `eas.json` (`development` profile, internal APK) and `expo-dev-client`. Build with
  `npx eas-cli@latest build --profile development --platform android`.

## 2b. Intake keyboard avoidance (2026-12-03)

- `DiagnosisIntakeForm` and `SavedApplianceIntake` use `hooks/useKeyboardScroll.ts`: `KeyboardAvoidingView`
  (`height` on Android, `padding` on iOS) with a measured `keyboardVerticalOffset`, scroll to the end while the
  problem field has focus, extra bottom padding, and no drag-to-dismiss on Android.
- **The user tested it on a physical Android phone and confirmed it is fixed.** Which of the two forms was
  tried is not recorded. iOS not run.
- Verified: `tsc`, `expo lint`, Vitest.

## 3. Rules that bite (details in `CLAUDE.md`)

- No appliance category anywhere. UI is designed in Penpot first and needs `approved` before code.
- Token sync: `theme.ts` and `tailwind.config.js` change together; no hex in migrated components.
- NativeWind: `Pressable` base styles go in `className`; no `cssInterop` on Reanimated; `darkMode: 'class'`.
- Never stage, commit or push without explicit approval; stage explicit paths only.
- The development Neon DB is production-bound: no migrations, seeds, `npm run test:db` or destructive SQL
  without separate explicit approval (explain, inspect read-only, back up, then ask).

## 4. Backend and completed milestones

Phases 1–3.1 are committed and pushed: general appliance input, Gemini diagnosis with backend safety and
outcome gate, optional Groq research and parts (off by default), sticker OCR (`POST /ocr/sticker`, local
Tesseract), chat that starts with `/initial-reply`, appliance delete with full history. Phase 3 was verified
on the Android emulator (2026-11-29); Phase 3.1 on 2026-11-30 (`test:db` 59/59 on `fixit-test`).

## 5. Verification (2026-12-03, code committed as `14c0153`)

| Check | Result |
| --- | --- |
| Frontend `tsc`, `expo lint`, Vitest | Pass, pass, 121 tests (15 files) |
| Android `expo export` | Pass (last run after the retry and notice fixes) |
| Backend `typecheck`, `npm test` | Not re-run (no backend source change); last pass 2026-12-02, 1,995 tests |
| `npm run test:db`, migrations, live AI/OCR, live password change | Not run |
| Assistant-run emulator or device check | **Not run** (Profile, sheets, photo picker, Home and chat avatar, dock, empty state, Home Rev 3) |
| iOS, 360×640 / large screens, large font scale, TalkBack, reduced-motion toggle | Not run |
`updatedAt` stamping on turn updates (History sort) is pinned structurally only; runtime proof needs `test:db`.
## 6. Databases

`fixit-test` is the isolated DB-test target (guard allowlist). The development Neon DB has 7 migrations, no
drift and no seed run. Throwaway accounts there: `ocrcheck_…` (2 test diagnoses) and `p31v…` (empty).

## 7. Outstanding bugs, warnings and gaps

- **Add appliance:** with `+ Add` removed there is no clear way to add a new appliance from Saved Appliances
  (the intake and scan flows still create one). Decision needed.
- **iOS:** still uses the template `assets/expo.icon`, not the Fixit logo.
- **Chat:** does not show research citations or confirm/complete actions (backend supports them); back
  from the chat returns to the previous stack screen.
- **FormMessage contrast:** auth and other screens still use `error` text on `error-soft`, below AA. The chat
  uses its own `ChatErrorNotice` with `error-strong`.
- **Safety gate:** escalated two ordinary test messages (kettle cut-out, fridge frost); may be over-cautious.
- **OCR:** accuracy measured on one real photo; Tesseract data downloads from jsDelivr on first use;
  `sharp` not run on Linux.
- **Device:** real camera sticker photo, HEIC from the iOS gallery, long conversations not tested.
- **Penpot wording:** `Profile — 03 … b` shows "Password must be at least 8 characters"; the app says "Use at
  least 8 characters."
- **Metro:** a stale API URL can't reach the backend. On the emulator use `adb reverse tcp:3000 tcp:3000` and
  `EXPO_PUBLIC_API_URL=http://127.0.0.1:3000`.
- **Docs conflict:** `sequence-diagrams.md` and `DATABASE_DESIGN.md` still say deleting an appliance keeps its
  sessions (SetNull); the code deletes them. `npm install` reports 3 moderate advisories; `expo-doctor` not run.

## 8. Next action

0. Check the new Home issue grid, chat layout and voice dictation on the phone.
1. The user will give further password-related guidelines; wait for them before more password changes.
2. Device-test Profile, both sheets (3-button navigation), swipe to dismiss, the photo picker and account
   switching, the Home and chat avatars, and Change Password on a throwaway account.
4. Run Phase 3.3, Home Rev 3, the new dock and the empty state (blink + float) on a device. The empty state
   needs an account with no saved appliances.
5. Run `npm run test:db` (needs approval) to prove `updatedAt` stamping.
6. Update the Home Rev 3 Penpot boards to the new dock, draw a chat-avatar board, and decide how users add an
   appliance without `+ Add`.
7. Pending design: the Diagnoses tab page and the Appliances list redesign follow-ups.
