# Workout Wise — Project Handoff

Last updated: 2026-12-29

## Project
- **Workout Wise** is a personal, mobile-first Progressive Web App built with React 19, TypeScript 5.8, Vite 6, Tailwind CSS 3.4, React Router 7 (`HashRouter`), Zustand 5, and Firebase 12 (Auth, Firestore, Storage).
- The app is designed for private personal use—no public profiles, teams, billing, admin tools, or shared cloud catalogs.
- It remains fully usable offline and signed out (`localStorage` + PWA caching), with optional Google sign-in for UID-scoped cloud sync.

## Implemented

### Firebase Setup, Auth, Offline Behavior & Sync Status
- **Initialization & Emulators** (`src/firebase.ts`, `firebase.json`, `.env.example`): Optional Firebase Auth, Firestore (with `persistentLocalCache` / `persistentMultipleTabManager`), and Storage. Connects to local Auth (`9099`), Firestore (`8080`), and Storage (`9199`) emulators when `VITE_USE_EMULATORS=true`.
- **Auth & Sync Layer** (`src/stores/authStore.ts`, `src/services/workoutSyncService.ts`, `src/mappers/firestoreMappers.ts`):
  - Optional Google Sign-In (`signInWithPopup`); no forced login and no custom offline grace-period lockout.
  - Cloud accounts start with clean workout history (demo workouts and sample progressions are never uploaded); only user-customized Plan/equipment settings are preserved on first sign-in.
  - Sign-out clears account-specific in-memory state and restores local guest state cleanly.
  - Firestore reconciliation (`shouldAcceptRemoteUpdate`) avoids overwriting newer local or pending writes with older remote snapshots; mappers strip `undefined` fields safely.
- **Data Sync & Mapper Hardening**:
  - `normalizeTimestampISO` validates `Number.isFinite(ms)` and canonicalizes ISO strings, `Date`s, and Firestore `Timestamp`-like `{ toDate }` objects to UTC `.toISOString()`. In `completedWorkoutFromFirestore`, malformed `completedAt` maps safely to `''` (ignored by the recovery engine rather than fabricating a "just completed" workout) with a safe `dateISO` fallback.
  - `subscribeToUserWorkspace` keys both `recoveryWindowMap` and `recentPageMap` consistently by `workout.sourceWorkoutId ?? workout.id`, queries the full unbounded 168h+1h recovery window alongside the paginated History slice (`HISTORY_PAGE_SIZE = 25`), and guards merge sorting against `NaN` timestamps.
  - `locationCapLb` on `WorkoutExercise` round-trips cleanly through `activeWorkoutToFirestore` / `activeWorkoutFromFirestore` and `firestore.rules`.
  - `focusOverride` clears cleanly on `onActiveWorkout` when a different remote workout (`remoteWorkout.id !== localWorkout.id`) replaces local state, on `updatePlan` when `workoutFormat` changes, and across `connectCloudAccount`, `disconnectCloudAccount`, `completeWorkout`, and `resetDemoData`.
- **Security Rules** (`firestore.rules`, `storage.rules`): Strictly UID-scoped owner-only access (`users/{uid}/...`), create-only immutable completed workout documents requiring non-empty completed sets, and owner-only Storage rules enforcing image MIME types and a 5 MB size cap.
- **Sync-Status Wording** (`src/utils/syncStatusDisplay.ts`, `src/views/plan/AccountSyncCard.tsx`, `src/components/ui/SyncStatusBadge.tsx`): Single presentation helper derived from `useAuthStore` distinguishing signed-out online (`Local Only` / `Saved on this device.`), signed-out offline (`Offline · Local Only`), signed-in synced (`Cloud sync: synced`), pending/in-flight writes (`Syncing` / `Offline · changes queued`), and calm error/auth-paused states while keeping local use active.

### Workout Completion & Recovery
- **Completion-Only Recovery** (`src/stores/slices/sessionSlice.ts`, `src/engine/recoveryEngine.ts`): Logging individual sets or exercise effort ratings persists to the active workout without changing Recovery readiness. Completing a workout updates Recovery once using only sets marked `completed === true` (excluding skipped exercises and uncompleted sets).
- **Idempotency & Records**: Active workouts use collision-resistant IDs (`wk-${crypto.randomUUID()}`). Completion uses `sourceWorkoutId` deduplication locally and atomic create-only writes (`commitCompletedWorkoutBatch`) to `users/{uid}/workouts/{workoutId}`, persisting individual `completedSets` alongside summary stats (duration, volume, exercise count) and a derived, rebuildable recovery snapshot.
- **Unified 168-Hour Recovery Lookback & Engine Modifiers** (`src/engine/recoveryEngine.ts`, `src/data/exercises.ts`, `src/services/workoutSyncService.ts`):
  - `RECOVERY_LOOKBACK_HOURS = Math.max(ACUTE_FATIGUE_LOOKBACK_HOURS, ROLLING_VOLUME_WINDOW_HOURS)` (`168h` / 7 days, derived from `120h` acute exponential decay and `168h` rolling hard-set tracking), consumed directly by `getRecoveryWindowCutoffISO()` with a `+1` hour clock-skew cushion.
  - **Muscle-specific decay (`MUSCLE_DECAY_HOURS`)**: Slower `42–48h` (`hamstrings` 48, `lower_back` 48, `quads` 46, `glutes` 44, `chest` 42), moderate `36h` (`lats`, `upper_back`, `front_delts`, `triceps`), faster `24–30h` (`biceps` 30, `rear_delts` 28, `core` 28, `forearms` 26, `calves` 24).
  - **Exercise `fatigueFactor`** (`0.8–1.3`, default `1.0`): Scales fatigue on high-damage/lengthened lifts (`barbell_deadlift` 1.3, `barbell_rdl`/`barbell_back_squat` 1.25, `bulgarian_split_squat` 1.2, etc.) vs. lower-damage/isometric/warmup movements (`0.8–0.85`).
  - **Rolling 168h hard-set MRV guard**: Counts fractional hard sets (`effortRating >= 7`; primary `1.0`, secondary `0.42`), applying a bounded volume penalty above `WEEKLY_HARD_SET_SOFT_THRESHOLD = 16` (`3.5%`/set, capped at `25%`), exposed via `hardSets7d` and `volumePenaltyPct` on `MuscleReadinessItem`.
  - **Systemic fatigue bleed**: Compound lifts (`isCompound === true`) at `effortRating >= 8` apply `7%` (`SYSTEMIC_BLEED_RATIO = 0.07`, 36h decay, capped at `22%`) cross-body fatigue across all muscle groups (exposed as `systemicFatiguePct`), without altering untrained muscles' `lastTrainedLabel`.
  - **Multiplicative daily check-in (`DAILY_READINESS_ADJUSTMENT`)**: Optional `dailyReadinessRating` (`1–5`, default neutral `3`) scales readiness by `-10%` to `+10%` via `readiness * (1 + adj)`, clamped to `[12, 100]`.
  - **Timestamp hygiene**: Filters malformed timestamps via `Number.isFinite(completedMs)` and sorts a copy newest-first without mutating input history before applying decay, MRV hard-set counting, and repeat-focus penalties.

### Daily Readiness Check-In UX
- **Pre-Workout Launch Sheet** (`src/components/modals/DailyReadinessSheet.tsx`, `src/views/WorkoutView.tsx`, `src/stores/slices/recoverySlice.ts`): Intercepts **Start Workout** on fresh (unstarted, 0 logged sets) sessions with a 1-tap **"How are you feeling today?"** 1–5 sheet (`-10%` to `+10%`) and **Skip / Continue** (defaulting to today's logged rating or neutral `3`). Uses an atomic `setDailyReadinessRating(rating, todayISO, { startSession: true })` update to regenerate the unstarted workout (preserving `focusOverride`) and stamp `startedAt` with zero double-render flash. Resuming an already in-progress session bypasses the sheet.
- **Mid-Session Header Override Pill** (`src/views/WorkoutView.tsx`): Compact `Feeling: X/5` pill beside the Location pill opens `DailyReadinessSheet` in override mode; updating mid-session updates `dailyReadinessByDate` and `BodyMap`/recovery readouts immediately without regenerating or resetting logged sets.
- **Streamlined Recovery View** (`src/views/RecoveryView.tsx`): Replaced the full 5-button selector card with a compact read-only summary chip (`Daily Check-In: X/5 (±Y%)`) plus a subtle `Edit` trigger.

### Workout Generator & Progression Guards
- **Ranking, Format & Equipment** (`src/engine/workoutGenerator.ts`, `src/data/equipmentCatalog.ts`):
  - Shared `compareExerciseCandidates` comparator ranks both pattern `candidates` and `remaining` fill slots by readiness score descending with deterministic `exercise.id` tie-breaking and deterministic `instanceId`s (`now.getTime()`).
  - Honors `plan.workoutFormat === 'full_body'` when `recovery.overallScore >= 68` (selecting `'Full Body'` with a fatigued-muscle recovery note when applicable), falling back to `recovery.recommendedFocus` when `< 68`, while always respecting explicit `overrideFocus`.
  - Multi-equipment `usesGear` detection (`requiredEquipment.some((eq) => eq !== 'bodyweight')`).
  - Generalized location weight caps across weighted capabilities while restricting `getLocationMaxWeightForCapability` to `cfg.kind === 'weights_lb'` so `plates_lb` denominations (e.g., 45 lb plates) never cap total barbell loads; `adaptationNote` preserves both `locationCapNote` and prior `prev.lastNote`.
- **Capped Progression Guard** (`src/stores/slices/progressionSlice.ts`): Records `locationCapLb` on capped `WorkoutExercise`s and prevents hotel/home capped sessions (`topLoggedWeight <= locationCapLb`) from downgrading a higher uncapped gym baseline in `progressions[exerciseId]`, while still allowing genuine PR gains `>= uncappedBaseline`.

### Equipment Catalog, Custom Equipment & How-To Experience
- **Standard Catalog & Location Inventory** (`src/data/equipmentCatalog.ts`, `EQUIPMENT_CATALOG_VERSION = 2`, `src/views/plan/EquipmentInventoryCard.tsx`, `src/components/modals/LocationResistanceModal.tsx`): 74 deduplicated standard items across 9 categories, searchable/filterable per location (`gym`, `hotel`, `home`), independent variable-resistance configs, strict `no_equipment` bodyweight constraint, and capability-tag matching (unmapped custom `other` items never auto-qualify).
- **Custom Equipment & Offline Photo Upload** (`src/components/modals/CustomEquipmentModal.tsx`, `src/stores/slices/syncSlice.ts`, `src/App.tsx`): Camera/image picker (JPEG/PNG/WebP/HEIC, max 5 MB), client-side compression (max 800 px JPEG) stored locally in `pendingPhotoDataUrl` when offline/signed out (stripped by `customEquipmentToFirestore()`), and automatic `flushPendingCustomEquipmentPhotos()` retry on reconnect/sign-in.
- **Exercise Logging & How-To** (`src/components/modals/ExerciseLogModal.tsx`, `src/components/modals/ExerciseHowToModal.tsx`, `src/data/exerciseVideos.ts`): Compact top preview keeping per-set controls accessible, `0–10` effort rating after the final set, full-screen `Instructions`/`Target`/`Equipment` How-To with curated `youtube-nocookie.com` embeds (`autoplay=0`), external YouTube fallback, offline written instructions, and preserved reps/weight + Rest Timer on close.

### Architecture & Design System
- **Centralized Semantic Tokens** (`src/styles/tokens.css`, `tailwind.config.js`, `src/index.css`): Two-tier `:root` CSS variable system using space-separated RGB channels (`--raw-*`) wired into Tailwind v3 `<alpha-value>` utilities plus semantic tokens for canvas/surfaces, text, brand accents, 5-stop readiness scale, BodyMap SVG neutrals, radii, typography, and shadows, with a commented-out `[data-theme="alt-preview"]` theme stub.
- **Reusable UI Primitives** (`src/components/ui/Card.tsx`, `Button.tsx`, `Pill.tsx`, `index.ts`): Token-backed accessible primitives adopted across `RecoveryView.tsx`, `WorkoutView.tsx`, `ExerciseCard.tsx`, `PlanView.tsx`, and `DailyReadinessSheet.tsx` with zero visual changes.
- **Zustand Store Slices** (`src/stores/slices/`): Split `src/stores/useWorkoutStore.ts` into a 46-line composition root (preserving `'workout-wise-store-v1'` `persist` key and `partialize` shape) composed from `types.ts`, `storeHelpers.ts`, `sessionSlice.ts`, `recoverySlice.ts`, `progressionSlice.ts`, and `syncSlice.ts`.
- **Modularized Plan View** (`src/views/plan/`): Split `src/views/PlanView.tsx` (1,022 lines -> 113-line orchestrator) into `usePlanViewState.ts`, `AccountSyncCard.tsx`, `GoalsLimitationsCard.tsx`, `EquipmentInventoryCard.tsx`, `TrainingPreferencesCard.tsx`, and `PlanPickerSheets.tsx`.

## Verification

### Automated Checks Completed (2026-12-29)
- **ESLint** (`./node_modules/.bin/eslint .`): **PASS** (`0` errors, `0` warnings) — re-run after the latest working-tree change (`PlanView.tsx` modularization).
- **Unit & Store Tests** (`./node_modules/.bin/vitest run` — `src/engine/__tests__/workoutWise.test.ts`): **PASS** (`47/47` tests) — re-run after the latest working-tree change.
- **TypeScript** (`./node_modules/.bin/tsc -b`): **PASS** — re-run after the latest working-tree change.
- **Production Build** (`./node_modules/.bin/vite build`): **PASS** (`dist/` and PWA service worker generated in `1.78s`) — re-run after the latest working-tree change.
- **Firebase Emulator Tests** (`firebase emulators:exec --project demo-workout-wise --only auth,firestore,storage "./node_modules/.bin/vitest run --config vitest.emulator.config.ts"` — `src/services/__tests__/firebaseEmulator.test.ts`): **PASS** (`5/5` tests in `927 ms`, OpenJDK `21.0.13.1`, including the 120h–168h query + `locationCapLb` round-trip test) — last run on **2026-12-29** after the `src/stores/slices/` refactor (carried forward across the subsequent UI-only `PlanView.tsx` modularization, which did not modify `firestore.rules`, `storage.rules`, or Firebase services).

### Manual Testing Reported by User
- On 2026-12-26, user confirmed that the **No equipment** workout generated bodyweight-only exercises and that the local manual smoke test went well (and flagged the earlier `"Local Offline Mode"` wording while online on Wi-Fi, fixed in `aabd7ff`).
- The 2026-12-29 upgrades (pre-workout Daily Readiness Check-In sheet, `Feeling: X/5` header pill, 168h MRV / systemic bleed recovery updates, and UI/store refactors) have not yet been manually smoke-tested on-device.

### Pending Verification (Not Yet Run)
- Manual on-device / phone smoke test of the 2026-12-29 pre-workout check-in sheet, mid-session `Feeling: X/5` pill, and streamlined Recovery chip.
- End-to-end verification against a real development Firebase project:
  - Google Sign-In flow (real OAuth popup/redirect)
  - Firestore read/write sync across reloads/devices (Plan, location inventory, active workout + `locationCapLb`, 168h completed workouts, derived recovery snapshot)
  - Firebase Storage upload/delete of custom equipment photos (including offline capture -> reconnect deferred upload)
  - Sign-out state isolation and return to local mode
  - Production HTTPS PWA install ("Add to Home Screen") and true Service Worker offline reload

## Current Repository and Firebase State
- **Git Branch**: `main`
- **Latest Commit**: `d226aad` (`docs: add README with setup, Firebase config, and test instructions`), preceded by `c39a875` (`docs: add project handoff note`) and `aabd7ff` (`feat: add Firebase sync, 74-item equipment catalog, custom gear, and How-To experience`).
- **Remote Status**: `main` is up to date with `origin/main` (`d226aad`). `package.json` remains at version `1.1.0` (latest release tag is `v1.1.0` at `bb66c5c`).
- **Working Tree**: **Uncommitted local changes present** — 25 modified tracked files and 8 untracked files/directories (`src/components/modals/DailyReadinessSheet.tsx`, `src/components/ui/{Button,Card,Pill,index}.ts(x)`, `src/stores/slices/`, `src/styles/`, `src/views/plan/`, plus this updated `reference/HANDOFF.md`) containing all verified 2026-12-29 recovery, generator, sync-audit, UX, token, primitive, store-slice, and `PlanView` modularization work.
- **Local Firebase Configuration**: No `.env`, `.env.local`, or `.firebaserc` exists in the repository root. Only `.env.example` (demo emulator placeholders) and `firebase.json` (emulator ports and rules pointers) are present. No real/development Firebase project credentials are configured locally yet.

## Next Steps
1. **Commit the verified 2026-12-29 changes (when ready)**: Review `git status` / `git diff` and commit the local recovery, generator, sync-audit, UX, design-token, primitive, store-slice, and `PlanView` modularization work (plus `reference/HANDOFF.md`). Do not push or tag unless explicitly requested.
2. **Manual phone / gym smoke test**: Verify the pre-workout **Daily Check-In** sheet (fresh start vs. resume guard), mid-session `Feeling: X/5` override pill, streamlined `RecoveryView` chip, and live gym logging flow.
3. **Configure a separate development Firebase project locally**: Create a dev Firebase project (Auth with Google provider enabled, Firestore, and Storage), deploy `firestore.rules` and `storage.rules`, and populate a local gitignored `.env` from `.env.example` (`VITE_USE_EMULATORS=false`). Never commit credentials.
4. **Run end-to-end cloud & offline verification**: Test real Google sign-in, Firestore/Storage sync (including 168h recovery query & `locationCapLb` round-trip), custom equipment photo upload (online and offline -> reconnect), completed workout + recovery sync, sign-out isolation, and HTTPS PWA offline reload.
5. **Release decision**: Once end-to-end cloud and real-world gym checks pass, decide whether to bump `package.json` version, update `CHANGELOG.md`, push `main`, and cut a release tag (e.g., `v1.2.0`).
