import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db } from '../firebase';
import { handleFirestoreError, OperationType } from '../utils/firebaseError';
import {
  LivingProfileContextPayload,
  parseSleepReport,
} from '../utils/sleepValidation';
import {
  aggregateSleepTrends,
  AssessmentRecord,
  calculateAgeMonthsFromDob,
  ChildProfileRecord,
  getBrowserTimezone,
  ProfileStatus,
  SleepLogEntry,
  validateSleepLogInput,
} from '../utils/sleepProfileAnalytics';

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
    let resolvedAge = Math.min(120, Math.max(1, Math.round(Number(input.ageMonths) || 24)));
    if (input.dateOfBirth) {
      const calc = calculateAgeMonthsFromDob(input.dateOfBirth);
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
      timezone: clampStr(input.timezone, 64) || getBrowserTimezone(),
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

export async function fetchChildProfiles(userId: string): Promise<ChildProfileRecord[]> {
  const path = 'childProfiles';
  try {
    const q = query(collection(db, path), where('userId', '==', userId), limit(30));
    const snap = await getDocs(q);
    const profiles = snap.docs.map((d) => {
      const data = d.data() as Omit<ChildProfileRecord, 'id'>;
      const computedFromDob = data.dateOfBirth ? calculateAgeMonthsFromDob(data.dateOfBirth) : null;
      return {
        id: d.id,
        ...data,
        status: (data.status === 'archived' ? 'archived' : 'active') as ProfileStatus,
        ageMonths: computedFromDob && computedFromDob.ageMonths >= 1 ? computedFromDob.ageMonths : data.ageMonths,
      };
    });
    profiles.sort((a: any, b: any) => {
      if ((a.status || 'active') !== (b.status || 'active')) {
        return a.status === 'archived' ? 1 : -1;
      }
      const tA = a.updatedAt?.toDate ? a.updatedAt.toDate().getTime() : 0;
      const tB = b.updatedAt?.toDate ? b.updatedAt.toDate().getTime() : 0;
      return tB - tA;
    });
    return profiles;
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
      const calc = calculateAgeMonthsFromDob(updates.dateOfBirth);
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

    const docsToDelete = [
      ...logsSnap.docs.map((d) => d.ref),
      ...assessmentsSnap.docs.map((d) => d.ref),
      ...(plansSnap ? plansSnap.docs.map((d) => d.ref) : []),
      ...recsSnap.docs.map((d) => d.ref),
      ...reviewsSnap.docs.map((d) => d.ref),
      doc(db, 'childProfiles', profileId),
    ];

    // Commit in batches of up to 400 operations
    for (let i = 0; i < docsToDelete.length; i += 400) {
      const batch = writeBatch(db);
      for (const ref of docsToDelete.slice(i, i + 400)) {
        batch.delete(ref);
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
    throw error;
  }
}

export async function fetchSleepLogs(
  userId: string,
  profileId: string,
  maxLogs = 90
): Promise<SleepLogEntry[]> {
  const path = `childProfiles/${profileId}/sleepLogs`;
  try {
    const q = query(
      collection(db, 'childProfiles', profileId, 'sleepLogs'),
      where('userId', '==', userId),
      limit(maxLogs)
    );
    const snap = await getDocs(q);
    const logs = snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<SleepLogEntry, 'id'>),
    }));
    // Newest date first for table display
    logs.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
    return logs;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
    throw error;
  }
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
  rawInput: unknown
): Promise<void> {
  const check = validateSleepLogInput(rawInput);
  if (!check.ok) {
    const errMsg = 'error' in check ? check.error : 'Invalid sleep log entry.';
    throw new Error(errMsg);
  }
  const log = check.data;
  const path = `childProfiles/${profileId}/sleepLogs/${logId}`;
  try {
    // Prevent moving an edited entry onto another date that already has a log
    const dupQuery = query(
      collection(db, 'childProfiles', profileId, 'sleepLogs'),
      where('userId', '==', userId),
      where('date', '==', log.date),
      limit(2)
    );
    const dupSnap = await getDocs(dupQuery);
    const collision = dupSnap.docs.find((d) => d.id !== logId);
    if (collision) {
      throw new Error(`Another sleep record for ${log.date} already exists. Edit that record directly instead.`);
    }

    const ref = doc(db, 'childProfiles', profileId, 'sleepLogs', logId);
    const payload: Record<string, unknown> = {
      date: log.date,
      wakeTime: log.wakeTime || '',
      bedtime: log.bedtime || '',
      napSkipped: Boolean(log.napSkipped),
      fellAsleepTime: log.fellAsleepTime || '',
      napStart: log.napStart || '',
      napEnd: log.napEnd || '',
      resettledWith: clampStr(log.resettledWith, 300),
      parentNotes: clampStr(log.parentNotes, 500),
      fallingAsleepBehavior: clampStr(log.fallingAsleepBehavior, 200),
      notableChanges: clampStr(log.notableChanges, 300),
      updatedAt: serverTimestamp(),
    };
    if (typeof log.nightWakingsCount === 'number') payload.nightWakingsCount = log.nightWakingsCount;
    if (typeof log.nightWakingDurationMinutes === 'number') payload.nightWakingDurationMinutes = log.nightWakingDurationMinutes;
    if (log.neededParentAssistance) payload.neededParentAssistance = log.neededParentAssistance;
    if (typeof log.napCount === 'number') payload.napCount = log.napCount;
    if (typeof log.napDurationMinutes === 'number') payload.napDurationMinutes = log.napDurationMinutes;
    if (typeof log.resistedBedtime === 'boolean') payload.resistedBedtime = log.resistedBedtime;
    if (typeof log.wokeCrying === 'boolean') payload.wokeCrying = log.wokeCrying;
    if (typeof log.requiredComfort === 'boolean') payload.requiredComfort = log.requiredComfort;
    if (log.parentFeeling) payload.parentFeeling = log.parentFeeling;
    if (log.followedRoutine) payload.followedRoutine = log.followedRoutine;
    if (typeof log.isEstimated === 'boolean') payload.isEstimated = log.isEstimated;

    await updateDoc(ref, payload);
  } catch (error: any) {
    if (error?.message?.includes('already exists')) throw error;
    handleFirestoreError(error, OperationType.UPDATE, path);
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

export async function fetchUserAssessments(userId: string): Promise<AssessmentRecord[]> {
  const path = 'assessments';
  try {
    const q = query(collection(db, path), where('userId', '==', userId), limit(50));
    const snap = await getDocs(q);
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
  previousAssessment?: AssessmentRecord | null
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
    .map((l) => [l.date, l.fallingAsleepBehavior, l.notableChanges, l.parentNotes].filter(Boolean).join(': '))
    .filter((s) => s.includes(':'))
    .join(' | ');

  const previousAssessmentSummary = previousAssessment
    ? `On previous assessment: wake ${previousAssessment.wakeTime || 'unknown'}, bed ${previousAssessment.bedtime || 'unknown'}, naps ${previousAssessment.naps}, wakings ${previousAssessment.nightWakings}/night, concern "${previousAssessment.problem}".`
    : undefined;

  const missingParts: string[] = [];
  if (!profile.dateOfBirth) missingParts.push('Exact date of birth not saved (using stated age in months)');
  if (!profile.sleepEnvironment) missingParts.push('Sleep environment details not specified');
  if (!profile.fallingAsleepMethod) missingParts.push('Usual falling-asleep method not specified on profile');
  if (logs14.length === 0) missingParts.push('No daily sleep history logs available yet');
  if (trends.estimatedLogsCount > 0) missingParts.push(`${trends.estimatedLogsCount} recent log(s) marked as parent-estimated`);

  return {
    profileId: profile.id,
    timezone: profile.timezone || undefined,
    sleepEnvironment: profile.sleepEnvironment || undefined,
    fallingAsleepMethod: profile.fallingAsleepMethod || undefined,
    recentLogsSummary,
    recentObservations: observationSnippets || undefined,
    previousAssessmentSummary,
    missingOrUnknownNotes: missingParts.length > 0 ? missingParts.join('; ') : undefined,
  };
}
