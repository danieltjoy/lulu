import {
  AssessmentRecord,
  CHILD_PROFILE_ALLOWED_KEYS,
  ChildProfileRecord,
  SleepLogEntry,
  calculateAgeMonthsFromDob,
  filterSleepLogsByRange,
  formatTimestampDate,
  getTodayDateString,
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
} from '../utils/adaptiveSafety.ts';
import {
  HistoricalSafetyDigestEntry,
  MedicalSafetyGateResult,
  buildAdaptiveReviewSafetyInput,
  evaluateMedicalSafetyGate,
  validateHistoricalSafetyDigest,
} from '../utils/medicalSafetyGate.ts';
import {
  LivingSafetyCoverage,
  STRICT_HHMM_REGEX,
  findUnexpectedKeys,
  isValidCalendarDate,
  isValidIdString,
  isValidTimestampLike,
  sanitizePromptText,
  sanitizePromptTextNoTruncate,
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
  previousReviewSummary?: (Pick<
    AdaptiveSleepReviewOutput,
    'childContextSummary' | 'coachMode' | 'nextReviewSuggested'
  > & {
    id?: string;
    observedDate?: string;
    areasNeedingAttention?: string[];
  }) | null;
  parentConcerns?: string;
  analysisWindow?: 'last_7_days' | 'last_14_days' | 'last_30_days';
  historicalSafetyDigest?: HistoricalSafetyDigestEntry[];
  safetyCoverage?: LivingSafetyCoverage;
  rawSafetyFields?: {
    parentConcerns?: string;
    initialAssessment?: {
      problem?: string;
      resettleMethod?: string;
      emotionalState?: string;
    } | null;
    latestAssessment?: {
      problem?: string;
      resettleMethod?: string;
      emotionalState?: string;
    } | null;
    logTexts?: Array<{
      id?: string;
      date?: string;
      parentNotes?: string;
      notableChanges?: string;
      fallingAsleepBehavior?: string;
      resettledWith?: string;
    }>;
    recommendationTexts?: Array<{
      id?: string;
      title?: string;
      description?: string;
      reason?: string;
      parentComment?: string;
    }>;
    truncatedFields?: string[];
  };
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
  safetyGate: MedicalSafetyGateResult;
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
  'historicalSafetyDigest',
  'safetyCoverage',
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
  'id',
  'observedDate',
  'childContextSummary',
  'coachMode',
  'nextReviewSuggested',
  'areasNeedingAttention',
]);

const SAFETY_COVERAGE_ALLOWED_KEYS = new Set([
  'clientLogsScannedCount',
  'oldestScannedDate',
  'hasMoreUnfetchedLogs',
  'digestTruncated',
  'undatedEntriesSkippedCount',
  'invalidDateEntriesSkippedCount',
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
  const rawLogTexts: NonNullable<NonNullable<AdaptiveReviewRequestPayload['rawSafetyFields']>['logTexts']> = [];
  const truncatedFields: string[] = [];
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
    if (rawLog && typeof rawLog === 'object') {
      const rawParentNotes = sanitizePromptTextNoTruncate(rawLog.parentNotes);
      const rawNotableChanges = sanitizePromptTextNoTruncate(rawLog.notableChanges);
      const rawFallingAsleep = sanitizePromptTextNoTruncate(rawLog.fallingAsleepBehavior);
      const rawResettledWith = sanitizePromptTextNoTruncate(rawLog.resettledWith);
      if (rawParentNotes.length > 500) truncatedFields.push('logs.parentNotes');
      if (rawNotableChanges.length > 300) truncatedFields.push('logs.notableChanges');
      if (rawFallingAsleep.length > 200) truncatedFields.push('logs.fallingAsleepBehavior');
      if (rawResettledWith.length > 300) truncatedFields.push('logs.resettledWith');
      rawLogTexts.push({
        id: check.data.id,
        date: check.data.date,
        ...(rawParentNotes ? { parentNotes: rawParentNotes } : {}),
        ...(rawNotableChanges ? { notableChanges: rawNotableChanges } : {}),
        ...(rawFallingAsleep ? { fallingAsleepBehavior: rawFallingAsleep } : {}),
        ...(rawResettledWith ? { resettledWith: rawResettledWith } : {}),
      });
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
    if (pr.id !== undefined && pr.id !== '' && !isValidIdString(pr.id)) {
      return { ok: false, status: 400, error: 'previousReviewSummary.id is invalid.' };
    }
    if (pr.observedDate !== undefined && pr.observedDate !== '' && !isValidCalendarDate(pr.observedDate)) {
      return { ok: false, status: 400, error: 'previousReviewSummary.observedDate must be a valid YYYY-MM-DD date.' };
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
    if (
      pr.areasNeedingAttention !== undefined &&
      (!Array.isArray(pr.areasNeedingAttention) ||
        pr.areasNeedingAttention.length > 10 ||
        pr.areasNeedingAttention.some((x) => typeof x !== 'string' || x.length > 300))
    ) {
      return { ok: false, status: 400, error: 'previousReviewSummary.areasNeedingAttention must be an array of up to 10 strings.' };
    }
    validatedPrevReview = pr as AdaptiveReviewRequestPayload['previousReviewSummary'];
  } else {
    validatedPrevReview = body.previousReviewSummary as null | undefined;
  }

  let validatedDigest: HistoricalSafetyDigestEntry[] | undefined;
  if (body.historicalSafetyDigest !== undefined) {
    const digestCheck = validateHistoricalSafetyDigest(body.historicalSafetyDigest);
    if (!digestCheck.ok) {
      return { ok: false, status: 400, error: 'error' in digestCheck ? digestCheck.error : 'Invalid historicalSafetyDigest.' };
    }
    validatedDigest = digestCheck.data;
  }

  let validatedCoverage: LivingSafetyCoverage | undefined;
  if (body.safetyCoverage !== undefined) {
    if (!body.safetyCoverage || typeof body.safetyCoverage !== 'object' || Array.isArray(body.safetyCoverage)) {
      return { ok: false, status: 400, error: 'safetyCoverage must be an object.' };
    }
    const cov = body.safetyCoverage as Record<string, unknown>;
    const bad = findUnexpectedKeys(cov, SAFETY_COVERAGE_ALLOWED_KEYS);
    if (bad.length > 0) {
      return { ok: false, status: 400, error: `Unsupported field(s) in safetyCoverage: ${bad.join(', ')}.` };
    }
    if (
      cov.undatedEntriesSkippedCount !== undefined &&
      (typeof cov.undatedEntriesSkippedCount !== 'number' ||
        !Number.isInteger(cov.undatedEntriesSkippedCount) ||
        cov.undatedEntriesSkippedCount < 0)
    ) {
      return { ok: false, status: 400, error: 'safetyCoverage.undatedEntriesSkippedCount must be a non-negative integer.' };
    }
    if (
      cov.invalidDateEntriesSkippedCount !== undefined &&
      (typeof cov.invalidDateEntriesSkippedCount !== 'number' ||
        !Number.isInteger(cov.invalidDateEntriesSkippedCount) ||
        cov.invalidDateEntriesSkippedCount < 0)
    ) {
      return { ok: false, status: 400, error: 'safetyCoverage.invalidDateEntriesSkippedCount must be a non-negative integer.' };
    }
    validatedCoverage = {
      ...(typeof cov.clientLogsScannedCount === 'number' && Number.isFinite(cov.clientLogsScannedCount) && cov.clientLogsScannedCount >= 0
        ? { clientLogsScannedCount: Math.round(cov.clientLogsScannedCount) }
        : {}),
      ...(typeof cov.oldestScannedDate === 'string' && isValidCalendarDate(cov.oldestScannedDate)
        ? { oldestScannedDate: cov.oldestScannedDate }
        : {}),
      ...(typeof cov.hasMoreUnfetchedLogs === 'boolean' || cov.hasMoreUnfetchedLogs === 'unknown'
        ? { hasMoreUnfetchedLogs: cov.hasMoreUnfetchedLogs }
        : {}),
      ...(typeof cov.digestTruncated === 'boolean' ? { digestTruncated: cov.digestTruncated } : {}),
      ...(typeof cov.undatedEntriesSkippedCount === 'number' && Number.isInteger(cov.undatedEntriesSkippedCount) && cov.undatedEntriesSkippedCount >= 0
        ? { undatedEntriesSkippedCount: cov.undatedEntriesSkippedCount }
        : {}),
      ...(typeof cov.invalidDateEntriesSkippedCount === 'number' && Number.isInteger(cov.invalidDateEntriesSkippedCount) && cov.invalidDateEntriesSkippedCount >= 0
        ? { invalidDateEntriesSkippedCount: cov.invalidDateEntriesSkippedCount }
        : {}),
    };
  }

  const rawParentConcerns = sanitizePromptTextNoTruncate(body.parentConcerns);
  if (rawParentConcerns.length > 800) truncatedFields.push('parentConcerns');
  if (sanitizePromptTextNoTruncate(initCheck.data?.problem).length > 1000) truncatedFields.push('initialAssessment.problem');
  if (sanitizePromptTextNoTruncate(initCheck.data?.resettleMethod).length > 300) truncatedFields.push('initialAssessment.resettleMethod');
  if (sanitizePromptTextNoTruncate(latestCheck.data?.problem).length > 1000) truncatedFields.push('latestAssessment.problem');
  if (sanitizePromptTextNoTruncate(latestCheck.data?.resettleMethod).length > 300) truncatedFields.push('latestAssessment.resettleMethod');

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
      ...(validatedDigest && validatedDigest.length > 0 ? { historicalSafetyDigest: validatedDigest } : {}),
      ...(validatedCoverage ? { safetyCoverage: validatedCoverage } : {}),
      rawSafetyFields: {
        ...(rawParentConcerns ? { parentConcerns: rawParentConcerns } : {}),
        initialAssessment: initCheck.data
          ? {
              problem: sanitizePromptTextNoTruncate(initCheck.data.problem) || undefined,
              resettleMethod: sanitizePromptTextNoTruncate(initCheck.data.resettleMethod) || undefined,
              emotionalState: sanitizePromptTextNoTruncate(initCheck.data.emotionalState) || undefined,
            }
          : null,
        latestAssessment: latestCheck.data
          ? {
              problem: sanitizePromptTextNoTruncate(latestCheck.data.problem) || undefined,
              resettleMethod: sanitizePromptTextNoTruncate(latestCheck.data.resettleMethod) || undefined,
              emotionalState: sanitizePromptTextNoTruncate(latestCheck.data.emotionalState) || undefined,
            }
          : null,
        logTexts: rawLogTexts,
        recommendationTexts: validatedRecs.map((r) => ({
          id: r.id,
          title: sanitizePromptTextNoTruncate(r.title) || undefined,
          description: sanitizePromptTextNoTruncate(r.description) || undefined,
          reason: sanitizePromptTextNoTruncate(r.reason) || undefined,
          parentComment: sanitizePromptTextNoTruncate(r.parentComment) || undefined,
        })),
        truncatedFields: Array.from(new Set(truncatedFields)),
      },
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

function summarizeAssessment(
  assm?: AssessmentRecord | null,
  label = 'Assessment',
  timezone?: string
): string {
  if (!assm) return `${label}: Not recorded.`;
  const dt =
    formatTimestampDate(assm.createdAt, timezone) ||
    sanitizePromptText(typeof assm.createdAt === 'string' ? assm.createdAt : '', 40) ||
    'Date unknown';
  const emotionalText = sanitizePromptText(assm.emotionalState, 200);
  return `${label} (${dt}): Wake ${assm.wakeTime || 'unknown'}, Bed ${assm.bedtime || 'unknown'}, Naps ${typeof assm.naps === 'number' ? assm.naps : 'unknown'}, Wakings ${typeof assm.nightWakings === 'number' ? assm.nightWakings : 'unknown'}/night, Resettling "${sanitizePromptText(assm.resettleMethod, 200) || 'unknown'}"${emotionalText ? `, Parent state "${emotionalText}"` : ''}, Concern "${sanitizePromptText(assm.problem, 400) || 'none stated'}".`;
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

  const resolvedTimezone = sanitizePromptText(p.timezone, 64) || 'UTC';
  const dobCalc = p.dateOfBirth
    ? calculateAgeMonthsFromDob(p.dateOfBirth, undefined, resolvedTimezone)
    : null;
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
    timezone: resolvedTimezone,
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

  let olderLogsSummary = 'No older logs prior to the most recent 14 recorded entries.';
  if (olderLogs.length > 0) {
    const olderAnchor = olderLogs[olderLogs.length - 1].date;
    const olderSlice = analyzeSleepPatterns(olderLogs, normalizedProfile, olderAnchor).last30Days;
    const older30Logs = filterSleepLogsByRange(olderLogs, '30d', undefined, undefined, olderAnchor);
    const sliceStart = older30Logs[0]?.date ?? olderSlice.windowStart;
    const sliceEnd = older30Logs[older30Logs.length - 1]?.date ?? olderSlice.windowEnd;
    const excludedCount = Math.max(0, olderLogs.length - olderSlice.recordsAnalysed);
    const scopeNote =
      excludedCount > 0 ? `; ${excludedCount} earlier record(s) outside this 30-day slice omitted` : '';
    olderLogsSummary = `Older history (30-day slice ${sliceStart} to ${sliceEnd}, ${olderSlice.recordsAnalysed} deduplicated record(s)${scopeNote}): avg bed ${olderSlice.averageBedtime ?? 'Unknown'}, avg wake ${olderSlice.averageWakeTime ?? 'Unknown'}, avg wakings ${olderSlice.averageNightWakings ?? 'Unknown'}/night, nap days=${olderSlice.napRecordedCount}, skipped=${olderSlice.napSkippedCount}.`;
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
      createdDate: formatTimestampDate(r.createdAt, normalizedProfile.timezone) || 'Unknown',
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

  // Defense-in-depth child/user isolation for raw safety logs & recommendations (unclipped before prompt truncation).
  const rawIsolatedLogs: Array<{
    id?: string;
    date?: string;
    parentNotes?: string;
    notableChanges?: string;
    fallingAsleepBehavior?: string;
    resettledWith?: string;
  }> = [];
  const rawLogMapById = new Map<string, NonNullable<NonNullable<AdaptiveReviewRequestPayload['rawSafetyFields']>['logTexts']>[number]>();
  const rawLogMapByDate = new Map<string, NonNullable<NonNullable<AdaptiveReviewRequestPayload['rawSafetyFields']>['logTexts']>[number]>();
  for (const rl of payload.rawSafetyFields?.logTexts || []) {
    if (rl.id) rawLogMapById.set(rl.id, rl);
    if (rl.date) rawLogMapByDate.set(rl.date, rl);
  }
  const isolatedPayloadLogs = (Array.isArray(payload.logs) ? payload.logs : []).filter(
    (l) =>
      l &&
      (!profileId || !l.profileId || l.profileId === profileId) &&
      (!authenticatedUid || !l.userId || l.userId === authenticatedUid)
  );
  for (const l of isolatedPayloadLogs) {
    const rawMatch = (l.id && rawLogMapById.get(l.id)) || (l.date && rawLogMapByDate.get(l.date)) || undefined;
    rawIsolatedLogs.push({
      id: l.id,
      date: isValidCalendarDate(l.date) ? l.date : undefined,
      parentNotes: rawMatch?.parentNotes ?? (sanitizePromptTextNoTruncate(l.parentNotes) || undefined),
      notableChanges: rawMatch?.notableChanges ?? (sanitizePromptTextNoTruncate(l.notableChanges) || undefined),
      fallingAsleepBehavior: rawMatch?.fallingAsleepBehavior ?? (sanitizePromptTextNoTruncate(l.fallingAsleepBehavior) || undefined),
      resettledWith: rawMatch?.resettledWith ?? (sanitizePromptTextNoTruncate(l.resettledWith) || undefined),
    });
  }

  const rawIsolatedRecs = (Array.isArray(payload.recommendations) ? payload.recommendations : [])
    .filter((r) => (!profileId || !r.profileId || r.profileId === profileId) && (!authenticatedUid || !r.userId || r.userId === authenticatedUid))
    .map((r) => {
      const rawMatch = r.id
        ? payload.rawSafetyFields?.recommendationTexts?.find((rt) => rt.id === r.id)
        : undefined;
      return {
        id: r.id,
        title: rawMatch?.title ?? (sanitizePromptTextNoTruncate(r.title) || undefined),
        description: rawMatch?.description ?? (sanitizePromptTextNoTruncate(r.description) || undefined),
        reason: rawMatch?.reason ?? (sanitizePromptTextNoTruncate(r.reason) || undefined),
        parentComment: rawMatch?.parentComment ?? (sanitizePromptTextNoTruncate(r.parentComment) || undefined),
        parentFeedback: r.parentFeedback,
        status: r.status,
        aiAction: r.aiAction,
        reviewDate: r.reviewDate,
      };
    });

  const isolatedPlans = (Array.isArray(payload.previousPlans) ? payload.previousPlans : []).filter(
    (pl) => pl && (!profileId || !pl.profileId || pl.profileId === profileId)
  );

  const initialObservedDate =
    formatTimestampDate(payload.initialAssessment?.createdAt, normalizedProfile.timezone) || undefined;
  const latestObservedDate =
    formatTimestampDate(payload.latestAssessment?.createdAt, normalizedProfile.timezone) || undefined;

  const rawParentConcernsForSafety =
    payload.rawSafetyFields?.parentConcerns ||
    sanitizePromptTextNoTruncate(payload.parentConcerns) ||
    sanitizePromptTextNoTruncate(p.primaryChallenge);

  const safetyTruncatedFields = [...(payload.rawSafetyFields?.truncatedFields || [])];
  if (rawParentConcernsForSafety.length > 800 && !safetyTruncatedFields.includes('parentConcerns')) {
    safetyTruncatedFields.push('parentConcerns');
  }

  const gateInput = buildAdaptiveReviewSafetyInput({
    userId: authenticatedUid,
    profile: {
      id: profileId,
      toddlerName,
      primaryChallenge: sanitizePromptTextNoTruncate(p.primaryChallenge) || undefined,
      sleepEnvironment: sanitizePromptTextNoTruncate(p.sleepEnvironment) || undefined,
      nightWakingFrequency: sanitizePromptTextNoTruncate(p.nightWakingFrequency) || undefined,
      typicalNightWakingDuration: sanitizePromptTextNoTruncate(p.typicalNightWakingDuration) || undefined,
      fallingAsleepMethod: sanitizePromptTextNoTruncate(p.fallingAsleepMethod) || undefined,
      nightResettleMethod: sanitizePromptTextNoTruncate(p.nightResettleMethod) || undefined,
    },
    parentConcerns: rawParentConcernsForSafety || undefined,
    initialAssessment: payload.initialAssessment
      ? {
          id: payload.initialAssessment.id,
          observedDate: initialObservedDate,
          problem:
            payload.rawSafetyFields?.initialAssessment?.problem ??
            (sanitizePromptTextNoTruncate(payload.initialAssessment.problem) || undefined),
          resettleMethod:
            payload.rawSafetyFields?.initialAssessment?.resettleMethod ??
            (sanitizePromptTextNoTruncate(payload.initialAssessment.resettleMethod) || undefined),
          emotionalState:
            payload.rawSafetyFields?.initialAssessment?.emotionalState ??
            (sanitizePromptTextNoTruncate(payload.initialAssessment.emotionalState) || undefined),
        }
      : null,
    latestAssessment: payload.latestAssessment
      ? {
          id: payload.latestAssessment.id,
          observedDate: latestObservedDate,
          problem:
            payload.rawSafetyFields?.latestAssessment?.problem ??
            (sanitizePromptTextNoTruncate(payload.latestAssessment.problem) || undefined),
          resettleMethod:
            payload.rawSafetyFields?.latestAssessment?.resettleMethod ??
            (sanitizePromptTextNoTruncate(payload.latestAssessment.resettleMethod) || undefined),
          emotionalState:
            payload.rawSafetyFields?.latestAssessment?.emotionalState ??
            (sanitizePromptTextNoTruncate(payload.latestAssessment.emotionalState) || undefined),
        }
      : null,
    logs: rawIsolatedLogs,
    recommendations: rawIsolatedRecs,
    previousReviewSummary: payload.previousReviewSummary
      ? {
          id: payload.previousReviewSummary.id,
          observedDate: payload.previousReviewSummary.observedDate,
          coachMode: payload.previousReviewSummary.coachMode,
          childContextSummary: payload.previousReviewSummary.childContextSummary,
          nextReviewSuggested: payload.previousReviewSummary.nextReviewSuggested,
          areasNeedingAttention: payload.previousReviewSummary.areasNeedingAttention,
        }
      : null,
    previousPlans: isolatedPlans.map((pl) => ({
      id: pl.id,
      createdAtLabel: pl.createdAtLabel,
      excerpt: pl.excerpt,
    })),
    historicalSafetyDigest: payload.historicalSafetyDigest,
    safetyCoverage: payload.safetyCoverage,
    truncatedFields: safetyTruncatedFields,
  });

  const referenceDate = getTodayDateString(resolvedTimezone);
  const safetyGate = evaluateMedicalSafetyGate(gateInput, {
    referenceDate,
    timezone: resolvedTimezone,
    evaluatedAtIso: new Date().toISOString(),
  });

  for (const note of safetyGate.missingInformation) {
    if (!missingInformation.includes(note)) {
      missingInformation.push(note);
    }
  }

  return {
    ok: true,
    context: {
      profile: normalizedProfile,
      resolvedAgeMonths,
      initialAssessmentSummary: summarizeAssessment(
        payload.initialAssessment,
        'Initial Assessment',
        normalizedProfile.timezone
      ),
      latestAssessmentSummary: summarizeAssessment(
        payload.latestAssessment,
        'Most Recent Assessment',
        normalizedProfile.timezone
      ),
      recentLogsDetailed,
      olderLogsSummary,
      dailyObservationsSummary,
      previousPlansSummary,
      previousReviewSummary,
      recommendationsContext,
      parentConcerns,
      missingInformation,
      patterns,
      medicalPreScreen: safetyGate.legacyPreScreen,
      safetyGate,
    },
  };
}
