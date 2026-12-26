# Workout Wise — Project Handoff

Last updated: 2026-12-26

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
- **Security Rules** (`firestore.rules`, `storage.rules`): Strictly UID-scoped owner-only access (`users/{uid}/...`), create-only immutable completed workout documents requiring non-empty completed sets, and owner-only Storage rules enforcing image MIME types and a 5 MB size cap.
- **Sync-Status Wording** (`src/utils/syncStatusDisplay.ts`, `src/views/PlanView.tsx`, `src/components/ui/SyncStatusBadge.tsx`): Single presentation helper derived from `useAuthStore` that distinguishes signed-out online (`Local Only` / `Saved on this device.`), signed-out offline (`Offline · Local Only`), signed-in synced (`Cloud sync: synced`), pending/in-flight writes (`Syncing` / `Offline · changes queued`), and calm non-alarming error/auth-paused states while keeping local use active.

### Workout Completion & Recovery
- **Completion-Only Recovery** (`src/stores/useWorkoutStore.ts`, `src/engine/recoveryEngine.ts`): Logging individual sets or exercise effort ratings persists to the active workout without changing Recovery readiness. Completing a workout updates Recovery once using only sets marked `completed === true` (excluding skipped exercises and uncompleted sets).
- **Idempotency & Records**: Active workouts use collision-resistant IDs (`wk-${crypto.randomUUID()}`). Completion uses `sourceWorkoutId` deduplication locally and atomic create-only writes (`commitCompletedWorkoutBatch`) to `users/{uid}/workouts/{workoutId}`, persisting individual `completedSets` alongside summary stats (duration, volume, exercise count) and a derived, rebuildable recovery snapshot.
- **Unified 120-Hour Lookback**: `RECOVERY_LOOKBACK_HOURS = 120` is exported from `src/engine/recoveryEngine.ts` and consumed by `getRecoveryWindowCutoffISO()` in `src/services/workoutSyncService.ts` (with a `+1` hour clock-skew cushion), keeping the Firestore recovery query aligned with the recovery engine while History paginates older sessions separately (`src/views/HistoryView.tsx`).

### Equipment Catalog & Location-Specific Inventory
- **Standard Catalog** (`src/data/equipmentCatalog.ts`, `EQUIPMENT_CATALOG_VERSION = 2`): 74 deduplicated standard items across 9 categories, searchable and filterable in `src/views/PlanView.tsx`.
- **Independent Per-Location Inventory** (`src/stores/useWorkoutStore.ts`, `src/components/modals/LocationResistanceModal.tsx`): Equipment definitions are separated from location assignments (`gym`, `hotel`, `home`). Variable-resistance items (dumbbells, kettlebells, plates, bands) support independent per-location weight/band options; `src/engine/workoutGenerator.ts` caps generated dumbbell/kettlebell targets to the active location's configured max.
- **No Equipment Constraint**: `no_equipment` is treated as a workout constraint rather than an equipment item and generates strictly bodyweight/calisthenics workouts.
- **Capability Matching**: Exercises match against stable equipment IDs/capability tags rather than display names; unmapped custom `other` items never silently qualify for equipment-specific exercises.

### Custom Equipment & Offline Photo Upload
- **Custom Equipment UI & Storage** (`src/components/modals/CustomEquipmentModal.tsx`, `src/views/PlanView.tsx`): Supports camera capture or image picker (JPEG/PNG/WebP/HEIC, max 5 MB), title, description, category, generator capability tag, optional specs, and explicit per-location assignments with independent notes. Upload failures preserve entered form fields.
- **Offline Queuing & Deferred Upload** (`src/models/types.ts`, `src/mappers/firestoreMappers.ts`, `src/stores/useWorkoutStore.ts`, `src/App.tsx`): Photos attached while offline or signed out are compressed client-side (max 800 px JPEG) and stored locally in `pendingPhotoDataUrl`. `customEquipmentToFirestore()` strips `pendingPhotoDataUrl` and `data:` URLs so Firestore never stores raw image blobs. `flushPendingCustomEquipmentPhotos()` automatically uploads queued photos to Firebase Storage on reconnect (`online` event) or sign-in, swaps in `photoPath`/`photoUrl`, updates Firestore metadata, and preserves `pendingPhotoDataUrl` on failure for retry.

### Exercise Logging & How-To Experience
- **Set Logging & Effort Rating** (`src/components/modals/ExerciseLogModal.tsx`): Compact video/preview strip at the top keeping per-set reps/weight controls, Rest Timer, and Plate Calculator easy to reach. Requests a `0–10` effort rating (`0 — Easy` to `10 — Max effort`) after the final set to inform future target progression.
- **Full-Screen How-To & Curated Videos** (`src/components/modals/ExerciseHowToModal.tsx`, `src/data/exerciseVideos.ts`): Full-screen overlay with `Instructions`, `Target`, and `Equipment` tabs, curated `youtube-nocookie.com` embeds (`autoplay=0`), external YouTube fallback link, and full offline availability of written instructions. Closing How-To preserves entered reps/weight and the running Rest Timer.

## Verification

### Automated Checks Completed (2026-12-26)
- **ESLint** (`./node_modules/.bin/eslint .`): **PASS** (`0` errors, `0` warnings) — run after latest edits (commit `aabd7ff`).
- **Unit & Store Tests** (`./node_modules/.bin/vitest run` — `src/engine/__tests__/workoutWise.test.ts`): **PASS** (`32/32` tests) — run after latest edits (commit `aabd7ff`).
- **TypeScript** (`./node_modules/.bin/tsc -b`): **PASS** — run after latest edits (commit `aabd7ff`).
- **Production Build** (`./node_modules/.bin/vite build`): **PASS** (`dist/` and PWA service worker generated in `1.75s`) — run after latest edits (commit `aabd7ff`).
- **Firebase Emulator Rules Tests** (`firebase emulators:exec --project demo-workout-wise --only auth,firestore,storage "./node_modules/.bin/vitest run --config vitest.emulator.config.ts"` — `src/services/__tests__/firebaseEmulator.test.ts`): **PASS** (`4/4` tests in `844 ms`, OpenJDK `21.0.13.1`) — last run on **2026-12-26** prior to the final UI-only sync-status wording update (`src/utils/syncStatusDisplay.ts`, `PlanView.tsx`, `SyncStatusBadge.tsx`), which did not modify `firestore.rules`, `storage.rules`, or Firebase services.

### Manual Testing Reported by User
- User confirmed that the **No equipment** workout generated bodyweight-only exercises and that the local manual smoke test went well (and flagged the earlier `"Local Offline Mode"` wording while online on Wi-Fi, which was then fixed in `aabd7ff`).
- Individual signed-in cloud-sync test cases were not separately confirmed during this local run.

### Pending Verification (Not Yet Run)
- End-to-end verification against a real development Firebase project:
  - Google Sign-In flow (real OAuth popup/redirect)
  - Firestore read/write sync across reloads/devices (Plan, location inventory, active workout, completed workouts, derived recovery snapshot)
  - Firebase Storage upload/delete of custom equipment photos (including offline capture -> reconnect deferred upload)
  - Sign-out state isolation and return to local mode
  - Production HTTPS PWA install ("Add to Home Screen") and true Service Worker offline reload

## Current Repository and Firebase State
- **Git Branch**: `main`
- **Latest Commit**: `aabd7ff` (`aabd7ff113ffa3fea9842f6254425a18a06fc27b`) — `feat: add Firebase sync, 74-item equipment catalog, custom gear, and How-To experience`
- **Remote Status**: `main` is ahead of `origin/main` (`bb66c5c`, tag `v1.1.0`) by 1 local checkpoint commit. Not pushed; `package.json` remains at version `1.1.0` with no new release tag.
- **Working Tree**: Clean prior to writing this file (`reference/HANDOFF.md` is currently untracked and uncommitted).
- **Local Firebase Configuration**: No `.env`, `.env.local`, or `.firebaserc` exists in the repository root. Only `.env.example` (demo emulator placeholders) and `firebase.json` (emulator ports and rules pointers) are present. No real/development Firebase project credentials are configured locally yet.

## Next Steps
1. **Checkpoint commit (complete — verify only)**: Commit `aabd7ff` is already created locally on `main` (unpushed, untagged). Decide whether to also commit `reference/HANDOFF.md` later; do not push or tag unless explicitly requested.
2. **Configure a separate development Firebase project locally**: Create a dev Firebase project (Auth with Google provider enabled, Firestore, and Storage), deploy `firestore.rules` and `storage.rules` to it, and populate a local `.env` from `.env.example` (`VITE_USE_EMULATORS=false`). Keep `.env` untracked (already in `.gitignore`) and never commit credentials.
3. **Run end-to-end cloud & offline verification**: Test real Google sign-in, Firestore/Storage sync, custom equipment photo upload (online and offline -> reconnect), completed workout + recovery sync, sign-out isolation, and offline/reconnect behavior (including HTTPS PWA reload).
4. **Release decision**: Once those end-to-end checks pass, decide whether to bump the version, update `CHANGELOG.md`, push `main`, and cut a release tag (e.g. `v1.2.0`).
