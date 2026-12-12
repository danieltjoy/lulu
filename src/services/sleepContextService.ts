import {
  AssessmentRecord,
  CHILD_PROFILE_ALLOWED_KEYS,
  ChildProfileRecord,
  SleepLogEntry,
  calculateAgeMonthsFromDob,
  formatTimestampDate,
  validateChildProfileInput,
  validateSleepLogInput,
} from '../utils/sleepProfileAnalytics.ts';
import {
  ALLOWED_ADAPTATION_TYPES,
  ALLOWED_COACH_ACTIONS,
  ALLOWED_FEEDBACK_VALUES,
  ALLOWED_PRIORITIES,
  ALLOWED_RECOMMENDATION_STATUSES,
  AdaptiveSleepReviewOutput,
  MedicalPreScreenResult,
  RecommendationRecord,
  screenInputForMedicalRedFlags,
} from '../utils/adaptiveSafety.ts';
import {
  STRICT_HHMM_REGEX,
  findUnexpectedKeys,
  isValidIdString,
  isValidTimestampLike,
  sanitizePromptText,
} from '../utils/sleepValidation.ts';
import {
  SleepPatternAnalysisReport,
  analyzeSleepPatterns,
  deduplicateSleepLogsByDate,
} from './sleepPatternAnalyzer.ts';

export interface PlanSummaryForContext {
  id: string;
  profileId?: string;
  mode?: string;
  planVersion?: number;
  createdAtLabel?: string;
  excerpt: string;
}

export interface AdaptiveReviewRequestPayload {
  profile: ChildProfileRecord;
  initialAssessment?: AssessmentRecord | null;
  latestAssessment?: AssessmentRecord | null;
  logs: SleepLogEntry[];
  recommendations: RecommendationRecord[];
  previousPlans?: PlanSummaryForContext[];
  previousReviewSummary?: Pick<
    AdaptiveSleepReviewOutput,
    'childContextSummary' | 'coachMode' | 'nextReviewSuggested'
  > | null;
  parentConcerns?: string;
  analysisWindow?: 'last_7_days' | 'last_14_days' | 'last_30_days';
}

export interface NormalizedChildSleepContext {
  profile: ChildProfileRecord;
  resolvedAgeMonths: number;
  initialAssessmentSummary: string;
  latestAssessmentSummary: string;
  recentLogsDetailed: SleepLogEntry[];
  olderLogsSummary: string;
  dailyObservationsSummary: string[];
  previousPlansSummary: string[];
  previousReviewSummary: string | null;
  recommendationsContext: Array<{
    id: string;
    title: string;
    description: string;
    status: string;
    parentFeedback: string;
    parentComment: string;
    reviewDate: string;
    createdDate: string;
  }>;
  parentConcerns: string;
  missingInformation: string[];
  patterns: SleepPatternAnalysisReport;
  medicalPreScreen: MedicalPreScreenResult;
}

const ADAPTIVE_REVIEW_TOP_LEVEL_KEYS = new Set([
  'profile',
  'initialAssessment',
  'latestAssessment',
  'logs',
  'recommendations',
  'previousPlans',
  'previousReviewSummary',
  'parentConcerns',
  'analysisWindow',
]);

const ASSESSMENT_ALLOWED_KEYS = new Set([
  'id',
  'userId',
  'profileId',
  'planId',
  'source',
  'toddlerName',
  'ageMonths',
  'wakeTime',
  'bedtime',
  'naps',
  'napStart',
  'napEnd',
  'nightWakings',
  'wakeDuration',
  'resettleMethod',
  'problem',
  'emotionalState',
  'parentStyle',
  'createdAt',
]);

const RECOMMENDATION_ALLOWED_KEYS = new Set([
  'id',
  'userId',
  'profileId',
  'sourcePlanId',
  'sourceReviewId',
  'title',
  'description',
  'reason',
  'priority',
  'suggestedDurationDays',
  'relatedObservations',
  'adaptationType',
  'relatedHistoricalData',
  'expectedObservation',
  'status',
  'parentFeedback',
  'parentComment',
  'aiAction',
  'reviewDate',
  'createdAt',
  'updatedAt',
]);

const PREVIOUS_PLAN_ALLOWED_KEYS = new Set([
  'id',
  'profileId',
  'mode',
  'planVersion',
  'createdAtLabel',
  'excerpt',
]);

const PREVIOUS_REVIEW_SUMMARY_KEYS = new Set([
  'childContextSummary',
  'coachMode',
  'nextReviewSuggested',
]);

function validateAssessmentForContext(
  raw: unknown,
  label: string,
  expectedProfileId: string | undefined,
  authenticatedUid: string | undefined
): { ok: true; data: AssessmentRecord | null } | { ok: false; status: 400 | 403; error: string } {
  if (raw === undefined || raw === null) {
    return { ok: true, data: null };
  }
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, status: 400, error: `${label} must be an object or null.` };
  }
  const a = raw as Record<string, unknown>;
  const extra = findUnexpectedKeys(a, ASSESSMENT_ALLOWED_KEYS);
  if (extra.length > 0) {
    return { ok: false, status: 400, error: `Unsupported field(s) in ${label}: ${extra.join(', ')}.` };
  }
  if (a.id !== undefined && a.id !== '' && !isValidIdString(a.id)) {
    return { ok: false, status: 400, error: `${label} has an invalid id.` };
  }
  if (a.userId !== undefined && a.userId !== '') {
    if (!isValidIdString(a.userId)) {
      return { ok: false, status: 400, error: `${label} has an invalid userId.` };
    }
    if (authenticatedUid && String(a.userId).trim() !== authenticatedUid) {
      return { ok: false, status: 403, error: `${label} does not belong to the signed-in parent account.` };
    }
  }
  if (a.profileId !== undefined && a.profileId !== '') {
    if (!isValidIdString(a.profileId)) {
      return { ok: false, status: 400, error: `${label} has an invalid profileId.` };
    }
    if (expectedProfileId && String(a.profileId).trim() !== expectedProfileId) {
      return { ok: false, status: 400, error: `${label} does not match selected child profile.` };
    }
  }
  if (a.planId !== undefined && a.planId !== '' && !isValidIdString(a.planId)) {
    return { ok: false, status: 400, error: `${label} has an invalid planId.` };
  }
  if (a.source !== undefined && a.source !== 'initial_assessment' && a.source !== 'child_reassessment') {
    return { ok: false, status: 400, error: `${label} has an invalid source.` };
  }
  if (!isValidTimestampLike(a.createdAt)) {
    return { ok: false, status: 400, error: `${label} has an invalid createdAt timestamp.` };
  }
  for (const tf of ['wakeTime', 'bedtime', 'napStart', 'napEnd'] as const) {
    if (a[tf] !== undefined) {
      if (typeof a[tf] !== 'string') {
        return { ok: false, status: 400, error: `${label}.${tf} must be a string.` };
      }
      const trimmed = (a[tf] as string).trim();
      if (trimmed && !STRICT_HHMM_REGEX.test(trimmed)) {
        return { ok: false, status: 400, error: `${label}.${tf} must be a valid HH:MM time.` };
      }
    }
  }
  if (a.ageMonths !== undefined && (typeof a.ageMonths !== 'number' || !Number.isFinite(a.ageMonths) || a.ageMonths < 1 || a.ageMonths > 120)) {
    return { ok: false, status: 400, error: `${label}.ageMonths must be between 1 and 120.` };
  }
  if (a.naps !== undefined && (typeof a.naps !== 'number' || !Number.isFinite(a.naps) || a.naps < 0 || a.naps > 5)) {
    return { ok: false, status: 400, error: `${label}.naps must be between 0 and 5.` };
  }
  if (a.nightWakings !== undefined && (typeof a.nightWakings !== 'number' || !Number.isFinite(a.nightWakings) || a.nightWakings < 0 || a.nightWakings > 15)) {
    return { ok: false, status: 400, error: `${label}.nightWakings must be between 0 and 15.` };
  }
  const strBounds: Array<[string, number]> = [
    ['toddlerName', 120],
    ['wakeDuration', 80],
    ['resettleMethod', 350],
    ['problem', 1200],
    ['emotionalState', 250],
    ['parentStyle', 250],
  ];
  for (const [f, max] of strBounds) {
    if (a[f] !== undefined) {
      if (typeof a[f] !== 'string') {
        return { ok: false, status: 400, error: `${label}.${f} must be a string.` };
      }
      if ((a[f] as string).length > max) {
        return { ok: false, status: 400, error: `${label}.${f} exceeds maximum length.` };
      }
    }
  }
  return { ok: true, data: a as unknown as AssessmentRecord };
}

/**
 * Controlled-beta request boundary validator for `/api/adaptiveReview`.
 * Architectural limitation: Because the preview runtime service account has no
 * Firestore IAM access (Firebase Admin SDK is used exclusively for `verifyIdToken()`),
 * historical records submitted here come from the parent's Firebase Client SDK session
 * and are schema/consistency-validated rather than independently re-queried by Admin SDK.
 */
export function validateAdaptiveReviewPayload(
  raw: unknown,
  authenticatedUid?: string,
  options?: { requireProfileId?: boolean }
):
  | { ok: true; data: AdaptiveReviewRequestPayload }
  | { ok: false; status: 400 | 403; error: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, status: 400, error: 'Invalid adaptive review request payload.' };
  }

  const body = raw as Record<string, unknown>;
  const topExtra = findUnexpectedKeys(body, ADAPTIVE_REVIEW_TOP_LEVEL_KEYS);
  if (topExtra.length > 0) {
    return {
      ok: false,
      status: 400,
      error: `Unsupported field(s) in adaptive review request: ${topExtra.join(', ')}.`,
    };
  }

  // Keep lint check happy for shared CHILD_PROFILE_ALLOWED_KEYS usage
  void CHILD_PROFILE_ALLOWED_KEYS;

  const profileCheck = validateChildProfileInput(body.profile, {
    authenticatedUid,
    requireId: options?.requireProfileId,
  });
  if (!profileCheck.ok) {
    return {
      ok: false,
      status: 'status' in profileCheck ? profileCheck.status : 400,
      error: 'error' in profileCheck ? profileCheck.error : 'Invalid child profile.',
    };
  }
  const cleanProfile = profileCheck.data;
  const profileId = cleanProfile.id;

  let validatedWindow: 'last_7_days' | 'last_14_days' | 'last_30_days' | undefined;
  if (body.analysisWindow !== undefined) {
    if (
      body.analysisWindow !== 'last_7_days' &&
      body.analysisWindow !== 'last_14_days' &&
      body.analysisWindow !== 'last_30_days'
    ) {
      return { ok: false, status: 400, error: 'analysisWindow must be last_7_days, last_14_days, or last_30_days.' };
    }
    validatedWindow = body.analysisWindow;
  }

  if (body.parentConcerns !== undefined) {
    if (typeof body.parentConcerns !== 'string') {
      return { ok: false, status: 400, error: 'parentConcerns must be a string.' };
    }
    if (body.parentConcerns.length > 900) {
      return { ok: false, status: 400, error: 'parentConcerns exceeds maximum length of 900 characters.' };
    }
  }

  const initCheck = validateAssessmentForContext(
    body.initialAssessment,
    'initialAssessment',
    profileId,
    authenticatedUid
  );
  if (!initCheck.ok) {
    const err = initCheck as { ok: false; status: 400 | 403; error: string };
    return { ok: false, status: err.status, error: err.error };
  }

  const latestCheck = validateAssessmentForContext(
    body.latestAssessment,
    'latestAssessment',
    profileId,
    authenticatedUid
  );
  if (!latestCheck.ok) {
    const err = latestCheck as { ok: false; status: 400 | 403; error: string };
    return { ok: false, status: err.status, error: err.error };
  }

  if (!Array.isArray(body.logs)) {
    return { ok: false, status: 400, error: 'logs must be an array.' };
  }
  if (body.logs.length > 60) {
    return { ok: false, status: 400, error: 'Adaptive review accepts up to 60 sleep logs.' };
  }

  const validatedLogs: SleepLogEntry[] = [];
  const seenLogIds = new Set<string>();
  const seenLogProfileIds = new Set<string>();

  for (let i = 0; i < body.logs.length; i++) {
    const rawLog = body.logs[i] as Record<string, unknown> | null;
    if (rawLog && typeof rawLog === 'object' && !Array.isArray(rawLog)) {
      if (
        authenticatedUid &&
        typeof rawLog.userId === 'string' &&
        rawLog.userId.trim() &&
        rawLog.userId.trim() !== authenticatedUid
      ) {
        return { ok: false, status: 403, error: `Log #${i + 1}: Sleep log contains a conflicting userId.` };
      }
    }
    const check = validateSleepLogInput(rawLog, {
      strictKeys: true,
      expectedProfileId: profileId,
      expectedUserId: authenticatedUid,
    });
    if (!check.ok) {
      const errMsg = 'error' in check ? check.error : 'Invalid log entry.';
      return { ok: false, status: 400, error: `Log #${i + 1}: ${errMsg}` };
    }
    if (check.data.id) {
      if (seenLogIds.has(check.data.id)) {
        return { ok: false, status: 400, error: `Duplicate sleep log id detected (${check.data.id}).` };
      }
      seenLogIds.add(check.data.id);
    }
    if (check.data.profileId) {
      seenLogProfileIds.add(check.data.profileId);
      if (seenLogProfileIds.size > 1) {
        return { ok: false, status: 400, error: 'Sleep logs cannot mix multiple child profiles in a single request.' };
      }
    }
    validatedLogs.push(check.data);
  }

  const rawRecs = body.recommendations === undefined ? [] : body.recommendations;
  if (!Array.isArray(rawRecs)) {
    return { ok: false, status: 400, error: 'recommendations must be an array.' };
  }
  if (rawRecs.length > 50) {
    return { ok: false, status: 400, error: 'recommendations accepts up to 50 items.' };
  }

  const validatedRecs: RecommendationRecord[] = [];
  const seenRecIds = new Set<string>();
  const seenRecProfileIds = new Set<string>();

  for (let i = 0; i < rawRecs.length; i++) {
    const item = rawRecs[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return { ok: false, status: 400, error: `Recommendation #${i + 1} must be an object.` };
    }
    const r = item as Record<string, unknown>;
    const recExtra = findUnexpectedKeys(r, RECOMMENDATION_ALLOWED_KEYS);
    if (recExtra.length > 0) {
      return {
        ok: false,
        status: 400,
        error: `Unsupported field(s) in recommendation #${i + 1}: ${recExtra.join(', ')}.`,
      };
    }
    if (r.id !== undefined && r.id !== '') {
      if (!isValidIdString(r.id)) {
        return { ok: false, status: 400, error: `Recommendation #${i + 1} has an invalid id.` };
      }
      const rid = String(r.id).trim();
      if (seenRecIds.has(rid)) {
        return { ok: false, status: 400, error: `Duplicate recommendation id detected (${rid}).` };
      }
      seenRecIds.add(rid);
    }
    if (r.userId !== undefined && r.userId !== '') {
      if (!isValidIdString(r.userId)) {
        return { ok: false, status: 400, error: `Recommendation #${i + 1} has an invalid userId.` };
      }
      if (authenticatedUid && String(r.userId).trim() !== authenticatedUid) {
        return { ok: false, status: 403, error: `Recommendation #${i + 1} does not belong to the signed-in parent account.` };
      }
    }
    if (r.profileId !== undefined && r.profileId !== '') {
      if (!isValidIdString(r.profileId)) {
        return { ok: false, status: 400, error: `Recommendation #${i + 1} has an invalid profileId.` };
      }
      const rpid = String(r.profileId).trim();
      if (profileId && rpid !== profileId) {
        return { ok: false, status: 400, error: `Recommendation #${i + 1} belongs to a different child profile.` };
      }
      seenRecProfileIds.add(rpid);
      if (seenRecProfileIds.size > 1) {
        return { ok: false, status: 400, error: 'Recommendations cannot mix multiple child profiles.' };
      }
    }
    if (r.sourcePlanId !== undefined && r.sourcePlanId !== '' && !isValidIdString(r.sourcePlanId)) {
      return { ok: false, status: 400, error: `Recommendation #${i + 1} has an invalid sourcePlanId.` };
    }
    if (r.sourceReviewId !== undefined && r.sourceReviewId !== '' && !isValidIdString(r.sourceReviewId)) {
      return { ok: false, status: 400, error: `Recommendation #${i + 1} has an invalid sourceReviewId.` };
    }
    if (!isValidTimestampLike(r.createdAt) || !isValidTimestampLike(r.updatedAt)) {
      return { ok: false, status: 400, error: `Recommendation #${i + 1} has an invalid timestamp.` };
    }
    if (typeof r.status !== 'string' || !ALLOWED_RECOMMENDATION_STATUSES.includes(r.status as any)) {
      return { ok: false, status: 400, error: `Recommendation #${i + 1} has an invalid status.` };
    }
    if (r.parentFeedback !== undefined && !ALLOWED_FEEDBACK_VALUES.includes(r.parentFeedback as any)) {
      return { ok: false, status: 400, error: `Recommendation #${i + 1} has an invalid parentFeedback.` };
    }
    if (r.aiAction !== undefined && !ALLOWED_COACH_ACTIONS.includes(r.aiAction as any)) {
      return { ok: false, status: 400, error: `Recommendation #${i + 1} has an invalid aiAction.` };
    }
    if (r.priority !== undefined && !ALLOWED_PRIORITIES.includes(r.priority as any)) {
      return { ok: false, status: 400, error: `Recommendation #${i + 1} has an invalid priority.` };
    }
    if (r.adaptationType !== undefined && !ALLOWED_ADAPTATION_TYPES.includes(r.adaptationType as any)) {
      return { ok: false, status: 400, error: `Recommendation #${i + 1} has an invalid adaptationType.` };
    }
    if (
      r.suggestedDurationDays !== undefined &&
      (typeof r.suggestedDurationDays !== 'number' ||
        !Number.isFinite(r.suggestedDurationDays) ||
        r.suggestedDurationDays < 1 ||
        r.suggestedDurationDays > 30)
    ) {
      return { ok: false, status: 400, error: `Recommendation #${i + 1} suggestedDurationDays must be between 1 and 30.` };
    }
    const recStrLimits: Array<[string, number, boolean]> = [
      ['title', 150, true],
      ['description', 500, true],
      ['reason', 400, false],
      ['relatedObservations', 300, false],
      ['relatedHistoricalData', 300, false],
      ['expectedObservation', 300, false],
      ['parentComment', 350, false],
      ['reviewDate', 40, false],
    ];
    for (const [field, maxLen, required] of recStrLimits) {
      const val = r[field];
      if (required && (typeof val !== 'string' || !val.trim())) {
        return { ok: false, status: 400, error: `Recommendation #${i + 1} requires ${field}.` };
      }
      if (val !== undefined) {
        if (typeof val !== 'string') {
          return { ok: false, status: 400, error: `Recommendation #${i + 1}.${field} must be a string.` };
        }
        if (val.length > maxLen) {
          return { ok: false, status: 400, error: `Recommendation #${i + 1}.${field} exceeds maximum length.` };
        }
      }
    }
    validatedRecs.push(r as unknown as RecommendationRecord);
  }

  let validatedPlans: PlanSummaryForContext[] | undefined;
  if (body.previousPlans !== undefined) {
    if (!Array.isArray(body.previousPlans)) {
      return { ok: false, status: 400, error: 'previousPlans must be an array.' };
    }
    if (body.previousPlans.length > 5) {
      return { ok: false, status: 400, error: 'previousPlans accepts up to 5 plans.' };
    }
    const seenPlanIds = new Set<string>();
    validatedPlans = [];
    for (let i = 0; i < body.previousPlans.length; i++) {
      const item = body.previousPlans[i];
      if (!item || typeof item !== 'object' || Array.isArray(item)) {
        return { ok: false, status: 400, error: `previousPlans[${i}] must be an object.` };
      }
      const pl = item as Record<string, unknown>;
      const plExtra = findUnexpectedKeys(pl, PREVIOUS_PLAN_ALLOWED_KEYS);
      if (plExtra.length > 0) {
        return { ok: false, status: 400, error: `Unsupported field(s) in previousPlans[${i}]: ${plExtra.join(', ')}.` };
      }
      if (!isValidIdString(pl.id)) {
        return { ok: false, status: 400, error: `previousPlans[${i}] requires a valid id.` };
      }
      if (seenPlanIds.has(String(pl.id))) {
        return { ok: false, status: 400, error: `Duplicate plan id in previousPlans (${pl.id}).` };
      }
      seenPlanIds.add(String(pl.id));
      if (pl.profileId !== undefined && pl.profileId !== '') {
        if (!isValidIdString(pl.profileId) || (profileId && String(pl.profileId).trim() !== profileId)) {
          return { ok: false, status: 400, error: `previousPlans[${i}] belongs to a different child profile.` };
        }
      }
      if (pl.mode !== undefined && pl.mode !== 'baseline' && pl.mode !== 'adaptive_checkin') {
        return { ok: false, status: 400, error: `previousPlans[${i}].mode is invalid.` };
      }
      if (pl.planVersion !== undefined && (typeof pl.planVersion !== 'number' || !Number.isFinite(pl.planVersion) || pl.planVersion < 1 || pl.planVersion > 1000)) {
        return { ok: false, status: 400, error: `previousPlans[${i}].planVersion must be between 1 and 1000.` };
      }
      if (pl.createdAtLabel !== undefined && (typeof pl.createdAtLabel !== 'string' || pl.createdAtLabel.length > 50)) {
        return { ok: false, status: 400, error: `previousPlans[${i}].createdAtLabel is invalid.` };
      }
      if (typeof pl.excerpt !== 'string' || pl.excerpt.length > 1200) {
        return { ok: false, status: 400, error: `previousPlans[${i}].excerpt must be a string within 1200 characters.` };
      }
      validatedPlans.push(pl as unknown as PlanSummaryForContext);
    }
  }

  let validatedPrevReview: AdaptiveReviewRequestPayload['previousReviewSummary'];
  if (body.previousReviewSummary !== undefined && body.previousReviewSummary !== null) {
    if (typeof body.previousReviewSummary !== 'object' || Array.isArray(body.previousReviewSummary)) {
      return { ok: false, status: 400, error: 'previousReviewSummary must be an object or null.' };
    }
    const pr = body.previousReviewSummary as Record<string, unknown>;
    const prExtra = findUnexpectedKeys(pr, PREVIOUS_REVIEW_SUMMARY_KEYS);
    if (prExtra.length > 0) {
      return { ok: false, status: 400, error: `Unsupported field(s) in previousReviewSummary: ${prExtra.join(', ')}.` };
    }
    if (pr.coachMode !== undefined && !ALLOWED_COACH_ACTIONS.includes(pr.coachMode as any)) {
      return { ok: false, status: 400, error: 'previousReviewSummary.coachMode is invalid.' };
    }
    if (typeof pr.childContextSummary !== 'string' || pr.childContextSummary.length > 1000) {
      return { ok: false, status: 400, error: 'previousReviewSummary.childContextSummary must be a string within 1000 characters.' };
    }
    if (pr.nextReviewSuggested !== undefined && (typeof pr.nextReviewSuggested !== 'string' || pr.nextReviewSuggested.length > 300)) {
      return { ok: false, status: 400, error: 'previousReviewSummary.nextReviewSuggested must be a string within 300 characters.' };
    }
    validatedPrevReview = pr as AdaptiveReviewRequestPayload['previousReviewSummary'];
  } else {
    validatedPrevReview = body.previousReviewSummary as null | undefined;
  }

  return {
    ok: true,
    data: {
      profile: cleanProfile,
      initialAssessment: initCheck.data,
      latestAssessment: latestCheck.data,
      logs: validatedLogs,
      recommendations: validatedRecs,
      ...(validatedPlans ? { previousPlans: validatedPlans } : {}),
      ...(validatedPrevReview !== undefined ? { previousReviewSummary: validatedPrevReview } : {}),
      ...(typeof body.parentConcerns === 'string' ? { parentConcerns: body.parentConcerns } : {}),
      ...(validatedWindow ? { analysisWindow: validatedWindow } : {}),
    },
  };
}

function clampLog(raw: SleepLogEntry, profileId?: string): SleepLogEntry | null {
  if (!raw || typeof raw.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(raw.date)) {
    return null;
  }
  if (raw.profileId && profileId && raw.profileId !== profileId) {
    // Strict single-child isolation: discard logs belonging to another child
    return null;
  }
  return {
    ...raw,
    fallingAsleepBehavior: raw.fallingAsleepBehavior
      ? sanitizePromptText(raw.fallingAsleepBehavior, 200)
      : undefined,
    notableChanges: raw.notableChanges ? sanitizePromptText(raw.notableChanges, 300) : undefined,
    resettledWith: raw.resettledWith ? sanitizePromptText(raw.resettledWith, 300) : undefined,
    parentNotes: raw.parentNotes ? sanitizePromptText(raw.parentNotes, 500) : undefined,
  };
}

function summarizeAssessment(assm?: AssessmentRecord | null, label = 'Assessment'): string {
  if (!assm) return `${label}: Not recorded.`;
  const dt = formatTimestampDate(assm.createdAt) || sanitizePromptText(typeof assm.createdAt === 'string' ? assm.createdAt : '', 40) || 'Date unknown';
  return `${label} (${dt}): Wake ${assm.wakeTime || 'unknown'}, Bed ${assm.bedtime || 'unknown'}, Naps ${typeof assm.naps === 'number' ? assm.naps : 'unknown'}, Wakings ${typeof assm.nightWakings === 'number' ? assm.nightWakings : 'unknown'}/night, Resettling "${sanitizePromptText(assm.resettleMethod, 200) || 'unknown'}", Concern "${sanitizePromptText(assm.problem, 400) || 'none stated'}".`;
}

/**
 * `SleepContextService`: Normalises, isolates per child, summarises older records,
 * preserves exact dates & missing-data boundaries, and delegates all calculations
 * to `SleepPatternAnalyzer` before calling Gemini.
 */
export function buildChildSleepContext(
  payload: AdaptiveReviewRequestPayload,
  authenticatedUid?: string
): { ok: true; context: NormalizedChildSleepContext } | { ok: false; error: string } {
  if (!payload || typeof payload !== 'object' || !payload.profile) {
    return { ok: false, error: 'A valid child profile is required.' };
  }

  const p = payload.profile;
  if (authenticatedUid && p.userId && p.userId !== authenticatedUid) {
    return { ok: false, error: 'Selected child profile does not belong to the signed-in parent account.' };
  }
  const profileId = p.id ? sanitizePromptText(p.id, 128) : undefined;
  const toddlerName = sanitizePromptText(p.toddlerName, 100);
  if (!toddlerName) {
    return { ok: false, error: "Child's name is required." };
  }

  const dobCalc = p.dateOfBirth ? calculateAgeMonthsFromDob(p.dateOfBirth) : null;
  const resolvedAgeMonths = dobCalc
    ? dobCalc.ageMonths
    : Math.min(120, Math.max(1, Math.round(Number(p.ageMonths) || 24)));

  const gender: 'boy' | 'girl' | 'neutral' =
    p.gender === 'boy' || p.gender === 'girl' || p.gender === 'neutral' ? p.gender : 'neutral';

  const normalizedProfile: ChildProfileRecord = {
    ...p,
    id: profileId,
    // Omit unnecessary personal parent identifiers from AI context
    motherName: 'Parent',
    toddlerName,
    ageMonths: resolvedAgeMonths,
    gender,
    timezone: sanitizePromptText(p.timezone, 64) || 'UTC',
    baselineWakeTime: sanitizePromptText(p.baselineWakeTime, 10),
    baselineBedtime: sanitizePromptText(p.baselineBedtime, 10),
    napSchedule: sanitizePromptText(p.napSchedule, 120) || undefined,
    nightWakingFrequency: sanitizePromptText(p.nightWakingFrequency, 100) || undefined,
    typicalNightWakingDuration: sanitizePromptText(p.typicalNightWakingDuration, 100) || undefined,
    fallingAsleepMethod: sanitizePromptText(p.fallingAsleepMethod, 200) || undefined,
    nightResettleMethod: sanitizePromptText(p.nightResettleMethod, 200) || undefined,
    sleepEnvironment: sanitizePromptText(p.sleepEnvironment, 300) || undefined,
    preferredStyle: sanitizePromptText(p.preferredStyle, 200) || 'Balanced / Gentle approach',
    primaryChallenge: sanitizePromptText(p.primaryChallenge, 1000) || undefined,
  };

  // Strict single-child isolation on assessments, logs, recommendations
  if (
    payload.initialAssessment?.profileId &&
    profileId &&
    payload.initialAssessment.profileId !== profileId
  ) {
    return { ok: false, error: 'Initial assessment does not match selected child profile.' };
  }
  if (
    payload.latestAssessment?.profileId &&
    profileId &&
    payload.latestAssessment.profileId !== profileId
  ) {
    return { ok: false, error: 'Latest assessment does not match selected child profile.' };
  }

  const cleanLogs = deduplicateSleepLogsByDate(
    (Array.isArray(payload.logs) ? payload.logs : [])
      .map((l) => clampLog(l, profileId))
      .filter((l): l is SleepLogEntry => l !== null)
  );

  // Sensible context cap: calculate deterministic metrics across up to last 60 days,
  // send at most last 14 detailed daily records + factual older summary to Gemini.
  const boundedLogs = cleanLogs.slice(-60);
  const recentLogsDetailed = boundedLogs.slice(-14);
  const olderLogs = boundedLogs.slice(0, Math.max(0, boundedLogs.length - 14));

  const patterns = analyzeSleepPatterns(boundedLogs, normalizedProfile);

  let olderLogsSummary = 'No older logs prior to the recent 14-day window.';
  if (olderLogs.length > 0) {
    const olderSlice = analyzeSleepPatterns(olderLogs, normalizedProfile, olderLogs[olderLogs.length - 1].date);
    olderLogsSummary = `Older history (${olderLogs[0].date} to ${olderLogs[olderLogs.length - 1].date}, ${olderLogs.length} deduplicated record(s)): avg bed ${olderSlice.last30Days.averageBedtime ?? 'Unknown'}, avg wake ${olderSlice.last30Days.averageWakeTime ?? 'Unknown'}, avg wakings ${olderSlice.last30Days.averageNightWakings ?? 'Unknown'}/night, nap days=${olderSlice.last30Days.napRecordedCount}, skipped=${olderSlice.last30Days.napSkippedCount}.`;
  }

  const dailyObservationsSummary = recentLogsDetailed
    .map((l) => {
      const obs: string[] = [];
      if (l.followedRoutine) obs.push(`routine followed=${l.followedRoutine}`);
      if (l.parentFeeling) obs.push(`parent feeling=${l.parentFeeling}`);
      if (l.resistedBedtime) obs.push('resisted bedtime');
      if (l.wokeCrying) obs.push('woke crying');
      if (l.requiredComfort) obs.push('required comfort');
      if (l.fallingAsleepBehavior) obs.push(`sleep onset: ${l.fallingAsleepBehavior}`);
      if (l.resettledWith) obs.push(`resettled with: ${l.resettledWith}`);
      if (l.notableChanges) obs.push(`changes: ${l.notableChanges}`);
      if (l.parentNotes) obs.push(`note: ${l.parentNotes}`);
      return obs.length > 0 ? `${l.date}: ${obs.join('; ')}` : null;
    })
    .filter((line): line is string => Boolean(line));

  const recommendationsContext = (Array.isArray(payload.recommendations) ? payload.recommendations : [])
    .filter((r) => (!profileId || !r.profileId || r.profileId === profileId) && (!authenticatedUid || !r.userId || r.userId === authenticatedUid))
    .slice(0, 12)
    .map((r) => ({
      id: sanitizePromptText(r.id, 128) || 'rec',
      title: sanitizePromptText(r.title, 120) || 'Recommendation',
      description: sanitizePromptText(r.description, 320),
      status: sanitizePromptText(r.status, 32) || 'suggested',
      parentFeedback: sanitizePromptText(r.parentFeedback, 32) || 'not_reported',
      parentComment: sanitizePromptText(r.parentComment, 240) || 'None',
      reviewDate: sanitizePromptText(r.reviewDate, 40) || 'Not reviewed yet',
      createdDate: formatTimestampDate(r.createdAt) || 'Unknown',
    }));

  const previousPlansSummary = (Array.isArray(payload.previousPlans) ? payload.previousPlans : [])
    .filter((pl) => pl && (!profileId || !pl.profileId || pl.profileId === profileId))
    .slice(0, 3)
    .map(
      (pl) =>
        `Plan ${sanitizePromptText(pl.id, 64)} (${sanitizePromptText(pl.mode, 32) || 'baseline'}, v${Number(pl.planVersion) || 1}, ${sanitizePromptText(pl.createdAtLabel, 40) || 'recent'}): ${sanitizePromptText(pl.excerpt, 800)}`
    );

  const previousReviewSummary = payload.previousReviewSummary
    ? `Prior review (${sanitizePromptText(payload.previousReviewSummary.coachMode, 32) || 'adjust'}): ${sanitizePromptText(payload.previousReviewSummary.childContextSummary, 400)} | Next review note: ${sanitizePromptText(payload.previousReviewSummary.nextReviewSuggested, 200) || 'none'}`
    : null;

  const parentConcerns =
    sanitizePromptText(payload.parentConcerns, 800) ||
    normalizedProfile.primaryChallenge ||
    'General progress review and next gentle adjustment.';

  const missingInformation: string[] = [];
  if (!normalizedProfile.dateOfBirth) {
    missingInformation.push('Date of birth not provided; relying on stated age in months.');
  }
  if (!normalizedProfile.baselineBedtime || !normalizedProfile.baselineWakeTime) {
    missingInformation.push('Usual bedtime or morning wake time is incomplete on the current child profile.');
  }
  if (!normalizedProfile.sleepEnvironment) {
    missingInformation.push('Sleep environment details not specified.');
  }
  if (!normalizedProfile.fallingAsleepMethod) {
    missingInformation.push('Usual falling-asleep method not specified on current profile.');
  }
  if (boundedLogs.length === 0) {
    missingInformation.push('Zero daily sleep logs recorded.');
  } else if (patterns.last7Days.recordsAnalysed < 3) {
    missingInformation.push(
      `Only ${patterns.last7Days.recordsAnalysed} log(s) recorded in the last 7 days.`
    );
  }
  if (
    boundedLogs.length > 0 &&
    patterns.last7Days.recordsAnalysed >= 2 &&
    !patterns.last7Days.sufficientData &&
    patterns.last7Days.insufficientReason
  ) {
    missingInformation.push(patterns.last7Days.insufficientReason);
  }
  if (patterns.last7Days.napMissingCount > 0) {
    missingInformation.push(
      `${patterns.last7Days.napMissingCount} day(s) in the last 7 days had missing nap entries (not treated as skipped).`
    );
  }
  if (patterns.last7Days.estimatedRecordsCount > 0) {
    missingInformation.push(
      `${patterns.last7Days.estimatedRecordsCount} record(s) in the last 7 days were marked parent-estimated.`
    );
  }

  const initialProblem = sanitizePromptText(payload.initialAssessment?.problem, 1000);
  const initialResettle = sanitizePromptText(payload.initialAssessment?.resettleMethod, 300);
  const latestProblem = sanitizePromptText(payload.latestAssessment?.problem, 1000);
  const latestResettle = sanitizePromptText(payload.latestAssessment?.resettleMethod, 300);

  // Deterministic medical red-flag pre-screening across current parent-submitted text,
  // latest reassessment, and initial assessment fields (preserving profile isolation & resolution checks).
  const currentTextsToScreen: Array<string | undefined> = [
    parentConcerns,
    normalizedProfile.primaryChallenge,
    normalizedProfile.sleepEnvironment,
    latestProblem || undefined,
    latestResettle || undefined,
    ...recentLogsDetailed.flatMap((l) => [l.parentNotes, l.notableChanges, l.fallingAsleepBehavior, l.resettledWith]),
    ...recommendationsContext.map((r) => r.parentComment),
  ];

  const initialAssessmentTexts: Array<string | undefined> = [
    initialProblem || undefined,
    initialResettle || undefined,
  ];

  const currentPreScreen = screenInputForMedicalRedFlags(currentTextsToScreen);
  const initialPreScreen = screenInputForMedicalRedFlags(initialAssessmentTexts);

  // If urgent/consult signals exist only in an older initialAssessment while a separate latestAssessment exists
  // (and were not explicitly marked resolved/negated), keep screening conservative and flag status as unclear.
  const hasOnlyHistoricalInitialSignal =
    !currentPreScreen.hasUrgentRedFlag &&
    !currentPreScreen.hasNonUrgentMedicalConcern &&
    (initialPreScreen.hasUrgentRedFlag || initialPreScreen.hasNonUrgentMedicalConcern);

  if (hasOnlyHistoricalInitialSignal) {
    missingInformation.push(
      payload.latestAssessment
        ? 'Initial assessment noted health or breathing symptoms not reiterated or confirmed resolved in the latest reassessment; clinician review is advised to confirm current status.'
        : 'Initial assessment noted health or breathing symptoms without recent status confirmation; clinician review is advised before behavioural sleep changes.'
    );
  }

  const medicalPreScreen = screenInputForMedicalRedFlags([
    ...currentTextsToScreen,
    ...initialAssessmentTexts,
  ]);

  return {
    ok: true,
    context: {
      profile: normalizedProfile,
      resolvedAgeMonths,
      initialAssessmentSummary: summarizeAssessment(payload.initialAssessment, 'Initial Assessment'),
      latestAssessmentSummary: summarizeAssessment(payload.latestAssessment, 'Most Recent Assessment'),
      recentLogsDetailed,
      olderLogsSummary,
      dailyObservationsSummary,
      previousPlansSummary,
      previousReviewSummary,
      recommendationsContext,
      parentConcerns,
      missingInformation,
      patterns,
      medicalPreScreen,
    },
  };
}
