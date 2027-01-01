# Changelog

All notable changes to **Workout Wise** are documented in this file.

## [1.2.0] - 2026-12-31

### Added
- **Optional Firebase Cloud Sync & Emulators**: Added UID-scoped Firebase Auth (Google Sign-In), Firestore offline persistence + reconciliation, Firebase Storage, owner-only `firestore.rules` / `storage.rules`, local emulator test suite, `.env.example`, and GitHub Actions Pages CI/CD (`.github/workflows/pages-preview.yml`).
- **Expanded Equipment Catalog & Custom Equipment**: Added a deduplicated 74-item, 9-category standard equipment catalog with independent per-location variable-resistance configs (`weights_lb`, `plates_lb`, `band_levels`), strict `No equipment` bodyweight mode, and custom equipment entry with capability tags and offline photo queuing.
- **Exercise How-To Experience**: Full-screen in-app `Instructions` / `Target` / `Equipment` view with curated non-autoplay YouTube embeds, external YouTube fallback, offline written instructions, and preserved set inputs / rest timer on close.
- **168-Hour Recovery Engine & Daily Readiness Check-In**: Added muscle-specific decay (`24–48h`), per-exercise `fatigueFactor`, rolling 7-day (`168h`) hard-set MRV guard, compound systemic fatigue bleed (`RPE >= 8`), multiplicative 1–5 daily readiness check-in, pre-workout `DailyReadinessSheet`, mid-session `Feeling: X/5` override pill, and streamlined `RecoveryView` summary chip.
- **Remove Set & Fitbod-Style Replace Exercise**: Added `removeSet` (with minimum-1-set guard, set re-indexing, and uncompleted-row trash controls in `ExerciseLogModal`) and shared `ReplaceExerciseSheet` support in both `PlanView` (`PlanLineupCard`, persisted `exerciseSlotOverrides`) and active workouts (`replaceExercise`, completed-set guard, progression & `locationCapLb` seeding).
- **Versioned Export / Restore JSON Backup**: Added `DataBackupCard` in `PlanView` (`schemaVersion: 1`, strips inline `pendingPhotoDataUrl` blobs, two-step confirmation `BottomSheet`, local-only restore with immediate `168h` recovery recomputation).

### Changed
- **Hardened Workout Generator & Progression Guards**: Fixed readiness candidate sorting with deterministic tie-breaking, honored `workoutFormat: 'full_body'` routing, fixed multi-equipment `usesGear` detection, protected uncapped gym baselines from hotel/home `locationCapLb` downgrades while preserving genuine PRs, and distinguished `Local Only` vs. `Offline` sync-status copy.
- **Architecture & Design System Refactor**: Extracted centralized semantic CSS tokens (`src/styles/tokens.css`), reusable `Card` / `Button` / `Pill` UI primitives, sliced Zustand store modules (`src/stores/slices/`), and modular `src/views/plan/` components.

### Fixed
- **iOS PWA Initial Scroll Lock**: Replaced un-ref-counted modal overflow locking with ref-counted `acquireScrollLock()` (`scrollLock.ts`), added `overscroll-contain` on sheets/modals, and switched `html`/`body`/`#root` and app shell to `min-height: 100dvh` with `overflow-x: clip`.

### Tests
- Expanded unit/store suite to 56 passing Vitest tests (`src/engine/__tests__/workoutWise.test.ts`) plus 5 passing Firebase Emulator rules/sync tests (`src/services/__tests__/firebaseEmulator.test.ts`).

## [1.1.0] - 2026-12-21

### Changed
- **Anatomical Recovery Body Map**: Replaced hand-drawn silhouettes with the MIT-licensed open-source front/back anatomical SVG dataset (`react-native-body-highlighter`), styled with restrained muted-slate internal linework, soft matte shading, crisp outer contours, and reduced-motion–aware transitions.
- **Completion-Based Recovery Flow**: Recalculates estimated muscle readiness once upon explicit workout completion using only actual completed sets, recorded reps/weights, and effort ratings—keeping Recovery stable during in-progress workouts and excluding skipped exercises and uncompleted sets.
- **Duplicate-Completion Protection**: Added `sourceWorkoutId` deduplication and synchronous Finish button submission guards so finishing the same workout twice cannot double-count training load.
- **Post-Workout UX & Readiness Clarity**: Completing a workout now routes directly to Recovery to show refreshed muscle readiness, and readiness badges explicitly label percentages (e.g., `Needs recovery · 27% recovered`).
- **Effort Fatigue Calibration**: Refined the 0–10 effort fatigue curve for realistic local fatigue near failure (`RPE 9–10`).

### Tests
- Added 4 completion-based recovery flow unit/integration tests covering in-progress stability, completion-only recalculation, skipped/uncompleted set exclusion, and duplicate-completion protection (17/17 passing).

## [1.0.0] - 2026-12-21

### Added
- **Adaptive Workout View**: Generates daily strength and calisthenics sessions based on muscle readiness, goals, limitations, duration, experience, and per-location equipment inventory.
- **Core Gym Flow**: Fast per-set logging modal (`Reps`/`Duration` & `Weight` steppers), inline post-set confirmation with 1-tap Rest Timer launch, **How-to** detail view (interactive animated form phases, instructions, target muscles, equipment), and **Set Complete** 0–10 effort feedback (`0 — Easy` to `10 — Max effort`) with live next-session target preview and 1-tap `Save & Next Exercise`.
- **Gym Utilities**: Background-accurate Rest Timer with standing high-legibility top banner, presets, `-15s`/`+15s`, and completion chime/haptics; interactive barbell Plate Calculator with bar selector and visual per-side plate breakdown.
- **Recovery View (`Muscle Readiness`)**: Interactive front and back SVG body maps color-coded from green (rested) to coral-red (needs recovery), gradient legend, accessible text-labeled muscle status breakdown, coach recovery summary, and `Next Step` session recommendation.
- **History View**: Weekly goal progress (`X / Y days`, total completed workouts, progress bar) and scannable completed workout list with expandable session details.
- **Plan & Per-Location Equipment Profiles**: Editable preferences (`Goal`, `Limitations`, `Training Frequency`, `Duration`, `Experience`, `Workout Format`), 1-tap Location Switcher (`Gym`, `Hotel`, `Home`, `No equipment`), independent editable + custom equipment inventories per location, and strict bodyweight/calisthenics mode under `No equipment`.
- **Transparent Progression Rules**: Deterministic effort + rep-verification + muscle-readiness progression engine (`progressionRules.ts`) inspectable in-app via the Progression Rules sheet.
- **Installable Offline-First PWA**: Vite + React + TypeScript + Tailwind + Zustand persistence, Workbox Service Worker precaching, compressed PNG icons, and unit/integration test suite (Vitest).
