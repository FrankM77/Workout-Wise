import { initializeApp, getApps, getApp, type FirebaseApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, type Auth } from 'firebase/auth';
import {
  connectFirestoreEmulator,
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore';
import { connectStorageEmulator, getStorage, type FirebaseStorage } from 'firebase/storage';

const useEmulators = import.meta.env.VITE_USE_EMULATORS === 'true';

const firebaseConfig = {
  apiKey:
    import.meta.env.VITE_FIREBASE_API_KEY ||
    (useEmulators ? 'demo-workout-wise-key' : ''),
  authDomain:
    import.meta.env.VITE_FIREBASE_AUTH_DOMAIN ||
    (useEmulators ? 'demo-workout-wise.firebaseapp.com' : ''),
  projectId:
    import.meta.env.VITE_FIREBASE_PROJECT_ID ||
    (useEmulators ? 'demo-workout-wise' : ''),
  storageBucket:
    import.meta.env.VITE_FIREBASE_STORAGE_BUCKET ||
    (useEmulators ? 'demo-workout-wise.appspot.com' : ''),
  messagingSenderId:
    import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID ||
    (useEmulators ? '000000000000' : ''),
  appId:
    import.meta.env.VITE_FIREBASE_APP_ID ||
    (useEmulators ? '1:000000000000:web:workoutwise' : ''),
};

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId,
);

export const isUsingEmulators = useEmulators;

let app: FirebaseApp | null = null;
let authInstance: Auth | null = null;
let dbInstance: Firestore | null = null;
let storageInstance: FirebaseStorage | null = null;
let emulatorsConnected = false;

function ensureInitialized(): void {
  if (!isFirebaseConfigured || app) return;

  app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
  authInstance = getAuth(app);

  // Enable IndexedDB offline persistence in browser contexts; fall back cleanly in tests/SSR
  const canUsePersistentCache =
    typeof window !== 'undefined' && typeof indexedDB !== 'undefined';

  if (canUsePersistentCache) {
    try {
      dbInstance = initializeFirestore(app, {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      });
    } catch {
      dbInstance = getFirestore(app);
    }
  } else {
    dbInstance = getFirestore(app);
  }

  storageInstance = getStorage(app);

  if (useEmulators && !emulatorsConnected) {
    const host = import.meta.env.VITE_FIREBASE_EMULATOR_HOST || '127.0.0.1';
    const authPort = Number(import.meta.env.VITE_FIREBASE_AUTH_EMULATOR_PORT || 9099);
    const firestorePort = Number(import.meta.env.VITE_FIREBASE_FIRESTORE_EMULATOR_PORT || 8080);
    const storagePort = Number(import.meta.env.VITE_FIREBASE_STORAGE_EMULATOR_PORT || 9199);

    connectAuthEmulator(authInstance, `http://${host}:${authPort}`, { disableWarnings: true });
    connectFirestoreEmulator(dbInstance, host, firestorePort);
    connectStorageEmulator(storageInstance, host, storagePort);
    emulatorsConnected = true;
  }
}

export function getFirebaseAuth(): Auth | null {
  ensureInitialized();
  return authInstance;
}

export function getFirebaseDb(): Firestore | null {
  ensureInitialized();
  return dbInstance;
}

export function getFirebaseStorage(): FirebaseStorage | null {
  ensureInitialized();
  return storageInstance;
}
