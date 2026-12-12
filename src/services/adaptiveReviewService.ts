import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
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
import { SleepLogEntry } from '../utils/sleepProfileAnalytics';
import { addSleepLog, updateSleepLog } from './sleepProfileService';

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
  maxItems = 50
): Promise<RecommendationRecord[]> {
  const path = 'recommendationHistory';
  try {
    const q = query(
      collection(db, path),
      where('userId', '==', userId),
      where('profileId', '==', profileId),
      limit(maxItems)
    );
    const snap = await getDocs(q);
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
  maxItems = 20
): Promise<SleepReviewRecord[]> {
  const path = 'sleepReviews';
  try {
    const q = query(
      collection(db, path),
      where('userId', '==', userId),
      where('profileId', '==', profileId),
      limit(maxItems)
    );
    const snap = await getDocs(q);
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
    const todayStr = new Date().toISOString().slice(0, 10);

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

export interface DailyCheckInInput {
  date: string;
  bedtimeOutcome?: string;
  resistedBedtime?: boolean;
  nightWakingsCount?: number;
  resettledWith?: string;
  neededParentAssistance?: 'yes' | 'no' | 'unsure';
  napSummary?: 'great' | 'short' | 'skipped' | 'varied' | '';
  followedRoutine?: 'yes' | 'mostly' | 'no' | '';
  notableChanges?: string;
  parentFeeling?: 'calm' | 'hopeful' | 'tired' | 'stressed' | 'overwhelmed' | '';
  parentNotes?: string;
}

/**
 * Merges a parent's short Daily Check-In into the child's daily sleep log for `date`.
 * Preserves any existing clock times logged for that date so daily check-ins never erase history.
 */
export async function upsertDailyCheckInLog(
  userId: string,
  profileId: string,
  input: DailyCheckInInput
): Promise<string> {
  const existingRef = doc(db, 'childProfiles', profileId, 'sleepLogs', input.date);
  let existing: Partial<SleepLogEntry> = {};
  let exists = false;

  try {
    const snap = await getDoc(existingRef);
    if (snap.exists()) {
      existing = snap.data() as SleepLogEntry;
      exists = true;
    }
  } catch {
    // Proceed cleanly to query/add fallback
  }

  const noteParts: string[] = [];
  if (input.bedtimeOutcome?.trim()) noteParts.push(`Bedtime: ${input.bedtimeOutcome.trim()}`);
  if (input.napSummary && input.napSummary !== 'skipped') noteParts.push(`Naps: ${input.napSummary}`);
  if (input.parentNotes?.trim()) noteParts.push(input.parentNotes.trim());

  const mergedNotes = [existing.parentNotes, ...noteParts]
    .filter(Boolean)
    .join(' | ')
    .slice(0, 500);

  const mergedPayload: Record<string, unknown> = {
    date: input.date,
    ...(existing.wakeTime ? { wakeTime: existing.wakeTime } : {}),
    ...(existing.bedtime ? { bedtime: existing.bedtime } : {}),
    ...(existing.fellAsleepTime ? { fellAsleepTime: existing.fellAsleepTime } : {}),
    ...(existing.napStart ? { napStart: existing.napStart } : {}),
    ...(existing.napEnd ? { napEnd: existing.napEnd } : {}),
    ...(typeof existing.napDurationMinutes === 'number'
      ? { napDurationMinutes: existing.napDurationMinutes }
      : {}),
    ...(typeof existing.napCount === 'number' ? { napCount: existing.napCount } : {}),
    ...(typeof input.nightWakingsCount === 'number'
      ? { nightWakingsCount: input.nightWakingsCount }
      : typeof existing.nightWakingsCount === 'number'
        ? { nightWakingsCount: existing.nightWakingsCount }
        : {}),
    ...(input.neededParentAssistance
      ? { neededParentAssistance: input.neededParentAssistance }
      : existing.neededParentAssistance
        ? { neededParentAssistance: existing.neededParentAssistance }
        : {}),
    ...(input.resettledWith?.trim()
      ? { resettledWith: clampStr(input.resettledWith, 300) }
      : existing.resettledWith
        ? { resettledWith: existing.resettledWith }
        : {}),
    ...(typeof input.resistedBedtime === 'boolean'
      ? { resistedBedtime: input.resistedBedtime }
      : typeof existing.resistedBedtime === 'boolean'
        ? { resistedBedtime: existing.resistedBedtime }
        : {}),
    ...(input.napSummary === 'skipped'
      ? { napSkipped: true }
      : existing.napSkipped
        ? { napSkipped: existing.napSkipped }
        : { napSkipped: false }),
    ...(input.followedRoutine
      ? { followedRoutine: input.followedRoutine }
      : existing.followedRoutine
        ? { followedRoutine: existing.followedRoutine }
        : {}),
    ...(input.notableChanges?.trim()
      ? { notableChanges: clampStr(input.notableChanges, 300) }
      : existing.notableChanges
        ? { notableChanges: existing.notableChanges }
        : {}),
    ...(input.parentFeeling
      ? { parentFeeling: input.parentFeeling }
      : existing.parentFeeling
        ? { parentFeeling: existing.parentFeeling }
        : {}),
    ...(input.bedtimeOutcome?.trim()
      ? { fallingAsleepBehavior: clampStr(input.bedtimeOutcome, 200) }
      : existing.fallingAsleepBehavior
        ? { fallingAsleepBehavior: existing.fallingAsleepBehavior }
        : {}),
    ...(mergedNotes ? { parentNotes: mergedNotes } : {}),
    isEstimated: existing.isEstimated ?? true,
  };

  if (exists) {
    await updateSleepLog(userId, profileId, input.date, mergedPayload);
    return input.date;
  }

  return await addSleepLog(userId, profileId, mergedPayload);
}
