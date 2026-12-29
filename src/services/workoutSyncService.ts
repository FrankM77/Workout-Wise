import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  startAfter,
  where,
  writeBatch,
  type Firestore,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  deleteObject,
  getDownloadURL,
  ref,
  uploadBytes,
} from 'firebase/storage';
import { LOCATION_META } from '@/data/metadata';
import { RECOVERY_LOOKBACK_HOURS } from '@/engine/recoveryEngine';
import { getFirebaseDb, getFirebaseStorage } from '@/firebase';
import {
  activeWorkoutFromFirestore,
  activeWorkoutToFirestore,
  completedWorkoutFromFirestore,
  completedWorkoutToFirestore,
  customEquipmentFromFirestore,
  customEquipmentToFirestore,
  inventoryAssignmentFromFirestore,
  inventoryAssignmentToFirestore,
  planFromFirestore,
  planToFirestore,
  progressionsFromFirestore,
  progressionsToFirestore,
  stripUndefined,
} from '@/mappers/firestoreMappers';
import type {
  ActiveWorkout,
  CompletedWorkout,
  CustomEquipmentItem,
  ExerciseProgression,
  LocationId,
  LocationInventoryAssignment,
  PlanSettings,
  RecoverySnapshot,
} from '@/models/types';

export const HISTORY_PAGE_SIZE = 25;

export function getRecoveryWindowCutoffISO(now: Date = new Date()): string {
  // Include a small 1-hour clock-skew cushion beyond RECOVERY_LOOKBACK_HOURS
  return new Date(now.getTime() - (RECOVERY_LOOKBACK_HOURS + 1) * 60 * 60 * 1000).toISOString();
}

export const ALLOWED_IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
]);
export const MAX_EQUIPMENT_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

export function validateEquipmentPhotoFile(file: File): string | null {
  if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
    return 'Please choose a JPEG, PNG, WebP, or HEIC image.';
  }
  if (file.size > MAX_EQUIPMENT_IMAGE_BYTES) {
    return 'Image must be 5 MB or smaller.';
  }
  return null;
}

export async function uploadCustomEquipmentPhoto(
  uid: string,
  equipmentId: string,
  file: File,
): Promise<{ photoPath: string; photoUrl: string }> {
  const validationError = validateEquipmentPhotoFile(file);
  if (validationError) {
    throw new Error(validationError);
  }

  const storage = getFirebaseStorage();
  if (!storage) {
    throw new Error('Firebase Storage is not configured.');
  }

  const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg';
  const safeExt = ext.replace(/[^a-z0-9]/g, '') || 'jpg';
  const photoPath = `users/${uid}/customEquipment/${equipmentId}/${Date.now()}.${safeExt}`;
  const storageRef = ref(storage, photoPath);

  await uploadBytes(storageRef, file, {
    contentType: file.type,
    customMetadata: { ownerUid: uid, equipmentId },
  });
  const photoUrl = await getDownloadURL(storageRef);
  return { photoPath, photoUrl };
}

export async function deleteCustomEquipmentPhoto(photoPath?: string): Promise<void> {
  if (!photoPath) return;
  const storage = getFirebaseStorage();
  if (!storage) return;
  try {
    await deleteObject(ref(storage, photoPath));
  } catch {
    // Ignore missing object errors
  }
}

export async function savePlanToCloud(
  uid: string,
  plan: PlanSettings,
  dbOverride?: Firestore,
): Promise<void> {
  const db = dbOverride ?? getFirebaseDb();
  if (!db) return;
  const planRef = doc(db, 'users', uid, 'config', 'plan');
  await setDoc(planRef, planToFirestore(plan), { merge: true });
}

export async function saveLocationProfileToCloud(
  uid: string,
  locationId: LocationId,
  dbOverride?: Firestore,
): Promise<void> {
  const db = dbOverride ?? getFirebaseDb();
  if (!db) return;
  const locRef = doc(db, 'users', uid, 'locations', locationId);
  const meta = LOCATION_META[locationId];
  await setDoc(
    locRef,
    {
      id: locationId,
      label: meta.label,
      description: meta.description,
      isNoEquipmentConstraint: locationId === 'no_equipment',
      updatedAt: new Date().toISOString(),
    },
    { merge: true },
  );
}

export async function saveInventoryAssignmentToCloud(
  uid: string,
  assignment: LocationInventoryAssignment,
  dbOverride?: Firestore,
): Promise<void> {
  const db = dbOverride ?? getFirebaseDb();
  if (!db) return;
  await saveLocationProfileToCloud(uid, assignment.locationId, db);
  const refDoc = doc(
    db,
    'users',
    uid,
    'locations',
    assignment.locationId,
    'inventory',
    assignment.id,
  );
  await setDoc(refDoc, inventoryAssignmentToFirestore(assignment), { merge: true });
}

export async function deleteInventoryAssignmentFromCloud(
  uid: string,
  locationId: Exclude<LocationId, 'no_equipment'>,
  assignmentId: string,
  dbOverride?: Firestore,
): Promise<void> {
  const db = dbOverride ?? getFirebaseDb();
  if (!db) return;
  const refDoc = doc(db, 'users', uid, 'locations', locationId, 'inventory', assignmentId);
  await deleteDoc(refDoc);
}

export async function saveCustomEquipmentToCloud(
  uid: string,
  item: CustomEquipmentItem,
  dbOverride?: Firestore,
): Promise<void> {
  const db = dbOverride ?? getFirebaseDb();
  if (!db) return;
  const eqRef = doc(db, 'users', uid, 'customEquipment', item.id);
  await setDoc(eqRef, customEquipmentToFirestore(item, uid), { merge: true });
}

export async function deleteCustomEquipmentFromCloud(
  uid: string,
  equipmentId: string,
  dbOverride?: Firestore,
): Promise<void> {
  const db = dbOverride ?? getFirebaseDb();
  if (!db) return;
  await deleteDoc(doc(db, 'users', uid, 'customEquipment', equipmentId));
}

export async function saveActiveWorkoutToCloud(
  uid: string,
  workout: ActiveWorkout,
  dbOverride?: Firestore,
): Promise<void> {
  const db = dbOverride ?? getFirebaseDb();
  if (!db) return;
  const refDoc = doc(db, 'users', uid, 'state', 'activeWorkout');
  await setDoc(refDoc, activeWorkoutToFirestore(workout), { merge: true });
}

export async function saveProgressionsToCloud(
  uid: string,
  progressions: Record<string, ExerciseProgression>,
  dbOverride?: Firestore,
): Promise<void> {
  const db = dbOverride ?? getFirebaseDb();
  if (!db) return;
  const refDoc = doc(db, 'users', uid, 'state', 'progressions');
  await setDoc(refDoc, progressionsToFirestore(progressions), { merge: true });
}

/**
 * Atomic, offline-capable workout completion batch:
 * - Creates immutable `users/{uid}/workouts/{sourceWorkoutId}` (deterministic ID enforces idempotency)
 * - Updates derived `users/{uid}/state/recovery` snapshot
 * - Updates `users/{uid}/state/progressions`
 * - Replaces `users/{uid}/state/activeWorkout` with the next generated session
 */
export async function commitCompletedWorkoutBatch(params: {
  uid: string;
  completedWorkout: CompletedWorkout;
  recoverySnapshot: RecoverySnapshot;
  progressions: Record<string, ExerciseProgression>;
  nextActiveWorkout: ActiveWorkout;
  dbOverride?: Firestore;
}): Promise<void> {
  const db = params.dbOverride ?? getFirebaseDb();
  if (!db) return;

  const workoutDocId = params.completedWorkout.sourceWorkoutId ?? params.completedWorkout.id;
  const batch = writeBatch(db);

  batch.set(
    doc(db, 'users', params.uid, 'workouts', workoutDocId),
    completedWorkoutToFirestore({
      ...params.completedWorkout,
      sourceWorkoutId: workoutDocId,
    }),
  );

  batch.set(
    doc(db, 'users', params.uid, 'state', 'recovery'),
    stripUndefined(params.recoverySnapshot),
  );

  batch.set(
    doc(db, 'users', params.uid, 'state', 'progressions'),
    progressionsToFirestore(params.progressions),
  );

  batch.set(
    doc(db, 'users', params.uid, 'state', 'activeWorkout'),
    activeWorkoutToFirestore(params.nextActiveWorkout),
  );

  await batch.commit();
}

export async function loadOlderWorkoutsPage(
  uid: string,
  beforeCompletedAtISO: string,
  pageSize: number = HISTORY_PAGE_SIZE,
  dbOverride?: Firestore,
): Promise<{ workouts: CompletedWorkout[]; hasMore: boolean }> {
  const db = dbOverride ?? getFirebaseDb();
  if (!db) return { workouts: [], hasMore: false };

  const q = query(
    collection(db, 'users', uid, 'workouts'),
    orderBy('completedAt', 'desc'),
    startAfter(beforeCompletedAtISO),
    limit(pageSize + 1),
  );

  const snap = await getDocs(q);
  const all = snap.docs.map((d) =>
    completedWorkoutFromFirestore(d.id, d.data() as Record<string, unknown>),
  );
  const hasMore = all.length > pageSize;
  return { workouts: all.slice(0, pageSize), hasMore };
}

export interface UserSyncCallbacks {
  onPlan: (plan: PlanSettings | null, meta: { fromCache: boolean; hasPendingWrites: boolean }) => void;
  onActiveWorkout: (
    workout: ActiveWorkout | null,
    meta: { fromCache: boolean; hasPendingWrites: boolean },
  ) => void;
  onWorkouts: (
    workouts: CompletedWorkout[],
    meta: { fromCache: boolean; hasPendingWrites: boolean; hasMoreHistory: boolean },
  ) => void;
  onProgressions: (
    progressions: Record<string, ExerciseProgression>,
    meta: { fromCache: boolean; hasPendingWrites: boolean },
  ) => void;
  onCustomEquipment: (items: CustomEquipmentItem[]) => void;
  onInventoryForLocation: (
    locationId: Exclude<LocationId, 'no_equipment'>,
    assignments: LocationInventoryAssignment[],
  ) => void;
  onError: (err: Error) => void;
}

/**
 * Subscribes to all owner-scoped Firestore collections for a signed-in user.
 * Guarantees 100% of completed workouts within the 7-day (168h) recovery & MRV window are always loaded
 * alongside the initial paginated History window.
 */
export function subscribeToUserWorkspace(
  uid: string,
  callbacks: UserSyncCallbacks,
  dbOverride?: Firestore,
): Unsubscribe {
  const db = dbOverride ?? getFirebaseDb();
  if (!db) return () => {};

  const unsubs: Unsubscribe[] = [];

  // 1. Plan settings
  unsubs.push(
    onSnapshot(
      doc(db, 'users', uid, 'config', 'plan'),
      (snap) => {
        callbacks.onPlan(
          snap.exists() ? planFromFirestore(snap.data() as Record<string, unknown>) : null,
          { fromCache: snap.metadata.fromCache, hasPendingWrites: snap.metadata.hasPendingWrites },
        );
      },
      (err) => callbacks.onError(err),
    ),
  );

  // 2. Active workout
  unsubs.push(
    onSnapshot(
      doc(db, 'users', uid, 'state', 'activeWorkout'),
      (snap) => {
        callbacks.onActiveWorkout(
          snap.exists()
            ? activeWorkoutFromFirestore(snap.data() as Record<string, unknown>)
            : null,
          { fromCache: snap.metadata.fromCache, hasPendingWrites: snap.metadata.hasPendingWrites },
        );
      },
      (err) => callbacks.onError(err),
    ),
  );

  // 3. Progressions
  unsubs.push(
    onSnapshot(
      doc(db, 'users', uid, 'state', 'progressions'),
      (snap) => {
        callbacks.onProgressions(
          snap.exists()
            ? progressionsFromFirestore(snap.data() as Record<string, unknown>)
            : {},
          { fromCache: snap.metadata.fromCache, hasPendingWrites: snap.metadata.hasPendingWrites },
        );
      },
      (err) => callbacks.onError(err),
    ),
  );

  // 4. Workouts: combine recovery-window query (RECOVERY_LOOKBACK_HOURS = 168h, unbounded) + initial paginated history page
  let recoveryWindowMap = new Map<string, CompletedWorkout>();
  let recentPageMap = new Map<string, CompletedWorkout>();
  let hasMoreHistory = false;

  const emitMergedWorkouts = (meta: { fromCache: boolean; hasPendingWrites: boolean }) => {
    const merged = new Map<string, CompletedWorkout>([...recentPageMap, ...recoveryWindowMap]);
    const list = Array.from(merged.values()).sort((a, b) => {
      const aMs = new Date(a.completedAt).getTime();
      const bMs = new Date(b.completedAt).getTime();
      return (Number.isFinite(bMs) ? bMs : 0) - (Number.isFinite(aMs) ? aMs : 0);
    });
    callbacks.onWorkouts(list, { ...meta, hasMoreHistory });
  };

  const windowCutoffISO = getRecoveryWindowCutoffISO();

  unsubs.push(
    onSnapshot(
      query(
        collection(db, 'users', uid, 'workouts'),
        where('completedAt', '>=', windowCutoffISO),
        orderBy('completedAt', 'desc'),
      ),
      (snap) => {
        recoveryWindowMap = new Map(
          snap.docs.map((d) => {
            const workout = completedWorkoutFromFirestore(
              d.id,
              d.data() as Record<string, unknown>,
            );
            return [workout.sourceWorkoutId ?? workout.id, workout];
          }),
        );
        emitMergedWorkouts({
          fromCache: snap.metadata.fromCache,
          hasPendingWrites: snap.metadata.hasPendingWrites,
        });
      },
      (err) => callbacks.onError(err),
    ),
  );

  unsubs.push(
    onSnapshot(
      query(
        collection(db, 'users', uid, 'workouts'),
        orderBy('completedAt', 'desc'),
        limit(HISTORY_PAGE_SIZE + 1),
      ),
      (snap) => {
        const docs = snap.docs.map((d) =>
          completedWorkoutFromFirestore(d.id, d.data() as Record<string, unknown>),
        );
        hasMoreHistory = docs.length > HISTORY_PAGE_SIZE;
        recentPageMap = new Map(
          docs.slice(0, HISTORY_PAGE_SIZE).map((w) => [w.sourceWorkoutId ?? w.id, w]),
        );
        emitMergedWorkouts({
          fromCache: snap.metadata.fromCache,
          hasPendingWrites: snap.metadata.hasPendingWrites,
        });
      },
      (err) => callbacks.onError(err),
    ),
  );

  // 5. Custom equipment definitions
  unsubs.push(
    onSnapshot(
      collection(db, 'users', uid, 'customEquipment'),
      (snap) => {
        callbacks.onCustomEquipment(
          snap.docs.map((d) =>
            customEquipmentFromFirestore(d.id, d.data() as Record<string, unknown>),
          ),
        );
      },
      (err) => callbacks.onError(err),
    ),
  );

  // 6. Per-location equipment inventory subcollections
  const locations: Array<Exclude<LocationId, 'no_equipment'>> = ['gym', 'hotel', 'home'];
  for (const locId of locations) {
    unsubs.push(
      onSnapshot(
        collection(db, 'users', uid, 'locations', locId, 'inventory'),
        (snap) => {
          callbacks.onInventoryForLocation(
            locId,
            snap.docs.map((d) =>
              inventoryAssignmentFromFirestore(d.id, d.data() as Record<string, unknown>),
            ),
          );
        },
        (err) => callbacks.onError(err),
      ),
    );
  }

  return () => {
    for (const unsub of unsubs) {
      unsub();
    }
  };
}
