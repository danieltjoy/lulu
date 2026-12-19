import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db } from '../firebase';
import { handleFirestoreError, OperationType } from '../utils/firebaseError';
import {
  AdaptiveCoachAction,
  AdaptiveSleepReviewOutput,
  ParentRecommendationFeedback,
  RecommendationRecord,
  RecommendationStatus,
  SleepReviewRecord,
  TERMINAL_RECOMMENDATION_STATUSES,
  validateRecommendationUpdatePayload,
} from '../utils/adaptiveSafety';
import { isValidIdString } from '../utils/sleepValidation';
import { getTodayDateString, SleepLogEntry } from '../utils/sleepProfileAnalytics';
import { addSleepLog, updateSleepLog } from './sleepProfileService';
import {
  executeQueryWithIndexFallback,
  isOrderedFirestoreQueriesEnabled,
} from '../utils/firestoreQueryConfig';
import {
  buildMergedDailyCheckInPayload,
  DailyCheckInInput,
  resolveCheckInTargetLog,
} from '../utils/dailyCheckInMerge';

export type { DailyCheckInInput };

const clampStr = (val: unknown, max: number) => String(val ?? '').trim().slice(0, max);

function sanitizeFirestoreJsonValue(val: unknown): unknown {
  if (val === null || val === undefined) return null;
  if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') return val;
  if (Array.isArray(val)) return val.map(sanitizeFirestoreJsonValue);
  if (typeof val === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v !== undefined) out[k] = sanitizeFirestoreJsonValue(v);
    }
    return out;
  }
  return String(val);
}

export async function fetchRecommendationHistory(
  userId: string,
  profileId: string,
  maxItems = 50,
  options?: { enableOrdered?: boolean }
): Promise<RecommendationRecord[]> {
  const path = 'recommendationHistory';
  try {
    const colRef = collection(db, path);
    const snap = await executeQueryWithIndexFallback(
      () =>
        getDocs(
          query(
            colRef,
            where('userId', '==', userId),
            where('profileId', '==', profileId),
            orderBy('updatedAt', 'desc'),
            limit(maxItems)
          )
        ),
      () =>
        getDocs(
          query(
            colRef,
            where('userId', '==', userId),
            where('profileId', '==', profileId),
            limit(maxItems)
          )
        ),
      isOrderedFirestoreQueriesEnabled({ override: options?.enableOrdered })
    );
    const list = snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<RecommendationRecord, 'id'>),
    }));
    list.sort((a: any, b: any) => {
      const tA = a.updatedAt?.toDate ? a.updatedAt.toDate().getTime() : 0;
      const tB = b.updatedAt?.toDate ? b.updatedAt.toDate().getTime() : 0;
      return tB - tA;
    });
    return list;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
    throw error;
  }
}

export async function fetchSleepReviews(
  userId: string,
  profileId: string,
  maxItems = 20,
  options?: { enableOrdered?: boolean }
): Promise<SleepReviewRecord[]> {
  const path = 'sleepReviews';
  try {
    const colRef = collection(db, path);
    const snap = await executeQueryWithIndexFallback(
      () =>
        getDocs(
          query(
            colRef,
            where('userId', '==', userId),
            where('profileId', '==', profileId),
            orderBy('createdAt', 'desc'),
            limit(maxItems)
          )
        ),
      () =>
        getDocs(
          query(
            colRef,
            where('userId', '==', userId),
            where('profileId', '==', profileId),
            limit(maxItems)
          )
        ),
      isOrderedFirestoreQueriesEnabled({ override: options?.enableOrdered })
    );
    const list = snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<SleepReviewRecord, 'id'>),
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

export async function saveSleepReviewAndRecommendations(
  userId: string,
  profileId: string,
  review: AdaptiveSleepReviewOutput,
  patternSummary: Record<string, unknown>,
  options?: {
    parentConcerns?: string;
    sourcePlanId?: string;
    profileTimezone?: string;
    existingRecommendationIds?: string[];
    existingRecommendationStatuses?: Record<string, RecommendationStatus>;
  }
): Promise<{ reviewId: string; createdRecommendationIds: string[] }> {
  const path = 'sleepReviews';
  try {
    const batch = writeBatch(db);
    const reviewRef = doc(collection(db, 'sleepReviews'));
    const reviewId = reviewRef.id;

    const isEscalated = review.coachMode === 'escalate';
    const previousReviewsToSave = isEscalated
      ? []
      : review.previousRecommendationsReview.slice(0, 10);
    const newRecommendationsToSave = isEscalated
      ? []
      : review.newRecommendations.slice(0, 5);
    const parentActionPlanToSave = isEscalated
      ? []
      : review.parentActionPlan.slice(0, 7);

    const reviewDocPayload: Record<string, unknown> = {
      userId: clampStr(userId, 128),
      profileId: clampStr(profileId, 128),
      schemaVersion: 1,
      coachMode: review.coachMode,
      analysisPeriod: review.analysisPeriod,
      childContextSummary: clampStr(review.childContextSummary, 900) || 'Sleep progress summary recorded.',
      sourceRecordCount: Math.max(0, Math.min(1000, Math.round(review.dataQuality.recordsAnalysed || 0))),
      dataQuality: sanitizeFirestoreJsonValue(review.dataQuality),
      progressSummary: sanitizeFirestoreJsonValue(review.progressSummary),
      previousRecommendationsReview: sanitizeFirestoreJsonValue(previousReviewsToSave),
      newRecommendations: sanitizeFirestoreJsonValue(newRecommendationsToSave),
      parentActionPlan: sanitizeFirestoreJsonValue(parentActionPlanToSave),
      followUpQuestions: review.followUpQuestions.slice(0, 5),
      whatToRecordNext: review.whatToRecordNext.slice(0, 6),
      safetyFlags: sanitizeFirestoreJsonValue(review.safetyFlags.slice(0, 12)),
      nextReviewSuggested:
        clampStr(review.nextReviewSuggested, 200) ||
        'Revisit after recording 3–5 additional nights of observations.',
      patternSummary: sanitizeFirestoreJsonValue(patternSummary),
      createdAt: serverTimestamp(),
    };

    if (options?.parentConcerns?.trim()) {
      reviewDocPayload.parentConcerns = clampStr(options.parentConcerns, 800);
    }

    batch.set(reviewRef, reviewDocPayload);

    const createdRecommendationIds: string[] = [];
    const todayStr = getTodayDateString(options?.profileTimezone);

    for (const rec of newRecommendationsToSave) {
      const cleanTitle = clampStr(rec.title, 120);
      const cleanDescription = clampStr(rec.description, 450);
      if (!cleanTitle || !cleanDescription) continue;
      const recRef = doc(collection(db, 'recommendationHistory'));
      createdRecommendationIds.push(recRef.id);
      const adaptationType = rec.adaptationType || 'new';
      const relatedHistoricalData = clampStr(rec.relatedHistoricalData, 240);
      const expectedObservation = clampStr(rec.expectedObservation, 240);
      batch.set(recRef, {
        userId: clampStr(userId, 128),
        profileId: clampStr(profileId, 128),
        sourceReviewId: reviewId,
        ...(options?.sourcePlanId ? { sourcePlanId: clampStr(options.sourcePlanId, 128) } : {}),
        title: cleanTitle,
        description: cleanDescription,
        reason: clampStr(rec.reason, 350),
        priority: rec.priority,
        suggestedDurationDays: Math.min(30, Math.max(1, Math.round(rec.suggestedDurationDays || 4))),
        relatedObservations: clampStr(rec.relatedObservation, 240),
        adaptationType,
        ...(relatedHistoricalData ? { relatedHistoricalData } : {}),
        ...(expectedObservation ? { expectedObservation } : {}),
        status: 'suggested',
        aiAction: 'continue',
        reviewDate: todayStr,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const knownRecIds = new Set(options?.existingRecommendationIds || []);
    const knownStatuses = options?.existingRecommendationStatuses || {};
    const updatedRecIds = new Set<string>();
    for (const prev of previousReviewsToSave) {
      if (
        prev.recommendationId &&
        knownRecIds.has(prev.recommendationId) &&
        !updatedRecIds.has(prev.recommendationId)
      ) {
        const currentStatus = knownStatuses[prev.recommendationId];
        if (currentStatus && TERMINAL_RECOMMENDATION_STATUSES.has(currentStatus)) {
          // Preserve completed and superseded recommendations as terminal records
          continue;
        }
        updatedRecIds.add(prev.recommendationId);
        const existingRecRef = doc(db, 'recommendationHistory', prev.recommendationId);
        const recUpdate: Record<string, unknown> = {
          aiAction: prev.suggestedAction,
          reviewDate: todayStr,
          updatedAt: serverTimestamp(),
        };
        if (prev.suggestedAction === 'pause') {
          recUpdate.status = 'paused';
        }
        batch.update(existingRecRef, recUpdate);
      }
    }

    await batch.commit();
    return { reviewId, createdRecommendationIds };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
    throw error;
  }
}

export async function updateRecommendationTracking(
  recId: string,
  updates: {
    status?: RecommendationStatus;
    parentFeedback?: ParentRecommendationFeedback;
    parentComment?: string;
    aiAction?: AdaptiveCoachAction;
    reviewDate?: string;
  },
  options?: {
    expectedProfileId?: string;
  }
): Promise<void> {
  if (!isValidIdString(recId)) {
    throw new Error('Invalid recommendation identifier.');
  }
  const currentUser = auth.currentUser;
  if (!currentUser || !currentUser.emailVerified) {
    throw new Error('A signed-in, email-verified parent account is required to update recommendations.');
  }

  const path = `recommendationHistory/${recId}`;
  try {
    const recRef = doc(db, 'recommendationHistory', recId);
    const snap = await getDoc(recRef);
    if (!snap.exists()) {
      throw new Error('Recommendation record was not found.');
    }
    const existing = snap.data() as RecommendationRecord;
    const validation = validateRecommendationUpdatePayload(
      existing,
      updates,
      currentUser.uid,
      options?.expectedProfileId
    );
    if (!validation.ok) {
      throw new Error('error' in validation ? validation.error : 'Invalid recommendation update.');
    }

    const payload: Record<string, unknown> = {
      ...validation.data,
      updatedAt: serverTimestamp(),
    };

    await updateDoc(recRef, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
    throw error;
  }
}

/**
 * Merges a parent's short Daily Check-In into the child's daily sleep log for `date`.
 * Preserves existing clock times and legacy auto-generated document IDs so daily check-ins
 * never overwrite history or fail with duplicate-date collisions.
 */
export async function upsertDailyCheckInLog(
  userId: string,
  profileId: string,
  input: DailyCheckInInput
): Promise<string> {
  const path = `childProfiles/${profileId}/sleepLogs`;
  const dupCheckQuery = query(
    collection(db, 'childProfiles', profileId, 'sleepLogs'),
    where('userId', '==', userId),
    where('date', '==', input.date),
    limit(2)
  );

  let snap;
  try {
    snap = await getDocs(dupCheckQuery);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
    throw error;
  }

  const candidates = snap.docs.map((d) => ({
    id: d.id,
    data: d.data() as Partial<SleepLogEntry>,
  }));

  const resolved = resolveCheckInTargetLog(candidates, {
    userId,
    profileId,
    date: input.date,
  });

  if (resolved.status === 'error') {
    throw new Error(resolved.error);
  }

  if (resolved.status === 'update') {
    const { payload, clearStaleNapZeroFields } = buildMergedDailyCheckInPayload(
      resolved.existing,
      input
    );
    return await updateSleepLog(userId, profileId, resolved.targetLogId, payload, {
      clearStaleNapZeroFields,
      existingEntry: resolved.existing,
    });
  }

  const { payload } = buildMergedDailyCheckInPayload(null, input);
  return await addSleepLog(userId, profileId, payload);
}
