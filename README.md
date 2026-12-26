# Workout Wise

**Workout Wise** is a personal, mobile-first Progressive Web App (PWA) for generating adaptive strength workouts, logging sets and effort ratings, managing location-specific equipment inventories, and estimating muscle recovery on workout completion.

It is built for private personal use (React 19, TypeScript, Vite, Tailwind CSS, Zustand, and Firebase). It works fully offline on-device without requiring sign-in, and does not include public profiles, teams, billing, or shared cloud catalogs.

## Local Setup

### Prerequisites
- Node.js (v20+ recommended) and npm
- For Firebase Emulator tests only: Firebase CLI (`firebase`) and **Java 11+ JDK** (e.g. `brew install openjdk@21` on macOS)

### Install & Run Locally
```bash
npm install
npm run dev
```

Vite serves the dev app on `http://localhost:3000/` (bound to `0.0.0.0` so it can also be opened on your phone over local Wi-Fi).

To build and preview the production PWA bundle locally (required for service-worker offline testing):
```bash
npm run build
npm run preview
```

## Firebase Configuration (Optional)

Without a `.env` file, the app runs in **Local Only** mode and saves all data on your device.

To enable Firebase locally:
1. Copy `.env.example` to `.env` (`.env` is gitignored — never commit credentials or secrets):
   ```bash
   cp .env.example .env
   ```
2. Choose one mode in `.env`:
   - **Local Emulators**: Keep `VITE_USE_EMULATORS=true` and the placeholder `demo-workout-wise` values from `.env.example`, then start the emulators with `npm run emulators`.
   - **Development Firebase Project**: Set `VITE_USE_EMULATORS=false` and fill in the `VITE_FIREBASE_*` keys from your own development Firebase project (with Google Auth, Firestore, and Storage enabled, plus `firestore.rules` and `storage.rules` deployed).

> **Verification status:** Real Firebase Google sign-in, Firestore/Storage cloud sync, and deferred custom-equipment photo upload have not yet been verified end-to-end against a live development Firebase project. Only local offline behavior and local Firebase Emulator security-rules tests have been verified so far.

## Testing & Verification

### Lint, Unit Tests & Build
```bash
npm run lint
npm test
npm run build
```

### Firebase Emulator Security-Rules Tests
Requires **Java 11+ JDK** and the Firebase CLI installed locally:

```bash
# macOS example if Java is not yet installed:
# brew install openjdk@21
# sudo ln -sfn "$(brew --prefix openjdk@21)/libexec/openjdk.jdk" /Library/Java/JavaVirtualMachines/openjdk-21.jdk

firebase emulators:exec --project demo-workout-wise --only auth,firestore,storage "npm run test:emulator"
```

## Project Notes
- See [`reference/HANDOFF.md`](reference/HANDOFF.md) for current implementation status, test history, and next steps.
