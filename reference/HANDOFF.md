# Workout Wise — Project Handoff

Last updated: 2026-12-31

## Project
- **Workout Wise** is a personal, mobile-first Progressive Web App built with React 19, TypeScript 5.8, Vite 6, Tailwind CSS 3.4, React Router 7 (`HashRouter`), Zustand 5, and Firebase 12 (Auth, Firestore, Storage).
- The app is designed for private personal use—no public profiles, teams, billing, admin tools, or shared cloud catalogs.
- It remains fully usable offline and signed out (`localStorage` + PWA caching + versioned JSON backup/restore), with optional Google sign-in for UID-scoped cloud sync.

## Branch & Deployment State
- **`main`** (active primary branch, `390fc26` prior to this docs commit, synced with `origin/main`): Now the primary deployed branch for GitHub Pages at `https://frankm77.github.io/Workout-Wise/`. `package.json` remains at `1.1.0` (latest release tag `v1.1.0` at `bb66c5c`).
- **GitHub Actions CI/CD** (`.github/workflows/pages-preview.yml`, workflow name `Deploy GitHub Pages`, updated in `ba0c8fe`): Triggers automatically on pushes to `main` (and `workflow_dispatch`), building with `npx vite build --mode gh-pages` and deploying `dist/` via `actions/configure-pages@v5`, `actions/upload-pages-artifact@v3`, and `actions/deploy-pages@v4`.
- **`preview/gym-test`**: Merged into `main` in `1f772b1` (`Merge preview/gym-test: iOS scroll lock, removeSet, and Replace Exercise`) and is no longer the active CI deployment trigger.

## Completed & Verified on `main`

### iOS PWA Scroll Lock & Viewport Fix (`6dbc9ed` → merged in `1f772b1`)
- Replaced un-ref-counted `prevOverflow` handling with a ref-counted, idempotent `acquireScrollLock()` utility (`src/utils/scrollLock.ts`) that strictly removes inline `overflow` from both `document.documentElement` and `document.body` once the last open modal closes or unmounts.
- Wired `acquireScrollLock()` into `src/components/ui/BottomSheet.tsx` (backing all bottom sheets) and `src/components/modals/ExerciseHowToModal.tsx`, storing `onClose` in a ref so the lock effect only depends on `isOpen` and adding `overscroll-contain` to scrollable modal bodies.
- Switched `html`, `body`, `#root` (`index.html`, `src/index.css`) and the app shell (`src/App.tsx`) to `min-height: 100dvh` with `overflow-x: clip` (instead of `overflow-x: hidden`) and anchored `#ios-haptic-trigger` at `top-0 left-0`.

### Remove Set Action (`6dbc9ed` → merged in `1f772b1`)
- Added `removeSet(instanceId, setNumber)` in `src/stores/slices/sessionSlice.ts` and `src/stores/slices/types.ts` with a minimum-1-set guard (`sets.length > 1`), sequential `1..N` set re-indexing, updated `plannedSets`, preserved completed sets, optimistic cloud active-workout sync, and unchanged `completedSets`-only recovery math.
- Upgraded `src/components/modals/ExerciseLogModal.tsx` to compact set rows with subtle trash-icon remove controls on uncompleted set rows when `sets.length > 1`, transitioning smoothly to the effort rating view when removing the last uncompleted set completes the exercise.

### Fitbod-Style Replace Exercise — `PlanView` & Active Workout (`e5dfc90` → merged in `1f772b1`)
- **Shared Seeding Helper**: Extracted `buildWorkoutExercise` in `src/engine/workoutGenerator.ts` so workout generation and exercise replacement share identical `progressions` lookup, location equipment filtering, `locationCapLb` caps, and `adaptationNote` composition.
- **Shared Picker (`src/components/modals/ReplaceExerciseSheet.tsx`)**: Built on `BottomSheet.tsx` (inheriting ref-counted `acquireScrollLock()` and `overscroll-contain`). Defaults to exercises matching the target's primary muscle group and available at the active location, includes search and an **All Exercises** toggle, excludes the current exercise, deprioritizes and flags duplicates (`Already in workout`), and previews saved `progressions` targets (with `(capped)` indicator when limited by location inventory). `Escape` in `ExerciseLogModal.tsx` is scoped to close only the top-most sheet.
- **Mid-Session Replacement**: Added `replaceExercise(instanceId, newExerciseId, options?)` in `src/stores/slices/sessionSlice.ts` (swaps in place preserving `instanceId` and set count, guards against silently discarding completed sets via `has_completed_sets`, syncs `activeWorkout`, leaves `history` and 168h recovery untouched). Marks manual swaps with `isCustomSwap` so `setDailyReadinessRating(..., { startSession: true })` in `src/stores/slices/recoverySlice.ts` preserves pre-start swaps through the pre-workout check-in.
- **Pre-Session Replacement in `PlanView`**: Added `src/views/plan/PlanLineupCard.tsx` wired into `src/views/plan/usePlanViewState.ts` and `src/views/PlanView.tsx` with per-row **Replace** buttons (`Logged` badge once sets are completed) and **Reset swaps**. Persisted pinned overrides in `PlanSettings.exerciseSlotOverrides` (`src/models/types.ts`, round-tripped in `src/mappers/firestoreMappers.ts`), added `replacePlanExercise` / `clearPlanExerciseOverrides`, and updated `generateAdaptiveWorkout` to honor compatible overrides on subsequent `Start Workout` sessions while strictly preserving `no_equipment` bodyweight-only safety.

### Versioned Export / Restore JSON Backup Card (`390fc26`)
- **Schema & Validation (`src/utils/backup.ts`)**: Versioned payload (`schemaVersion: 1`, `app: 'workout-wise'`, UTC `exportedAt`, and `data` covering `plan` with `exerciseSlotOverrides`, `equipmentInventory`, `customEquipment`, `progressions`, `activeWorkout`, `completedWorkouts`, plus optional `dailyReadinessByDate` and `focusOverride`). Pure `exportBackupPayload` strips inline `pendingPhotoDataUrl` blobs so backups stay compact and portable; `parseAndValidateBackup` validates JSON syntax, app ID, schema version, and required top-level fields with clear user-facing errors.
- **Local-Only Store Restore (`restoreBackup` in `src/stores/slices/syncSlice.ts` / `types.ts`)**: Replaces local persisted state while keeping `plan.locationEquipment`, `exerciseSlotOverrides`, `locationCapLb`, and `focusOverride` consistent, and immediately recomputes 168-hour recovery readiness from the restored `completedWorkouts` (generating a fresh session when `activeWorkout` is `null`). Does **not** silently overwrite Firestore when signed in.
- **UI (`src/views/plan/DataBackupCard.tsx`, wired into `src/views/PlanView.tsx`)**: Matches `AccountSyncCard` / `PlanLineupCard` styling with **Export JSON** (`workout-wise-backup-YYYY-MM-DD.json`) and **Restore JSON** (`<input type="file" accept="application/json,.json" />`), inline dismissible `role="alert"` error feedback for invalid files, and a two-step `BottomSheet` confirmation previewing export date, schema version, completed workout count, active workout status, and local-replace warning before applying.

## Core Architecture & Earlier Implemented Scope (Baseline through `8d98362`)

### Firebase Setup, Auth, Offline Behavior & Sync Status
- **Initialization & Emulators** (`src/firebase.ts`, `firebase.json`, `.env.example`): Optional Firebase Auth, Firestore (`persistentLocalCache` / `persistentMultipleTabManager`), and Storage. Connects to local Auth (`9099`), Firestore (`8080`), and Storage (`9199`) emulators when `VITE_USE_EMULATORS=true`.
- **Auth & Sync Layer** (`src/stores/authStore.ts`, `src/services/workoutSyncService.ts`, `src/mappers/firestoreMappers.ts`): Optional Google Sign-In (`signInWithPopup`); clean cloud workout history on first sign-in (demo workouts/progressions never uploaded); clean sign-out isolation restoring guest state; `shouldAcceptRemoteUpdate` reconciliation; strict `undefined` stripping; UTC `.toISOString()` timestamp normalization with safe `''` fallback for malformed `completedAt`; aligned `sourceWorkoutId ?? workout.id` keys across unbounded `168h+1h` recovery window and paginated History (`HISTORY_PAGE_SIZE = 25`); `locationCapLb` and `exerciseSlotOverrides` round-trip serialization; `focusOverride` clearing on remote workout mismatch or `workoutFormat` change.
- **Security Rules** (`firestore.rules`, `storage.rules`): UID-scoped owner-only access (`users/{uid}/...`), create-only immutable completed workout docs requiring non-empty completed sets, and owner-only Storage rules enforcing image MIME types and a 5 MB cap.
- **Sync-Status Wording** (`src/utils/syncStatusDisplay.ts`, `src/views/plan/AccountSyncCard.tsx`, `src/components/ui/SyncStatusBadge.tsx`): Clear distinction between signed-out online (`Local Only` / `Saved on this device.`), signed-out offline (`Offline · Local Only`), signed-in synced (`Cloud sync: synced`), pending writes (`Syncing` / `Offline · changes queued`), and non-alarming error/auth-paused states.

### Workout Completion, 168h Recovery & Daily Check-In UX
- **Completion-Only Recovery & 168h Engine** (`src/engine/recoveryEngine.ts`, `src/stores/slices/sessionSlice.ts`, `src/data/exercises.ts`): Sets/effort logs never mutate Recovery; completing a workout updates Recovery once using only `completed === true` sets with `wk-${crypto.randomUUID()}` IDs and create-only idempotency. Unified `RECOVERY_LOOKBACK_HOURS = 168` (`120h` acute decay + `168h` rolling MRV hard-set window), muscle-specific `MUSCLE_DECAY_HOURS` (`24–48h`), per-exercise `fatigueFactor` (`0.8–1.3`), rolling 168h hard-set penalty (`effortRating >= 7`, soft threshold `16`, max `25%`), compound systemic bleed (`7%` at `effortRating >= 8`, capped at `22%`), multiplicative 1–5 daily readiness check-in (`-10%` to `+10%`, clamped `[12, 100]`), and `Number.isFinite` timestamp sorting without mutating history.
- **Check-In UX** (`src/components/modals/DailyReadinessSheet.tsx`, `src/views/WorkoutView.tsx`, `src/views/RecoveryView.tsx`): Pre-workout 1-tap sheet on fresh sessions (`setDailyReadinessRating(..., { startSession: true })`, bypassed when resuming), mid-session `Feeling: X/5` header pill, and streamlined read-only summary chip + `Edit` trigger in `RecoveryView`.

### Workout Generator, Equipment Catalog, How-To & Design System
- **Generator & Progression Guards** (`src/engine/workoutGenerator.ts`, `src/stores/slices/progressionSlice.ts`): Deterministic readiness ranking with `exercise.id` tie-breaking, `workoutFormat: 'full_body'` routing (`overallScore >= 68`), multi-equipment `usesGear`, `weights_lb`-only location caps (`plates_lb` never caps barbells), preserved progression notes, and `locationCapLb` downgrade guard that still allows genuine PR gains.
- **Equipment & How-To** (`src/data/equipmentCatalog.ts`, `src/components/modals/CustomEquipmentModal.tsx`, `src/components/modals/ExerciseHowToModal.tsx`, `src/data/exerciseVideos.ts`): 74 standard items across 9 categories, per-location variable resistance configs, strict `no_equipment` bodyweight constraint, custom equipment with offline compressed photo queuing (`pendingPhotoDataUrl`) & auto-upload, and curated `youtube-nocookie.com` How-To videos (`autoplay=0`) with offline written instructions.
- **Design System & Modular Architecture**: Two-tier semantic CSS tokens (`src/styles/tokens.css`, `tailwind.config.js`), reusable UI primitives (`src/components/ui/{Card,Button,Pill,index}.ts(x)`), sliced Zustand store (`src/stores/slices/*`, 46-line `useWorkoutStore.ts` composition root), and modular `src/views/plan/*` components.

## Data Persistence Notes (Current Live Deployment)
- The live GitHub Pages app currently runs in signed-out **`Local Only`** mode backed by Zustand `localStorage` (`workout-wise-store-v1`), Workbox service worker caching, and portable Export / Restore JSON backups (`workout-wise-backup-YYYY-MM-DD.json`).
- WebKit storage remains origin-isolated (Safari tab vs. installed Home Screen PWA keep separate storage) and subject to explicit site-data clears; the JSON backup card now provides a zero-cost manual portability and recovery path until Firebase cloud sync is configured.

## Verification

### Automated Checks Completed (2026-12-31 on `main` @ `390fc26`)
- **ESLint** (`./node_modules/.bin/eslint .`): **PASS** (`0` errors, `0` warnings)
- **Vitest Unit & Store Tests** (`./node_modules/.bin/vitest run` — `src/engine/__tests__/workoutWise.test.ts`): **PASS** (`56/56` tests, including `removeSet`, ref-counted `scrollLock`, mid-session `replaceExercise`, pre-session `replacePlanExercise`, and JSON backup export/validation/restore + 168h recovery rebuild)
- **TypeScript** (`./node_modules/.bin/tsc -b`): **PASS**
- **Production Build** (`./node_modules/.bin/vite build`): **PASS** (`1.87s`, `dist/` and PWA service worker generated)
- **Firebase Emulator Tests** (`firebase emulators:exec --project demo-workout-wise --only auth,firestore,storage "./node_modules/.bin/vitest run --config vitest.emulator.config.ts"` — `src/services/__tests__/firebaseEmulator.test.ts`): **PASS** (`5/5` tests in `927 ms`, OpenJDK `21.0.13.1`) — last run on **2026-12-29** after the `src/stores/slices/` refactor (carried forward; `firestore.rules` and `storage.rules` have not changed since).

### Manual & Live Verification Reported by User
- **2026-12-26**: Confirmed `No equipment` generated bodyweight-only workouts and local manual smoke test went well.
- **2026-12-30**: Verified iOS PWA scroll lock fix, Remove Set, and Replace Exercise on installed iPhone PWA.
- **2026-12-31**: Verified the versioned **Export / Restore JSON** backup card live on GitHub Pages (`https://frankm77.github.io/Workout-Wise/`): export download (`workout-wise-backup-YYYY-MM-DD.json`), invalid-file `role="alert"` inline guard, and two-step `BottomSheet` restore confirmation.

### Pending Verification (Not Yet Run)
- End-to-end verification against a real development Firebase project (Google Sign-In, Firestore sync for `users/{uid}/` including `exerciseSlotOverrides` and `168h` recovery queries, Storage photo upload online & offline-reconnect, sign-out isolation, and multi-device reload).

## Current Repository and Firebase State
- **Active Branch**: `main` (deployed automatically to GitHub Pages via `.github/workflows/pages-preview.yml`).
- **Local Firebase Configuration**: No `.env`, `.env.local`, or `.firebaserc` exists in the repository root—only `.env.example` and `firebase.json` are present.

## Next Steps
1. **Wire Up Firebase Auth / Firestore Dev Sync**: Create and configure a private development Firebase project (`users/{uid}/` layout; Blaze plan with a low monthly budget alert, ~$0/mo for single-user personal usage), enable Google Sign-In and Firebase Storage (for custom equipment photos), deploy `firestore.rules` and `storage.rules`, populate local gitignored `.env` (and GitHub Actions secrets if deploying cloud-enabled builds), and verify Google Sign-In, Firestore/Storage sync, custom equipment photo upload, sign-out isolation, and offline-reconnect behavior end to end.
2. **Release Tagging (Optional)**: Once Firebase dev sync verification is complete (or earlier if cutting a local-first milestone), decide whether to bump `package.json` version, update `CHANGELOG.md`, and cut the next release tag (e.g., `v1.2.0`).
