# Workout Wise — Project Handoff

Last updated: 2026-12-30

## Project
- **Workout Wise** is a personal, mobile-first Progressive Web App built with React 19, TypeScript 5.8, Vite 6, Tailwind CSS 3.4, React Router 7 (`HashRouter`), Zustand 5, and Firebase 12 (Auth, Firestore, Storage).
- The app is designed for private personal use—no public profiles, teams, billing, admin tools, or shared cloud catalogs.
- It remains fully usable offline and signed out (`localStorage` + PWA caching), with optional Google sign-in for UID-scoped cloud sync.

## Branch & Deployment State
- **`main`**: Untouched at local checkpoint commit `8d98362` (`refactor: harden 168h recovery, check-in flow, tokens, slices, and PlanView`), 1 commit ahead of `origin/main` (`d226aad`). `package.json` remains at `1.1.0` (latest release tag `v1.1.0` at `bb66c5c`).
- **`preview/gym-test`** (active branch, `e5dfc90`, pushed to `origin/preview/gym-test`): Branched from `8d98362` and deployed live via GitHub Actions (`.github/workflows/pages-preview.yml`, running `npx vite build --mode gh-pages`, `actions/upload-pages-artifact@v3`, and `actions/deploy-pages@v4`) to `https://frankm77.github.io/Workout-Wise/`.
- **GitHub Pages Configuration**: Repository Pages Source is set to **GitHub Actions**, and `preview/gym-test` is permitted as a deployment branch in the `github-pages` environment.

## Completed Since `8d98362` (Smoke-Test Fixes & Features on `preview/gym-test`)

### iOS PWA Initial Scroll Lock Fix (`6dbc9ed`)
- Replaced un-ref-counted `prevOverflow` handling with a ref-counted, idempotent `acquireScrollLock()` utility (`src/utils/scrollLock.ts`) that strictly removes inline `overflow` from both `document.documentElement` and `document.body` once the last open modal closes or unmounts.
- Wired `acquireScrollLock()` into `src/components/ui/BottomSheet.tsx` (backing all bottom sheets) and `src/components/modals/ExerciseHowToModal.tsx`, storing `onClose` in a ref so the lock effect only depends on `isOpen` and never churns on re-renders, and adding `overscroll-contain` to scrollable modal bodies.
- Switched `html`, `body`, `#root` (`index.html`, `src/index.css`) and the app shell (`src/App.tsx`) to `min-height: 100dvh` with `overflow-x: clip` (instead of `overflow-x: hidden`, avoiding the iOS standalone A2HS double-scroll-container freeze) and anchored `#ios-haptic-trigger` at `top-0 left-0`.

### Remove Set Action (`6dbc9ed`)
- Added `removeSet(instanceId, setNumber)` in `src/stores/slices/sessionSlice.ts` and `src/stores/slices/types.ts` with a minimum-1-set guard (`sets.length > 1`), sequential `1..N` set re-indexing, updated `plannedSets`, preserved completed sets, optimistic cloud active-workout sync, and unchanged `completedSets`-only recovery math.
- Upgraded `src/components/modals/ExerciseLogModal.tsx` to compact set rows with subtle trash-icon remove controls on uncompleted set rows when `sets.length > 1`, cleanly transitioning to the effort rating view when removing the last uncompleted set completes the exercise.

### Fitbod-Style Replace Exercise — `PlanView` & Active Workout (`e5dfc90`)
- **Shared Seeding Helper**: Extracted `buildWorkoutExercise` in `src/engine/workoutGenerator.ts` so workout generation and exercise replacement share identical `progressions` lookup, location equipment filtering, `locationCapLb` caps, and `adaptationNote` composition.
- **Shared Picker (`src/components/modals/ReplaceExerciseSheet.tsx`)**: Built on `BottomSheet.tsx` (inheriting ref-counted `acquireScrollLock()` and `overscroll-contain`). Defaults to exercises matching the target's primary muscle group and available at the active location, includes search and an **All Exercises** toggle, excludes the current exercise, deprioritizes and flags duplicates (`Already in workout`), and previews saved `progressions` targets (with `(capped)` indicator when limited by location inventory). `Escape` in `ExerciseLogModal.tsx` is scoped to close only the top-most sheet.
- **Mid-Session Replacement**: Added `replaceExercise(instanceId, newExerciseId, options?)` in `src/stores/slices/sessionSlice.ts` (swaps in place preserving `instanceId` and set count, guards against silently discarding completed sets via `has_completed_sets`, syncs `activeWorkout`, leaves `history` and 168h recovery untouched). Marks manual swaps with `isCustomSwap` so `setDailyReadinessRating(..., { startSession: true })` in `src/stores/slices/recoverySlice.ts` preserves pre-start swaps through the pre-workout check-in.
- **Pre-Session Replacement in `PlanView`**: Added `src/views/plan/PlanLineupCard.tsx` wired into `src/views/plan/usePlanViewState.ts` and `src/views/PlanView.tsx` with per-row **Replace** buttons (`Logged` badge once sets are completed) and **Reset swaps**. Persisted pinned overrides in `PlanSettings.exerciseSlotOverrides` (`src/models/types.ts`, round-tripped in `src/mappers/firestoreMappers.ts`), added `replacePlanExercise` / `clearPlanExerciseOverrides`, and updated `generateAdaptiveWorkout` to honor compatible overrides on subsequent `Start Workout` sessions while strictly preserving `no_equipment` bodyweight-only safety.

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

## Data Persistence Notes (Current Preview)
- The live GitHub Pages preview currently runs in signed-out **`Local Only`** mode backed by Zustand `localStorage` (`workout-wise-store-v1`) and the Workbox service worker cache.
- Saved Plan settings, location inventory, custom equipment, pinned exercise swaps, active workouts, progressions, and completed history persist across browser closes and iPhone reboots.
- WebKit storage is origin-isolated (Safari tab vs. installed Home Screen PWA keep separate storage) and remains subject to explicit iOS/Safari site-data clears or OS storage eviction until JSON backup or Firebase cloud sync is enabled.

## Verification

### Automated Checks Completed (2026-12-30 on `preview/gym-test` @ `e5dfc90`)
- **ESLint** (`./node_modules/.bin/eslint .`): **PASS** (`0` errors, `0` warnings)
- **Vitest Unit & Store Tests** (`./node_modules/.bin/vitest run` — `src/engine/__tests__/workoutWise.test.ts`): **PASS** (`53/53` tests, including `removeSet`, ref-counted `scrollLock`, mid-session `replaceExercise`, and pre-session `replacePlanExercise` coverage)
- **TypeScript** (`./node_modules/.bin/tsc -b`): **PASS**
- **Production Build** (`./node_modules/.bin/vite build`): **PASS** (`1.75s`, `dist/` and PWA service worker generated)
- **Firebase Emulator Tests** (`firebase emulators:exec --project demo-workout-wise --only auth,firestore,storage "./node_modules/.bin/vitest run --config vitest.emulator.config.ts"` — `src/services/__tests__/firebaseEmulator.test.ts`): **PASS** (`5/5` tests in `927 ms`, OpenJDK `21.0.13.1`) — last run on **2026-12-29** after the `src/stores/slices/` refactor (carried forward; `firestore.rules` and `storage.rules` have not changed since).

### Manual Testing Reported by User
- **2026-12-26**: Confirmed `No equipment` generated bodyweight-only workouts and local manual smoke test went well.
- **2026-12-30**: Ran a live gym smoke test on the installed iPhone PWA (`https://frankm77.github.io/Workout-Wise/`), which surfaced the initial scroll lock and the need for Remove Set and Replace Exercise; subsequent fixes were verified on the iPhone PWA.

### Pending Verification (Not Yet Run)
- End-to-end verification against a real development Firebase project (Google Sign-In, Firestore sync for `users/{uid}/` including `exerciseSlotOverrides` and `168h` recovery queries, Storage photo upload online & offline-reconnect, sign-out isolation, and multi-device reload).

## Current Repository and Firebase State
- **Active Branch**: `preview/gym-test` at `e5dfc90` (in sync with `origin/preview/gym-test`), 3 commits ahead of `main` (`ee85e21`, `6dbc9ed`, `e5dfc90`).
- **`main` Branch**: Untouched at `8d98362` (1 commit ahead of `origin/main` at `d226aad`).
- **Working Tree**: Only `reference/HANDOFF.md` modified locally (no application-code changes).
- **Local Firebase Configuration**: No `.env`, `.env.local`, or `.firebaserc` exists in the repository root—only `.env.example` and `firebase.json` are present.

## Next Steps When Resuming
1. **Merge `preview/gym-test` → `main`**: Once satisfied with the live preview, merge `preview/gym-test` into `main` (and decide whether to bump `package.json` version, update `CHANGELOG.md`, push `main`, and cut a release tag).
2. **Add Export / Restore JSON Backup Card (`src/views/plan/`)**: Build a versioned JSON export and restore card as a zero-cost data safety net for both local-only and signed-in users.
3. **Wire Up Firebase Auth / Firestore Dev Sync**: Configure a private development Firebase project locally via gitignored `.env` (`users/{uid}/` layout; Blaze plan ~$0/mo for single-user personal usage), deploy `firestore.rules` and `storage.rules`, and verify Google Sign-In, Firestore/Storage sync, custom equipment photo upload, sign-out isolation, and offline-reconnect behavior end to end.
