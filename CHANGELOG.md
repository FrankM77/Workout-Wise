# Changelog

All notable changes to **Workout Wise** are documented in this file.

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
