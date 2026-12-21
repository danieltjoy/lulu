import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  DocumentData,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  QueryDocumentSnapshot,
  serverTimestamp,
  setDoc,
  startAfter,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db } from '../firebase';
import { handleFirestoreError, OperationType } from '../utils/firebaseError';
import { collectSharePairsForCascadeDelete } from './planSharingService';
import { planCascadeDeleteBatches } from '../utils/planSharing';
import {
  LivingProfileContextPayload,
  isValidCalendarDate,
  parseSleepReport,
} from '../utils/sleepValidation';
import {
  aggregateSleepTrends,
  AssessmentRecord,
  calculateAgeMonthsFromDob,
  ChildProfileRecord,
  formatTimestampDate,
  getBrowserTimezone,
  ProfileStatus,
  SleepLogEntry,
  validateSleepLogInput,
} from '../utils/sleepProfileAnalytics';
import {
  computePaginatedFetchLimit,
  executeQueryWithIndexFallback,
  isOrderedFirestoreQueriesEnabled,
  slicePaginatedItems,
  sortChildProfilesForUser,
  sortSleepLogsDescending,
} from '../utils/firestoreQueryConfig';
import {
  buildSleepLogUpdatePlan,
  SleepLogClearableField,
} from '../utils/sleepLogUpdate';
import type { RecommendationRecord, SleepReviewRecord } from '../utils/adaptiveSafety';
import {
  buildHistoricalSafetyDigest,
  collectHistoricalSafetyExtraEntries,
} from '../utils/medicalSafetyGate';

const clampStr = (val: unknown, max: number) => String(val ?? '').trim().slice(0, max);

export interface UserAccountRecord {
  userId: string;
  displayName?: string;
  email?: string;
  timezone: string;
  createdAt?: any;
  updatedAt?: any;
}

export async function upsertUserAccount(user: User): Promise<UserAccountRecord> {
  const path = `users/${user.uid}`;
  try {
    const ref = doc(db, 'users', user.uid);
    const snap = await getDoc(ref);
    const detectedTz = getBrowserTimezone();

    if (snap.exists()) {
      const existing = snap.data() as UserAccountRecord;
      return {
        userId: user.uid,
        displayName: existing.displayName || user.displayName || '',
        email: existing.email || user.email || '',
        timezone: existing.timezone || detectedTz,
        createdAt: existing.createdAt,
        updatedAt: existing.updatedAt,
      };
    }

    const payload: Record<string, unknown> = {
      userId: clampStr(user.uid, 128),
      displayName: clampStr(user.displayName, 120),
      email: clampStr(user.email, 200),
      timezone: clampStr(detectedTz, 64),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, payload);
    return {
      userId: user.uid,
      displayName: payload.displayName as string,
      email: payload.email as string,
      timezone: payload.timezone as string,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
    throw error;
  }
}

export async function updateUserTimezone(userId: string, timezone: string): Promise<void> {
  const path = `users/${userId}`;
  try {
    await updateDoc(doc(db, 'users', userId), {
      timezone: clampStr(timezone, 64) || 'UTC',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
    throw error;
  }
}

export interface CreateProfileInput {
  motherName?: string;
  toddlerName: string;
  dateOfBirth?: string;
  ageMonths?: number;
  gender: 'boy' | 'girl' | 'neutral';
  timezone?: string;
  status?: ProfileStatus;
  baselineWakeTime?: string;
  baselineBedtime?: string;
  baselineNaps?: number;
  napSchedule?: string;
  typicalNapDurationMinutes?: number;
  approxTotalDailySleepHours?: number;
  nightWakingFrequency?: string;
  typicalNightWakingDuration?: string;
  fallingAsleepMethod?: string;
  nightResettleMethod?: string;
  sleepEnvironment?: string;
  preferredStyle?: string;
  primaryChallenge?: string;
  latestPlanId?: string;
  currentSleepScore?: number;
}

function buildProfileOptionalFields(
  input: Partial<CreateProfileInput>,
  payload: Record<string, unknown>
) {
  if (input.motherName !== undefined && input.motherName.trim()) {
    payload.motherName = clampStr(input.motherName, 100);
  }
  if (input.dateOfBirth !== undefined) {
    const cleanDob = clampStr(input.dateOfBirth, 10);
    if (!cleanDob || /^\d{4}-\d{2}-\d{2}$/.test(cleanDob)) {
      payload.dateOfBirth = cleanDob;
    }
  }
  if (input.timezone !== undefined) {
    payload.timezone = clampStr(input.timezone, 64);
  }
  if (input.status === 'active' || input.status === 'archived') {
    payload.status = input.status;
  }
  if (input.baselineWakeTime !== undefined) {
    payload.baselineWakeTime = clampStr(input.baselineWakeTime, 10);
  }
  if (input.baselineBedtime !== undefined) {
    payload.baselineBedtime = clampStr(input.baselineBedtime, 10);
  }
  if (typeof input.baselineNaps === 'number' && Number.isFinite(input.baselineNaps)) {
    payload.baselineNaps = Math.min(5, Math.max(0, Math.round(input.baselineNaps)));
  }
  if (input.napSchedule !== undefined) payload.napSchedule = clampStr(input.napSchedule, 120);
  if (typeof input.typicalNapDurationMinutes === 'number' && Number.isFinite(input.typicalNapDurationMinutes)) {
    payload.typicalNapDurationMinutes = Math.min(360, Math.max(0, Math.round(input.typicalNapDurationMinutes)));
  }
  if (typeof input.approxTotalDailySleepHours === 'number' && Number.isFinite(input.approxTotalDailySleepHours)) {
    payload.approxTotalDailySleepHours = Math.min(22, Math.max(2, Number(input.approxTotalDailySleepHours.toFixed(1))));
  }
  if (input.nightWakingFrequency !== undefined) payload.nightWakingFrequency = clampStr(input.nightWakingFrequency, 100);
  if (input.typicalNightWakingDuration !== undefined) payload.typicalNightWakingDuration = clampStr(input.typicalNightWakingDuration, 100);
  if (input.fallingAsleepMethod !== undefined) payload.fallingAsleepMethod = clampStr(input.fallingAsleepMethod, 200);
  if (input.nightResettleMethod !== undefined) payload.nightResettleMethod = clampStr(input.nightResettleMethod, 200);
  if (input.sleepEnvironment !== undefined) payload.sleepEnvironment = clampStr(input.sleepEnvironment, 300);
  if (input.preferredStyle !== undefined) payload.preferredStyle = clampStr(input.preferredStyle, 200);
  if (input.primaryChallenge !== undefined) payload.primaryChallenge = clampStr(input.primaryChallenge, 1000);
  if (input.latestPlanId !== undefined && input.latestPlanId.trim()) {
    payload.latestPlanId = clampStr(input.latestPlanId, 128);
  }
  if (typeof input.currentSleepScore === 'number' && Number.isFinite(input.currentSleepScore)) {
    payload.currentSleepScore = Math.min(100, Math.max(0, Math.round(input.currentSleepScore)));
  }
}

export async function createChildProfile(
  userId: string,
  input: CreateProfileInput
): Promise<string> {
  const path = 'childProfiles';
  try {
    const ref = doc(collection(db, path));
    const resolvedTimezone = clampStr(input.timezone, 64) || getBrowserTimezone();
    let resolvedAge = Math.min(120, Math.max(1, Math.round(Number(input.ageMonths) || 24)));
    if (input.dateOfBirth) {
      const calc = calculateAgeMonthsFromDob(input.dateOfBirth, undefined, resolvedTimezone);
      if (calc && calc.ageMonths >= 1) {
        resolvedAge = Math.min(120, Math.max(1, calc.ageMonths));
      }
    }

    const payload: Record<string, unknown> = {
      userId: clampStr(userId, 128),
      toddlerName: clampStr(input.toddlerName, 100) || 'Little One',
      ageMonths: resolvedAge,
      gender: input.gender === 'boy' || input.gender === 'girl' || input.gender === 'neutral'
        ? input.gender
        : 'neutral',
      timezone: resolvedTimezone,
      status: input.status === 'archived' ? 'archived' : 'active',
      baselineWakeTime: clampStr(input.baselineWakeTime, 10),
      baselineBedtime: clampStr(input.baselineBedtime, 10),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    buildProfileOptionalFields(input, payload);

    await setDoc(ref, payload);
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
    throw error;
  }
}

export async function fetchChildProfiles(
  userId: string,
  options?: { enableOrdered?: boolean }
): Promise<ChildProfileRecord[]> {
  const path = 'childProfiles';
  try {
    const colRef = collection(db, path);
    // Intentionally unbounded per userId in both branches so >50 recently updated
    // archived profiles cannot exclude older active or legacy status-less profiles.
    // Trade-off: 1 read per profile owned by userId per load (reuses userId ASC, updatedAt DESC index).
    const snap = await executeQueryWithIndexFallback(
      () => getDocs(query(colRef, where('userId', '==', userId), orderBy('updatedAt', 'desc'))),
      () => getDocs(query(colRef, where('userId', '==', userId))),
      isOrderedFirestoreQueriesEnabled({ override: options?.enableOrdered })
    );
    const mapped = snap.docs.map((d) => {
      const data = d.data() as Omit<ChildProfileRecord, 'id'>;
      const computedFromDob = data.dateOfBirth
        ? calculateAgeMonthsFromDob(data.dateOfBirth, undefined, data.timezone)
        : null;
      return {
        id: d.id,
        ...data,
        ageMonths: computedFromDob && computedFromDob.ageMonths >= 1 ? computedFromDob.ageMonths : data.ageMonths,
      };
    });
    return sortChildProfilesForUser(mapped, userId);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
    throw error;
  }
}

export async function updateChildProfile(
  profileId: string,
  updates: Partial<CreateProfileInput>
): Promise<void> {
  const path = `childProfiles/${profileId}`;
  try {
    const ref = doc(db, 'childProfiles', profileId);
    const payload: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (updates.toddlerName !== undefined) payload.toddlerName = clampStr(updates.toddlerName, 100);
    if (updates.dateOfBirth) {
      const calc = calculateAgeMonthsFromDob(updates.dateOfBirth, undefined, updates.timezone);
      if (calc && calc.ageMonths >= 1) {
        payload.ageMonths = Math.min(120, Math.max(1, calc.ageMonths));
      }
    } else if (updates.ageMonths !== undefined && Number.isFinite(Number(updates.ageMonths))) {
      payload.ageMonths = Math.min(120, Math.max(1, Math.round(Number(updates.ageMonths))));
    }
    if (updates.gender !== undefined) payload.gender = updates.gender;

    buildProfileOptionalFields(updates, payload);

    await updateDoc(ref, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
    throw error;
  }
}

export async function archiveChildProfile(profileId: string, archived: boolean): Promise<void> {
  return updateChildProfile(profileId, { status: archived ? 'archived' : 'active' });
}

export async function deleteChildProfileCascade(
  userId: string,
  profileId: string,
  deleteLinkedPlans = true
): Promise<void> {
  const path = `childProfiles/${profileId}`;
  try {
    // 1. Delete sleepLogs subcollection entries
    const logsSnap = await getDocs(
      query(collection(db, 'childProfiles', profileId, 'sleepLogs'), where('userId', '==', userId))
    );
    const assessmentsSnap = await getDocs(
      query(collection(db, 'assessments'), where('userId', '==', userId), where('profileId', '==', profileId))
    );
    const plansSnap = deleteLinkedPlans
      ? await getDocs(query(collection(db, 'plans'), where('userId', '==', userId), where('profileId', '==', profileId)))
      : null;
    const recsSnap = await getDocs(
      query(collection(db, 'recommendationHistory'), where('userId', '==', userId), where('profileId', '==', profileId))
    );
    const reviewsSnap = await getDocs(
      query(collection(db, 'sleepReviews'), where('userId', '==', userId), where('profileId', '==', profileId))
    );

    const sharePairs = plansSnap
      ? await collectSharePairsForCascadeDelete(
          userId,
          plansSnap.docs.map((d) => d.id)
        )
      : [];

    const { shareBatches, recordBatches, profileBatch } = planCascadeDeleteBatches({
      sharePairs,
      linkedRecordRefs: [
        ...logsSnap.docs.map((d) => d.ref),
        ...assessmentsSnap.docs.map((d) => d.ref),
        ...(plansSnap ? plansSnap.docs.map((d) => d.ref) : []),
        ...recsSnap.docs.map((d) => d.ref),
        ...reviewsSnap.docs.map((d) => d.ref),
      ],
      profileRef: doc(db, 'childProfiles', profileId),
    });

    // Stage 1: Delete share pairs FIRST in small batches (<= 5 pairs / 10 docs) so no public
    // share can outlive a deleted plan and every batch stays below Firestore's 20-lookup rule cap.
    // Stage 2: Delete linked logs, assessments, plans, recommendations, and reviews.
    // Stage 3: Delete childProfiles/{profileId} LAST so `isProfileOwner(profileId)` remains valid.
    for (const ops of [...shareBatches, ...recordBatches, profileBatch]) {
      const batch = writeBatch(db);
      for (const ref of ops) {
        batch.delete(ref);
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
    throw error;
  }
}

export type SleepLogPageCursor = QueryDocumentSnapshot<DocumentData> | null;

export interface FetchSleepLogsPageResult {
  logs: SleepLogEntry[];
  lastDoc: SleepLogPageCursor;
  hasMore: boolean;
}

export async function fetchSleepLogsPage(
  userId: string,
  profileId: string,
  options?: {
    pageSize?: number;
    cursor?: SleepLogPageCursor;
    enableOrdered?: boolean;
  }
): Promise<FetchSleepLogsPageResult> {
  const path = `childProfiles/${profileId}/sleepLogs`;
  const pageSize = Math.max(1, Math.min(500, Math.round(options?.pageSize ?? 90)));
  const cursor = options?.cursor ?? null;
  const useOrdered = isOrderedFirestoreQueriesEnabled({ override: options?.enableOrdered });

  try {
    const colRef = collection(db, 'childProfiles', profileId, 'sleepLogs');

    return await executeQueryWithIndexFallback(
      async () => {
        const fetchLimit = computePaginatedFetchLimit(pageSize, true);
        const q = cursor
          ? query(
              colRef,
              where('userId', '==', userId),
              orderBy('date', 'desc'),
              startAfter(cursor),
              limit(fetchLimit)
            )
          : query(
              colRef,
              where('userId', '==', userId),
              orderBy('date', 'desc'),
              limit(fetchLimit)
            );
        const snap = await getDocs(q);
        const { items, hasMore } = slicePaginatedItems(snap.docs, pageSize, true);
        const mapped = items.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<SleepLogEntry, 'id'>),
        }));
        return {
          logs: sortSleepLogsDescending(mapped),
          lastDoc: items.length > 0 ? items[items.length - 1] : null,
          hasMore,
        };
      },
      async () => {
        // Legacy unordered queries cannot guarantee cursor continuity across pages
        if (cursor) {
          return { logs: [], lastDoc: null, hasMore: false };
        }
        const snap = await getDocs(query(colRef, where('userId', '==', userId), limit(pageSize)));
        const mapped = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<SleepLogEntry, 'id'>),
        }));
        return {
          logs: sortSleepLogsDescending(mapped),
          lastDoc: null,
          hasMore: false,
        };
      },
      useOrdered
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
    throw error;
  }
}

export async function fetchSleepLogs(
  userId: string,
  profileId: string,
  maxLogs = 90,
  options?: { enableOrdered?: boolean }
): Promise<SleepLogEntry[]> {
  const page = await fetchSleepLogsPage(userId, profileId, {
    pageSize: maxLogs,
    enableOrdered: options?.enableOrdered,
  });
  return page.logs;
}

function buildSleepLogFirestoreFields(log: SleepLogEntry): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    date: log.date,
    wakeTime: log.wakeTime || '',
    bedtime: log.bedtime || '',
    napSkipped: Boolean(log.napSkipped),
  };

  if (log.fellAsleepTime) payload.fellAsleepTime = log.fellAsleepTime;
  if (typeof log.nightWakingsCount === 'number') payload.nightWakingsCount = log.nightWakingsCount;
  if (typeof log.nightWakingDurationMinutes === 'number') payload.nightWakingDurationMinutes = log.nightWakingDurationMinutes;
  if (log.neededParentAssistance) payload.neededParentAssistance = log.neededParentAssistance;

  if (typeof log.napCount === 'number') payload.napCount = log.napCount;
  if (log.napStart) payload.napStart = log.napStart;
  if (log.napEnd) payload.napEnd = log.napEnd;
  if (typeof log.napDurationMinutes === 'number') payload.napDurationMinutes = log.napDurationMinutes;

  if (log.fallingAsleepBehavior) payload.fallingAsleepBehavior = clampStr(log.fallingAsleepBehavior, 200);
  if (typeof log.resistedBedtime === 'boolean') payload.resistedBedtime = log.resistedBedtime;
  if (typeof log.wokeCrying === 'boolean') payload.wokeCrying = log.wokeCrying;
  if (typeof log.requiredComfort === 'boolean') payload.requiredComfort = log.requiredComfort;
  if (log.notableChanges) payload.notableChanges = clampStr(log.notableChanges, 300);

  if (log.resettledWith) payload.resettledWith = clampStr(log.resettledWith, 300);
  if (log.parentNotes) payload.parentNotes = clampStr(log.parentNotes, 500);
  if (log.parentFeeling) payload.parentFeeling = log.parentFeeling;
  if (log.followedRoutine) payload.followedRoutine = log.followedRoutine;
  if (typeof log.isEstimated === 'boolean') payload.isEstimated = log.isEstimated;

  return payload;
}

export async function addSleepLog(
  userId: string,
  profileId: string,
  rawInput: unknown
): Promise<string> {
  const check = validateSleepLogInput(rawInput);
  if (!check.ok) {
    const errMsg = 'error' in check ? check.error : 'Invalid sleep log entry.';
    throw new Error(errMsg);
  }
  const log = check.data;
  const path = `childProfiles/${profileId}/sleepLogs`;
  try {
    // Prevent duplicate logs for the same child + date
    const dupQuery = query(
      collection(db, 'childProfiles', profileId, 'sleepLogs'),
      where('userId', '==', userId),
      where('date', '==', log.date),
      limit(1)
    );
    const dupSnap = await getDocs(dupQuery);
    if (!dupSnap.empty) {
      throw new Error(`A sleep record for ${log.date} already exists. Please edit the existing record instead.`);
    }

    // Use date as deterministic doc ID for new logs so concurrent saves also cannot duplicate
    const ref = doc(db, 'childProfiles', profileId, 'sleepLogs', log.date);
    const payload: Record<string, unknown> = {
      userId: clampStr(userId, 128),
      profileId: clampStr(profileId, 128),
      ...buildSleepLogFirestoreFields(log),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(ref, payload);
    return ref.id;
  } catch (error: any) {
    if (error?.message?.includes('already exists')) throw error;
    handleFirestoreError(error, OperationType.CREATE, path);
    throw error;
  }
}

export async function updateSleepLog(
  userId: string,
  profileId: string,
  logId: string,
  rawInput: unknown,
  options?: {
    clearStaleNapZeroFields?: boolean;
    clearFields?: readonly SleepLogClearableField[];
    existingEntry?: Partial<SleepLogEntry>;
  }
): Promise<string> {
  const path = `childProfiles/${profileId}/sleepLogs/${logId}`;
  const oldRef = doc(db, 'childProfiles', profileId, 'sleepLogs', logId);
  let targetOp: OperationType = OperationType.UPDATE;

  try {
    let existing = options?.existingEntry;
    if (!existing) {
      const oldSnap = await getDoc(oldRef);
      if (!oldSnap.exists()) {
        throw new Error('Sleep record was not found.');
      }
      existing = oldSnap.data() as Partial<SleepLogEntry>;
    }

    const planResult = buildSleepLogUpdatePlan({
      userId,
      profileId,
      logId,
      existing,
      rawInput,
      options,
    });
    if (!planResult.ok) {
      throw new Error('error' in planResult ? planResult.error : 'Invalid sleep log entry.');
    }
    const { plan } = planResult;

    // Prevent moving an edited entry onto another date that already has a log
    const dupQuery = query(
      collection(db, 'childProfiles', profileId, 'sleepLogs'),
      where('userId', '==', userId),
      where('date', '==', plan.validatedEntry.date),
      limit(2)
    );
    const dupSnap = await getDocs(dupQuery);
    const collision = dupSnap.docs.find((d) => d.id !== logId);
    if (collision) {
      throw new Error(
        `Another sleep record for ${plan.validatedEntry.date} already exists. Edit that record directly instead.`
      );
    }

    if (plan.mode === 'migrate_date_key') {
      targetOp = OperationType.WRITE;
      const newRef = doc(db, 'childProfiles', profileId, 'sleepLogs', plan.targetLogId);
      const batch = writeBatch(db);
      batch.set(newRef, {
        ...plan.migratedDocument,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.delete(oldRef);
      await batch.commit();
      return plan.targetLogId;
    }

    const updatePayload: Record<string, unknown> = {
      ...plan.setFields,
      updatedAt: serverTimestamp(),
    };
    for (const field of plan.fieldsToDelete) {
      if (!(field in updatePayload)) {
        updatePayload[field] = deleteField();
      }
    }

    await updateDoc(oldRef, updatePayload);
    return plan.targetLogId;
  } catch (error: any) {
    const msg = String(error?.message || '');
    if (
      msg.includes('already exists') ||
      msg.includes('was not found') ||
      msg.includes('Invalid ') ||
      msg.includes('Sleep record ') ||
      msg.includes('must be ') ||
      msg.includes('Enter at least one') ||
      msg.includes('Provide both nap') ||
      msg.includes('Nap end time')
    ) {
      throw error;
    }
    handleFirestoreError(error, targetOp, path);
    throw error;
  }
}

export async function removeSleepLog(profileId: string, logId: string): Promise<void> {
  const path = `childProfiles/${profileId}/sleepLogs/${logId}`;
  try {
    await deleteDoc(doc(db, 'childProfiles', profileId, 'sleepLogs', logId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
    throw error;
  }
}

export async function saveAssessment(
  userId: string,
  profileId: string,
  source: 'initial_assessment' | 'child_reassessment',
  inputs: {
    toddlerName: string;
    age: number;
    wakeTime: string;
    bedtime: string;
    naps: number;
    napStart?: string;
    napEnd?: string;
    nightWakings: number;
    wakeDuration?: string;
    resettleMethod?: string;
    problem: string;
    emotionalState?: string;
    parentStyle?: string;
  },
  planId?: string
): Promise<string> {
  const path = 'assessments';
  try {
    const ref = doc(collection(db, path));
    const payload: Record<string, unknown> = {
      userId: clampStr(userId, 128),
      profileId: clampStr(profileId, 128),
      source,
      toddlerName: clampStr(inputs.toddlerName, 100),
      ageMonths: Math.min(120, Math.max(1, Math.round(Number(inputs.age) || 24))),
      wakeTime: clampStr(inputs.wakeTime, 10),
      bedtime: clampStr(inputs.bedtime, 10),
      naps: Math.min(5, Math.max(0, Math.round(Number(inputs.naps) || 0))),
      nightWakings: Math.min(15, Math.max(0, Math.round(Number(inputs.nightWakings) || 0))),
      problem: clampStr(inputs.problem, 1000),
      createdAt: serverTimestamp(),
    };
    if (planId?.trim()) payload.planId = clampStr(planId, 128);
    if (inputs.napStart?.trim()) payload.napStart = clampStr(inputs.napStart, 10);
    if (inputs.napEnd?.trim()) payload.napEnd = clampStr(inputs.napEnd, 10);
    if (inputs.wakeDuration?.trim()) payload.wakeDuration = clampStr(inputs.wakeDuration, 50);
    if (inputs.resettleMethod?.trim()) payload.resettleMethod = clampStr(inputs.resettleMethod, 300);
    if (inputs.emotionalState?.trim()) payload.emotionalState = clampStr(inputs.emotionalState, 200);
    if (inputs.parentStyle?.trim()) payload.parentStyle = clampStr(inputs.parentStyle, 200);

    await setDoc(ref, payload);
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
    throw error;
  }
}

export async function fetchUserAssessments(
  userId: string,
  options?: { enableOrdered?: boolean }
): Promise<AssessmentRecord[]> {
  const path = 'assessments';
  try {
    const colRef = collection(db, path);
    const snap = await executeQueryWithIndexFallback(
      () => getDocs(query(colRef, where('userId', '==', userId), orderBy('createdAt', 'desc'), limit(50))),
      () => getDocs(query(colRef, where('userId', '==', userId), limit(50))),
      isOrderedFirestoreQueriesEnabled({ override: options?.enableOrdered })
    );
    const list = snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<AssessmentRecord, 'id'>),
    }));
    list.sort((a: any, b: any) => {
      const tA = a.createdAt?.toDate ? a.createdAt.toDate().getTime() : 0;
      const tB = b.createdAt?.toDate ? b.createdAt.toDate().getTime() : 0;
      return tB - tA;
    });
    return list;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
    throw error;
  }
}

export async function fetchUserPlans(
  userId: string,
  maxPlans = 50,
  options?: { enableOrdered?: boolean }
): Promise<any[]> {
  const path = 'plans';
  try {
    const safeLimit = Math.max(1, Math.min(200, Math.round(maxPlans)));
    const colRef = collection(db, path);
    const snap = await executeQueryWithIndexFallback(
      () => getDocs(query(colRef, where('userId', '==', userId), orderBy('createdAt', 'desc'), limit(safeLimit))),
      () => getDocs(query(colRef, where('userId', '==', userId), limit(safeLimit))),
      isOrderedFirestoreQueriesEnabled({ override: options?.enableOrdered })
    );
    const list = snap.docs.map((docSnap) => ({
      id: docSnap.id,
      ...docSnap.data(),
    }));
    list.sort((a: any, b: any) => {
      const tA = a.createdAt?.toDate ? a.createdAt.toDate().getTime() : 0;
      const tB = b.createdAt?.toDate ? b.createdAt.toDate().getTime() : 0;
      return tB - tA;
    });
    return list;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
    throw error;
  }
}

export async function assignLegacyPlanToChild(planId: string, profileId: string): Promise<void> {
  const path = `plans/${planId}`;
  try {
    await updateDoc(doc(db, 'plans', planId), {
      profileId: clampStr(profileId, 128),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
    throw error;
  }
}

export async function saveAdaptivePlan(
  userId: string,
  profile: ChildProfileRecord,
  content: string,
  nextVersion: number
): Promise<{ planId: string; sleepScore: number | null }> {
  const path = 'plans';
  try {
    const planRef = doc(collection(db, path));
    const parsed = parseSleepReport(content, true);
    const payload: Record<string, unknown> = {
      userId: clampStr(userId, 128),
      content: clampStr(content, 100000),
      toddlerName: clampStr(profile.toddlerName, 100),
      mode: 'adaptive_checkin',
      planVersion: Math.max(1, Math.min(1000, Math.round(nextVersion))),
      createdAt: serverTimestamp(),
    };
    if (profile.id) payload.profileId = clampStr(profile.id, 128);
    if (profile.latestPlanId) payload.parentPlanId = clampStr(profile.latestPlanId, 128);

    await setDoc(planRef, payload);

    if (profile.id) {
      await updateChildProfile(profile.id, {
        latestPlanId: planRef.id,
        ...(parsed.sleepScore !== null ? { currentSleepScore: parsed.sleepScore } : {}),
      });
    }

    return { planId: planRef.id, sleepScore: parsed.sleepScore };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
    throw error;
  }
}

/**
 * Builds structured historical and routine context from a child's Living Sleep Profile
 * for context-aware Gemini plan generation while strictly separating known vs missing data.
 */
export function buildLivingContextForChild(
  profile: ChildProfileRecord,
  recentLogs: SleepLogEntry[],
  previousAssessment?: AssessmentRecord | null,
  options?: {
    hasMoreUnfetchedLogs?: boolean | 'unknown';
    initialAssessment?: AssessmentRecord | null;
    latestAssessment?: AssessmentRecord | null;
    reviews?: SleepReviewRecord[];
    recommendations?: RecommendationRecord[];
  }
): LivingProfileContextPayload {
  const logs14 = recentLogs.slice(0, 14);
  const trends = aggregateSleepTrends(logs14, {
    baselineWakeTime: profile.baselineWakeTime,
    baselineBedtime: profile.baselineBedtime,
    ageMonths: profile.ageMonths,
  });

  const recentLogsSummary = logs14.length > 0
    ? `${logs14.length} logged day(s) (${trends.dateRange?.start} to ${trends.dateRange?.end}). Avg bedtime ${trends.avgBedtime ?? 'Unknown'}, avg wake ${trends.avgWakeTime ?? 'Unknown'}, avg wakings ${trends.avgNightWakings}/night, nap days ${trends.napDaysCount}/${logs14.length}.`
    : 'No daily sleep logs recorded yet.';

  const observationSnippets = logs14
    .slice(0, 5)
    .map((l) => [l.date, l.fallingAsleepBehavior, l.resettledWith, l.notableChanges, l.parentNotes].filter(Boolean).join(': '))
    .filter((s) => s.includes(':'))
    .join(' | ');

  const latestAssm =
    options?.latestAssessment !== undefined ? options.latestAssessment : previousAssessment ?? null;
  const initialAssm =
    options?.initialAssessment !== undefined
      ? options.initialAssessment
      : previousAssessment?.source === 'initial_assessment'
        ? previousAssessment
        : null;

  const isDistinctInitial = Boolean(
    initialAssm && (!latestAssm || initialAssm.id !== latestAssm.id)
  );

  const summaryParts: string[] = [];
  if (latestAssm) {
    const label =
      latestAssm.source === 'initial_assessment' && !isDistinctInitial
        ? 'Initial assessment'
        : 'Latest assessment';
    summaryParts.push(
      `${label}: wake ${latestAssm.wakeTime || 'unknown'}, bed ${latestAssm.bedtime || 'unknown'}, naps ${latestAssm.naps}, wakings ${latestAssm.nightWakings}/night${latestAssm.emotionalState ? `, parent state "${latestAssm.emotionalState}"` : ''}, concern "${latestAssm.problem}".`
    );
  }
  if (isDistinctInitial && initialAssm) {
    summaryParts.push(
      `Initial assessment: wake ${initialAssm.wakeTime || 'unknown'}, bed ${initialAssm.bedtime || 'unknown'}, naps ${initialAssm.naps}, wakings ${initialAssm.nightWakings}/night${initialAssm.emotionalState ? `, parent state "${initialAssm.emotionalState}"` : ''}, concern "${initialAssm.problem}".`
    );
  }
  const previousAssessmentSummary =
    summaryParts.length > 0 ? summaryParts.join(' ').slice(0, 1200) : undefined;

  const missingParts: string[] = [];
  if (!profile.dateOfBirth) missingParts.push('Exact date of birth not saved (using stated age in months)');
  if (!profile.sleepEnvironment) missingParts.push('Sleep environment details not specified');
  if (!profile.fallingAsleepMethod) missingParts.push('Usual falling-asleep method not specified on profile');
  if (logs14.length === 0) missingParts.push('No daily sleep history logs available yet');
  if (trends.estimatedLogsCount > 0) missingParts.push(`${trends.estimatedLogsCount} recent log(s) marked as parent-estimated`);

  const resolveAssmDate = (assm: AssessmentRecord) =>
    formatTimestampDate(assm.createdAt, profile.timezone) || undefined;

  const assessmentsForDigest = [
    ...(isDistinctInitial && initialAssm
      ? [{
          id: initialAssm.id,
          source: initialAssm.source,
          isInitial: true,
          observedDate: resolveAssmDate(initialAssm),
          problem: initialAssm.problem,
          resettleMethod: initialAssm.resettleMethod,
          emotionalState: initialAssm.emotionalState,
        }]
      : []),
    ...(latestAssm
      ? [{
          id: latestAssm.id,
          source: latestAssm.source,
          isInitial: latestAssm.source === 'initial_assessment',
          observedDate: resolveAssmDate(latestAssm),
          problem: latestAssm.problem,
          resettleMethod: latestAssm.resettleMethod,
          emotionalState: latestAssm.emotionalState,
        }]
      : []),
  ];

  const reviewsForDigest = (options?.reviews || []).map((rev) => ({
    id: rev.id,
    observedDate: formatTimestampDate(rev.createdAt, profile.timezone) || undefined,
    childContextSummary: rev.childContextSummary,
    nextReviewSuggested: rev.nextReviewSuggested,
    parentConcerns: rev.parentConcerns,
    areasNeedingAttention: rev.progressSummary?.areasNeedingAttention,
  }));

  const recsForDigest = (options?.recommendations || []).map((rec) => {
    const trimmedReviewDate = typeof rec.reviewDate === 'string' ? rec.reviewDate.trim() : '';
    const validReviewDate = trimmedReviewDate && isValidCalendarDate(trimmedReviewDate) ? trimmedReviewDate : undefined;
    const fallbackTsDate =
      formatTimestampDate(rec.updatedAt, profile.timezone) ||
      formatTimestampDate(rec.createdAt, profile.timezone) ||
      undefined;
    return {
      id: rec.id,
      observedDate: validReviewDate || fallbackTsDate || (trimmedReviewDate || undefined),
      title: rec.title,
      description: rec.description,
      reason: rec.reason,
      parentComment: rec.parentComment,
    };
  });

  const extraEntries = collectHistoricalSafetyExtraEntries({
    assessments: assessmentsForDigest,
    reviews: reviewsForDigest,
    recommendations: recsForDigest,
  });

  const { digest, coverage } = buildHistoricalSafetyDigest(recentLogs, {
    hasMoreUnfetchedLogs: options?.hasMoreUnfetchedLogs ?? 'unknown',
    extraEntries: extraEntries.length > 0 ? extraEntries : undefined,
  });

  return {
    profileId: profile.id,
    timezone: profile.timezone || undefined,
    sleepEnvironment: profile.sleepEnvironment || undefined,
    fallingAsleepMethod: profile.fallingAsleepMethod || undefined,
    nightWakingFrequency: profile.nightWakingFrequency || undefined,
    typicalNightWakingDuration: profile.typicalNightWakingDuration || undefined,
    nightResettleMethod: profile.nightResettleMethod || undefined,
    primaryChallenge: profile.primaryChallenge || undefined,
    recentLogsSummary,
    recentObservations: observationSnippets || undefined,
    previousAssessmentSummary,
    missingOrUnknownNotes: missingParts.length > 0 ? missingParts.join('; ') : undefined,
    ...(digest.length > 0 ? { historicalSafetyDigest: digest } : {}),
    safetyCoverage: coverage,
  };
}
