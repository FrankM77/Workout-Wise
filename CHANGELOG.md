# Changelog

All notable changes to **Workout Wise** are documented in this file.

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
