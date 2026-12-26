import fs from 'fs';
import path from 'path';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';
import { ref, uploadBytes } from 'firebase/storage';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

const PROJECT_ID = 'demo-workout-wise';

describe('Firebase Emulator Security Rules (Firestore & Storage)', () => {
  let testEnv: RulesTestEnvironment;

  beforeAll(async () => {
    testEnv = await initializeTestEnvironment({
      projectId: PROJECT_ID,
      firestore: {
        host: process.env.VITE_FIREBASE_EMULATOR_HOST || '127.0.0.1',
        port: Number(process.env.VITE_FIREBASE_FIRESTORE_EMULATOR_PORT || 8080),
        rules: fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8'),
      },
      storage: {
        host: process.env.VITE_FIREBASE_EMULATOR_HOST || '127.0.0.1',
        port: Number(process.env.VITE_FIREBASE_STORAGE_EMULATOR_PORT || 9199),
        rules: fs.readFileSync(path.resolve(process.cwd(), 'storage.rules'), 'utf8'),
      },
    });
  });

  beforeEach(async () => {
    await testEnv.clearFirestore();
  });

  afterAll(async () => {
    await testEnv.cleanup();
  });

  it('denies unauthenticated reads and writes across user documents', async () => {
    const anonDb = testEnv.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(anonDb, 'users/alice/config/plan')));
    await assertFails(setDoc(doc(anonDb, 'users/alice/config/plan'), { goal: 'build_muscle' }));
    await assertFails(getDoc(doc(anonDb, 'users/alice/customEquipment/eq-1')));
  });

  it('enforces owner-only access on Plan, Location Inventory, and Custom Equipment', async () => {
    const aliceDb = testEnv.authenticatedContext('alice').firestore();
    const bobDb = testEnv.authenticatedContext('bob').firestore();

    await assertSucceeds(
      setDoc(doc(aliceDb, 'users/alice/config/plan'), {
        goal: 'build_muscle',
        activeLocation: 'home',
      }),
    );

    await assertSucceeds(
      setDoc(doc(aliceDb, 'users/alice/locations/home/inventory/home__standard__dumbbells'), {
        id: 'home__standard__dumbbells',
        locationId: 'home',
        equipmentType: 'standard',
        equipmentId: 'dumbbells',
        configNote: '5–52.5 lb adjustable',
      }),
    );

    await assertSucceeds(
      setDoc(doc(aliceDb, 'users/alice/customEquipment/eq-rings'), {
        id: 'eq-rings',
        ownerUid: 'alice',
        title: 'Wood Gymnastic Rings',
        category: 'rope_suspension',
        capabilityTag: 'pullup_bar',
      }),
    );

    // Cross-user access must be denied
    await assertFails(getDoc(doc(bobDb, 'users/alice/config/plan')));
    await assertFails(
      getDoc(doc(bobDb, 'users/alice/locations/home/inventory/home__standard__dumbbells')),
    );
    await assertFails(getDoc(doc(bobDb, 'users/alice/customEquipment/eq-rings')));
    await assertFails(
      setDoc(doc(bobDb, 'users/alice/customEquipment/eq-hijack'), {
        id: 'eq-hijack',
        ownerUid: 'bob',
        title: 'Injected Gear',
      }),
    );
  });

  it('enforces create-only idempotency and non-empty completed sets on workouts/{workoutId}', async () => {
    const aliceDb = testEnv.authenticatedContext('alice').firestore();
    const workoutRef = doc(aliceDb, 'users/alice/workouts/wk-123');

    // Empty workout (no completed exercises) must be rejected
    await assertFails(
      setDoc(workoutRef, {
        id: 'wk-123',
        sourceWorkoutId: 'wk-123',
        exerciseCount: 0,
        exercises: [],
      }),
    );

    // Mismatched sourceWorkoutId must be rejected
    await assertFails(
      setDoc(workoutRef, {
        id: 'wk-123',
        sourceWorkoutId: 'wk-other',
        exerciseCount: 1,
        exercises: [{ exerciseId: 'barbell_deadlift', setsCompleted: 3 }],
      }),
    );

    // Valid first completion succeeds
    await assertSucceeds(
      setDoc(workoutRef, {
        id: 'wk-123',
        sourceWorkoutId: 'wk-123',
        title: 'Lower Pull',
        exerciseCount: 1,
        exercises: [{ exerciseId: 'barbell_deadlift', setsCompleted: 3 }],
      }),
    );

    // Duplicate completion / mutation of immutable workout must fail
    await assertFails(
      updateDoc(workoutRef, {
        exerciseCount: 2,
      }),
    );
  });

  it('enforces owner-private Storage rules and file type/size validation on custom equipment photos', async () => {
    const aliceStorage = testEnv.authenticatedContext('alice').storage();
    const bobStorage = testEnv.authenticatedContext('bob').storage();
    const smallImage = new Uint8Array([137, 80, 78, 71]);

    // Owner image upload succeeds
    await assertSucceeds(
      uploadBytes(ref(aliceStorage, 'users/alice/customEquipment/eq-1/photo.png'), smallImage, {
        contentType: 'image/png',
      }),
    );

    // Non-image content type rejected
    await assertFails(
      uploadBytes(ref(aliceStorage, 'users/alice/customEquipment/eq-1/doc.pdf'), smallImage, {
        contentType: 'application/pdf',
      }),
    );

    // Cross-user upload rejected
    await assertFails(
      uploadBytes(ref(bobStorage, 'users/alice/customEquipment/eq-1/spoof.png'), smallImage, {
        contentType: 'image/png',
      }),
    );
  });
});
