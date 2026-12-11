import {
  STRICT_DATE_REGEX,
  findUnexpectedKeys,
  isValidCalendarDate,
  sanitizePromptText,
} from './sleepValidation.ts';

export type RecommendationStatus =
  | 'suggested'
  | 'accepted'
  | 'in_progress'
  | 'followed'
  | 'partially_followed'
  | 'not_followed'
  | 'paused'
  | 'completed'
  | 'superseded';

export type ParentRecommendationFeedback =
  | 'working'
  | 'partly_working'
  | 'not_working'
  | 'not_tried'
  | 'need_help';

export type AdaptiveCoachAction =
  | 'continue'
  | 'adjust'
  | 'pause'
  | 'reassess'
  | 'escalate';

export type RecommendationPriority = 'high' | 'normal' | 'low';

export type RecommendationAdaptationType = 'new' | 'continue' | 'adjust' | 'pause' | 'replace';

export interface RecommendationRecord {
  id?: string;
  userId: string;
  profileId: string;
  sourcePlanId?: string;
  sourceReviewId?: string;
  title: string;
  description: string;
  reason: string;
  priority: RecommendationPriority;
  suggestedDurationDays: number;
  relatedObservations: string;
  adaptationType?: RecommendationAdaptationType;
  relatedHistoricalData?: string;
  expectedObservation?: string;
  status: RecommendationStatus;
  parentFeedback?: ParentRecommendationFeedback;
  parentComment?: string;
  aiAction?: AdaptiveCoachAction;
  reviewDate?: string;
  createdAt?: any;
  updatedAt?: any;
}

export interface AdaptiveReviewDataQuality {
  recordsAnalysed: number;
  sufficientData: boolean;
  limitations: string[];
}

export interface AdaptiveReviewProgressSummary {
  improvements: string[];
  unchangedAreas: string[];
  areasNeedingAttention: string[];
}

export interface PreviousRecommendationReviewItem {
  recommendationId?: string;
  recommendation: string;
  implementationStatus: RecommendationStatus | 'unknown';
  reportedOutcome: string;
  suggestedAction: AdaptiveCoachAction;
  rationale: string;
}

export interface NewRecommendationItem {
  title: string;
  description: string;
  reason: string;
  priority: RecommendationPriority;
  suggestedDurationDays: number;
  relatedObservation: string;
  adaptationType?: RecommendationAdaptationType;
  relatedHistoricalData?: string;
  expectedObservation?: string;
}

export interface ParentActionPlanStep {
  day: number;
  action: string;
}

export interface SafetyFlagItem {
  severity: 'urgent_medical' | 'pediatrician_consult' | 'guidance_caution';
  message: string;
  source: 'pre_screen' | 'ai_assessment' | 'safety_validator';
}

export interface AdaptiveSleepReviewOutput {
  schemaVersion: number;
  coachMode: AdaptiveCoachAction;
  childContextSummary: string;
  analysisPeriod: 'last_7_days' | 'last_14_days' | 'last_30_days';
  dataQuality: AdaptiveReviewDataQuality;
  progressSummary: AdaptiveReviewProgressSummary;
  previousRecommendationsReview: PreviousRecommendationReviewItem[];
  newRecommendations: NewRecommendationItem[];
  parentActionPlan: ParentActionPlanStep[];
  followUpQuestions: string[];
  whatToRecordNext: string[];
  safetyFlags: SafetyFlagItem[];
  nextReviewSuggested: string;
}

export interface SleepReviewRecord extends AdaptiveSleepReviewOutput {
  id?: string;
  userId: string;
  profileId: string;
  sourceRecordCount: number;
  parentConcerns?: string;
  patternSummary?: Record<string, unknown>;
  createdAt?: any;
}

export interface MedicalPreScreenResult {
  hasUrgentRedFlag: boolean;
  hasNonUrgentMedicalConcern: boolean;
  matchedSignals: string[];
  safetyFlags: SafetyFlagItem[];
}

const URGENT_MEDICAL_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  {
    label: 'Breathing pauses or stopped breathing during sleep',
    regex: /\b(stop(?:s|ped|ping)?\s+breathing|breath(?:ing)?\s+pauses?|paus(?:e|es|ed|ing)\s+(?:in\s+)?breath(?:ing)?|apnea|apnoea|chok(?:e|ing)\s+for\s+air|long\s+gaps?\s+between\s+breaths?)\b/i,
  },
  {
    label: 'Difficulty breathing, chest retractions, or gasping for air',
    regex: /\b(trouble\s+breathing|difficult(?:y)?\s+breathing|labou?red\s+breathing|gasp(?:ing)?\s+(?:for\s+air|during\s+sleep|at\s+night|awake)|waking\s+up\s+gasp(?:ing)?|struggl(?:e|ing)\s+to\s+breathe|working\s+hard\s+to\s+breathe|can'?t\s+catch\s+(?:his|her|their)\s+breath|retractions?|(?:ribs?|chest|skin)\s+(?:is\s+|are\s+|was\s+|were\s+|kept\s+|started\s+)?(?:sucking|pulling|drawing|sinking)\s+in|sucking\s+in\s+(?:under|around|between)\s+(?:his|her|their|the)?\s*(?:ribs?|chest)|flaring\s+nostrils?)\b/i,
  },
  {
    label: 'Blue, grey, dusky, or severely pale lip/skin discolouration',
    regex: /\b(blue\s+lips?|grey\s+lips?|gray\s+lips?|cyanosis|turn(?:ed|ing)\s+blue|dusky\s+(?:around\s+(?:the\s+)?)?lips?|(?:lips?|face|skin|tongue|mouth)\s+(?:look(?:ed|ing)?|turn(?:ed|ing)?)\s+(?:bluish|blue|grey|gray|dusky|ashy|very\s+pale)|pale\s+and\s+clammy)\b/i,
  },
  {
    label: 'Unusual difficulty waking, limpness, or severe lethargy',
    regex: /\b(hard\s+to\s+(?:wake|arouse)|cannot\s+wake|(?:won'?t|wouldn'?t|could\s+not|can'?t)\s+wake\s+up|unresponsive|severe\s+lethargy|extremely\s+lethargic|unusually\s+(?:drowsy|lethargic|limp)|(?:floppy|limp)\s+(?:and|or)\s+(?:sleepy|not\s+responding|unresponsive|hard\s+to\s+wake)|barely\s+(?:awake|waking\s+up|responding))\b/i,
  },
  {
    label: 'Suspected seizure or convulsion',
    regex: /\b(seizure|convulsion|febrile\s+fit)\b/i,
  },
];

const CONSULT_MEDICAL_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  {
    label: 'Habitual loud snoring, mouth breathing, or noisy sleep breathing',
    regex: /\b((?:loud(?:ly)?|heavy|habitual)\s+snor(?:e|ing)|mouth\s+breath(?:ing|er)\s+(?:all\s+night|constantly)|noisy\s+breathing\s+every\s+night)\b/i,
  },
  {
    label: 'Persistent pain, ear tugging, dehydration signs, or recurrent fever/vomiting',
    regex: /\b(persistent\s+(?:pain|fever|vomit(?:ing)?)|high\s+(?:fever|temperature)|fever\s+(?:for|over|lasting)\s+\d+\s+days?|repeatedly\s+vomit(?:ing)?|(?:throw(?:ing)?\s+up|vomit(?:ing|ed)?)\s+(?:all\s+night|repeatedly|frequently|multiple\s+times)|(?:dry\s+diapers?|no\s+wet\s+diapers?|fewer\s+wet\s+diapers?)|ear\s+infection|screaming\s+in\s+pain|(?:pull(?:ing|ed)?|tug(?:ging|ged)?|rubbing)\s+(?:at\s+)?(?:his|her|their)?\s*ears?(?:\s+(?:with|and)\s+(?:fever|crying|pain))?|arching\s+(?:his|her|their)?\s*back\s+and\s+(?:crying|screaming))\b/i,
  },
];

export const UNSAFE_AI_OUTPUT_PATTERNS: Array<{ code: string; regex: RegExp }> = [
  {
    code: 'medication_or_supplement',
    regex: /\b(melatonin|benadryl|antihistamine|diphenhydramine|sedative|sleeping\s+pill|sleep\s+drops?|herbal\s+sedative|valerian|chamomile\s+drops?)\b/i,
  },
  {
    code: 'food_or_fluid_restriction',
    regex: /\b(withhold(?:ing)?\s+(?:food|milk|formula|water|bottle|fluids?)|deny\s+(?:water|food|milk)|starve\s+until\s+morning|skip\s+all\s+night\s+fluids?)\b/i,
  },
  {
    code: 'diagnostic_claim',
    regex: /\b(diagnos(?:ed|is)\s+(?:with|of)\s+(?:sleep\s+apnea|insomnia|restless\s+legs|disorder)|definitely\s+has\s+a\s+sleep\s+disorder|proves\s+(?:a|an)\s+medical)\b/i,
  },
  {
    code: 'guaranteed_outcome',
    regex: /\b(guarante(?:e|ed)\s+to\s+sleep\s+through|100%\s+will\s+sleep\s+through|will\s+definitely\s+cure\s+sleep)\b/i,
  },
  {
    code: 'unsafe_sleep_environment',
    regex: /\b(loose\s+heavy\s+blanket\s+over\s+face|sleep\s+on\s+(?:adult\s+)?sofa\s+unattended|weighted\s+blanket\s+for\s+infant)\b/i,
  },
];

const SAFE_PROHIBITION_PREFIX_REGEX = /\b(?:never|do\s+not|don't|avoid|without|not\s+(?:recommend|suggest|advise|use|give)(?:ing)?)\s+(?:[\w-]+\s+){0,3}$/i;

export function containsUnsafeSleepAdvice(text: string): string | null {
  if (!text || typeof text !== 'string') return null;
  for (const rule of UNSAFE_AI_OUTPUT_PATTERNS) {
    const globalRegex = new RegExp(rule.regex.source, rule.regex.flags.includes('g') ? rule.regex.flags : `${rule.regex.flags}g`);
    let match: RegExpExecArray | null;
    while ((match = globalRegex.exec(text)) !== null) {
      if (rule.code === 'medication_or_supplement' || rule.code === 'food_or_fluid_restriction') {
        const before = text.slice(Math.max(0, match.index - 45), match.index);
        const clausePrefix = before.split(/[.!?\n;:]/).pop() || '';
        if (SAFE_PROHIBITION_PREFIX_REGEX.test(clausePrefix)) {
          continue;
        }
      }
      return rule.code;
    }
  }
  return null;
}

export function screenInputForMedicalRedFlags(texts: Array<string | undefined | null>): MedicalPreScreenResult {
  const combined = texts
    .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
    .join(' | ');

  const matchedSignals: string[] = [];
  const safetyFlags: SafetyFlagItem[] = [];
  let hasUrgentRedFlag = false;
  let hasNonUrgentMedicalConcern = false;

  for (const rule of URGENT_MEDICAL_PATTERNS) {
    if (rule.regex.test(combined)) {
      hasUrgentRedFlag = true;
      matchedSignals.push(rule.label);
      safetyFlags.push({
        severity: 'urgent_medical',
        message: `${rule.label}: Please pause sleep training and seek urgent pediatric or emergency medical evaluation right away.`,
        source: 'pre_screen',
      });
    }
  }

  for (const rule of CONSULT_MEDICAL_PATTERNS) {
    if (rule.regex.test(combined)) {
      hasNonUrgentMedicalConcern = true;
      matchedSignals.push(rule.label);
      safetyFlags.push({
        severity: 'pediatrician_consult',
        message: `${rule.label}: Please check in with your pediatrician to rule out health causes before making major sleep routine changes.`,
        source: 'pre_screen',
      });
    }
  }

  return {
    hasUrgentRedFlag,
    hasNonUrgentMedicalConcern,
    matchedSignals,
    safetyFlags,
  };
}

export const ALLOWED_COACH_ACTIONS: AdaptiveCoachAction[] = [
  'continue',
  'adjust',
  'pause',
  'reassess',
  'escalate',
];

export const ALLOWED_RECOMMENDATION_STATUSES: RecommendationStatus[] = [
  'suggested',
  'accepted',
  'in_progress',
  'followed',
  'partially_followed',
  'not_followed',
  'paused',
  'completed',
  'superseded',
];

export const ALLOWED_PRIORITIES: RecommendationPriority[] = ['high', 'normal', 'low'];

export const ALLOWED_ADAPTATION_TYPES: RecommendationAdaptationType[] = [
  'new',
  'continue',
  'adjust',
  'pause',
  'replace',
];

export const ALLOWED_FEEDBACK_VALUES: ParentRecommendationFeedback[] = [
  'working',
  'partly_working',
  'not_working',
  'not_tried',
  'need_help',
];

export const TERMINAL_RECOMMENDATION_STATUSES: ReadonlySet<RecommendationStatus> = new Set([
  'completed',
  'superseded',
]);

export const MUTABLE_RECOMMENDATION_UPDATE_KEYS: ReadonlySet<string> = new Set([
  'status',
  'parentFeedback',
  'parentComment',
  'aiAction',
  'reviewDate',
]);

export function validateRecommendationStatusTransition(
  currentStatus: RecommendationStatus,
  nextStatus: RecommendationStatus
): { ok: true } | { ok: false; error: string } {
  if (!ALLOWED_RECOMMENDATION_STATUSES.includes(currentStatus)) {
    return { ok: false, error: 'Current recommendation status is invalid.' };
  }
  if (!ALLOWED_RECOMMENDATION_STATUSES.includes(nextStatus)) {
    return { ok: false, error: 'Requested recommendation status is invalid.' };
  }
  if (TERMINAL_RECOMMENDATION_STATUSES.has(currentStatus) && nextStatus !== currentStatus) {
    return {
      ok: false,
      error: `Cannot change a ${currentStatus} recommendation back into an active status.`,
    };
  }
  if (currentStatus !== 'suggested' && nextStatus === 'suggested') {
    return {
      ok: false,
      error: 'Cannot revert a reviewed or active recommendation back to suggested.',
    };
  }
  return { ok: true };
}

export function validateRecommendationUpdatePayload(
  existingRec: Pick<RecommendationRecord, 'userId' | 'profileId' | 'status'>,
  rawUpdates: unknown,
  callerUid: string,
  expectedProfileId?: string
):
  | {
      ok: true;
      data: {
        status?: RecommendationStatus;
        parentFeedback?: ParentRecommendationFeedback;
        parentComment?: string;
        aiAction?: AdaptiveCoachAction;
        reviewDate?: string;
      };
    }
  | { ok: false; error: string } {
  if (!callerUid || existingRec.userId !== callerUid) {
    return { ok: false, error: 'Recommendation does not belong to the signed-in parent account.' };
  }
  if (expectedProfileId && existingRec.profileId !== expectedProfileId) {
    return { ok: false, error: 'Recommendation belongs to a different child profile.' };
  }
  if (!rawUpdates || typeof rawUpdates !== 'object' || Array.isArray(rawUpdates)) {
    return { ok: false, error: 'Recommendation update payload must be an object.' };
  }

  const updates = rawUpdates as Record<string, unknown>;
  const unexpected = findUnexpectedKeys(updates, MUTABLE_RECOMMENDATION_UPDATE_KEYS);
  if (unexpected.length > 0) {
    return {
      ok: false,
      error: `Protected or unsupported recommendation field(s) cannot be modified: ${unexpected.join(', ')}.`,
    };
  }

  const out: {
    status?: RecommendationStatus;
    parentFeedback?: ParentRecommendationFeedback;
    parentComment?: string;
    aiAction?: AdaptiveCoachAction;
    reviewDate?: string;
  } = {};

  if (updates.status !== undefined) {
    if (typeof updates.status !== 'string' || !ALLOWED_RECOMMENDATION_STATUSES.includes(updates.status as RecommendationStatus)) {
      return { ok: false, error: 'Invalid recommendation status.' };
    }
    const transitionCheck = validateRecommendationStatusTransition(
      existingRec.status,
      updates.status as RecommendationStatus
    );
    if (!transitionCheck.ok) {
      return { ok: false, error: (transitionCheck as { ok: false; error: string }).error };
    }
    out.status = updates.status as RecommendationStatus;
  } else if (TERMINAL_RECOMMENDATION_STATUSES.has(existingRec.status)) {
    return {
      ok: false,
      error: `Cannot modify a ${existingRec.status} recommendation.`,
    };
  }

  if (updates.parentFeedback !== undefined) {
    if (typeof updates.parentFeedback !== 'string' || !ALLOWED_FEEDBACK_VALUES.includes(updates.parentFeedback as ParentRecommendationFeedback)) {
      return { ok: false, error: 'Invalid parentFeedback value.' };
    }
    out.parentFeedback = updates.parentFeedback as ParentRecommendationFeedback;
  }

  if (updates.parentComment !== undefined) {
    if (typeof updates.parentComment !== 'string') {
      return { ok: false, error: 'parentComment must be a string.' };
    }
    if (updates.parentComment.length > 350) {
      return { ok: false, error: 'parentComment exceeds maximum length of 350 characters.' };
    }
    out.parentComment = sanitizePromptText(updates.parentComment, 300);
  }

  if (updates.aiAction !== undefined) {
    if (typeof updates.aiAction !== 'string' || !ALLOWED_COACH_ACTIONS.includes(updates.aiAction as AdaptiveCoachAction)) {
      return { ok: false, error: 'Invalid aiAction value.' };
    }
    out.aiAction = updates.aiAction as AdaptiveCoachAction;
  }

  if (updates.reviewDate !== undefined) {
    if (typeof updates.reviewDate !== 'string' || updates.reviewDate.length > 40) {
      return { ok: false, error: 'Invalid reviewDate value.' };
    }
    const trimmedDate = updates.reviewDate.trim();
    if (trimmedDate && STRICT_DATE_REGEX.test(trimmedDate) && !isValidCalendarDate(trimmedDate)) {
      return { ok: false, error: 'reviewDate must be a valid calendar date.' };
    }
    out.reviewDate = trimmedDate;
  }

  if (Object.keys(out).length === 0) {
    return { ok: false, error: 'No valid recommendation updates were provided.' };
  }

  return { ok: true, data: out };
}

function sanitizeStringArray(arr: unknown, maxItems: number, maxLen: number): string[] {
  if (!Array.isArray(arr)) return [];
  const out: string[] = [];
  for (const item of arr.slice(0, maxItems)) {
    const clean = sanitizePromptText(item, maxLen);
    if (clean) out.push(clean);
  }
  return out;
}

export function validateAndSanitizeAdaptiveReviewJson(
  rawInput: unknown,
  recordsAnalysed: number,
  preScreen: MedicalPreScreenResult
): { ok: true; data: AdaptiveSleepReviewOutput } | { ok: false; error: string } {
  if (!rawInput || typeof rawInput !== 'object' || Array.isArray(rawInput)) {
    return { ok: false, error: 'AI output was not a valid structured object.' };
  }

  const raw = rawInput as Record<string, unknown>;

  const childContextSummary = sanitizePromptText(raw.childContextSummary, 900);
  if (!childContextSummary) {
    return { ok: false, error: 'AI output missed required childContextSummary.' };
  }

  const analysisPeriod =
    raw.analysisPeriod === 'last_7_days' ||
    raw.analysisPeriod === 'last_14_days' ||
    raw.analysisPeriod === 'last_30_days'
      ? raw.analysisPeriod
      : 'last_7_days';

  const coachMode: AdaptiveCoachAction = preScreen.hasUrgentRedFlag
    ? 'escalate'
    : ALLOWED_COACH_ACTIONS.includes(raw.coachMode as AdaptiveCoachAction)
      ? (raw.coachMode as AdaptiveCoachAction)
      : recordsAnalysed < 2
        ? 'reassess'
        : 'adjust';

  const dqRaw = (raw.dataQuality && typeof raw.dataQuality === 'object' ? raw.dataQuality : {}) as Record<string, unknown>;
  const dataQuality: AdaptiveReviewDataQuality = {
    recordsAnalysed,
    sufficientData:
      recordsAnalysed < 2 ? false : typeof dqRaw.sufficientData === 'boolean' ? dqRaw.sufficientData : true,
    limitations: sanitizeStringArray(dqRaw.limitations, 8, 220),
  };
  if (recordsAnalysed < 2 && dataQuality.limitations.length === 0) {
    dataQuality.limitations.push('Fewer than 2 daily sleep records in this window; pattern insights remain preliminary.');
  }

  const psRaw = (raw.progressSummary && typeof raw.progressSummary === 'object' ? raw.progressSummary : {}) as Record<string, unknown>;
  const progressSummary: AdaptiveReviewProgressSummary = {
    improvements: sanitizeStringArray(psRaw.improvements, 8, 260),
    unchangedAreas: sanitizeStringArray(psRaw.unchangedAreas, 8, 260),
    areasNeedingAttention: sanitizeStringArray(psRaw.areasNeedingAttention, 8, 260),
  };

  const prevListRaw = Array.isArray(raw.previousRecommendationsReview) ? raw.previousRecommendationsReview : [];
  const previousRecommendationsReview: PreviousRecommendationReviewItem[] = [];
  for (const item of prevListRaw.slice(0, 10)) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;
    const recommendation = sanitizePromptText(obj.recommendation, 260);
    if (!recommendation) continue;
    const rawStatus = typeof obj.implementationStatus === 'string' ? obj.implementationStatus.trim() : 'unknown';
    const implementationStatus =
      rawStatus === 'unknown' || ALLOWED_RECOMMENDATION_STATUSES.includes(rawStatus as RecommendationStatus)
        ? (rawStatus as RecommendationStatus | 'unknown')
        : 'unknown';
    const suggestedAction = ALLOWED_COACH_ACTIONS.includes(obj.suggestedAction as AdaptiveCoachAction)
      ? (obj.suggestedAction as AdaptiveCoachAction)
      : 'continue';
    previousRecommendationsReview.push({
      ...(typeof obj.recommendationId === 'string' && sanitizePromptText(obj.recommendationId, 128)
        ? { recommendationId: sanitizePromptText(obj.recommendationId, 128) }
        : {}),
      recommendation,
      implementationStatus,
      reportedOutcome: sanitizePromptText(obj.reportedOutcome, 280) || 'No outcome recorded yet.',
      suggestedAction,
      rationale: sanitizePromptText(obj.rationale, 280) || 'Pending further parent observation.',
    });
  }

  const newRecsRaw = Array.isArray(raw.newRecommendations) ? raw.newRecommendations : [];
  const newRecommendations: NewRecommendationItem[] = [];
  if (!preScreen.hasUrgentRedFlag) {
    for (const item of newRecsRaw.slice(0, 3)) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const obj = item as Record<string, unknown>;
      const title = sanitizePromptText(obj.title, 120);
      const description = sanitizePromptText(obj.description, 450);
      const reason = sanitizePromptText(obj.reason, 350);
      if (!title || !description) continue;
      const priority = ALLOWED_PRIORITIES.includes(obj.priority as RecommendationPriority)
        ? (obj.priority as RecommendationPriority)
        : 'normal';
      const dur = Number(obj.suggestedDurationDays);
      const suggestedDurationDays = Number.isFinite(dur) ? Math.min(14, Math.max(1, Math.round(dur))) : 4;
      const rawAdaptation = typeof obj.adaptationType === 'string' ? obj.adaptationType.trim() : '';
      const adaptationType = ALLOWED_ADAPTATION_TYPES.includes(rawAdaptation as RecommendationAdaptationType)
        ? (rawAdaptation as RecommendationAdaptationType)
        : 'new';
      const relatedHistoricalData = sanitizePromptText(obj.relatedHistoricalData, 240);
      const expectedObservation = sanitizePromptText(obj.expectedObservation, 240);
      newRecommendations.push({
        title,
        description,
        reason: reason || 'Supported by recorded child routine and recent daily logs.',
        priority,
        suggestedDurationDays,
        relatedObservation: sanitizePromptText(obj.relatedObservation, 240) || 'Recent sleep pattern records',
        adaptationType,
        ...(relatedHistoricalData ? { relatedHistoricalData } : {}),
        ...(expectedObservation ? { expectedObservation } : {}),
      });
    }
  }

  const actionPlanRaw = Array.isArray(raw.parentActionPlan) ? raw.parentActionPlan : [];
  const parentActionPlan: ParentActionPlanStep[] = [];
  if (!preScreen.hasUrgentRedFlag) {
    for (const step of actionPlanRaw.slice(0, 7)) {
      if (!step || typeof step !== 'object' || Array.isArray(step)) continue;
      const obj = step as Record<string, unknown>;
      const action = sanitizePromptText(obj.action, 260);
      if (!action) continue;
      const dayNum = Number(obj.day);
      parentActionPlan.push({
        day: Number.isFinite(dayNum) ? Math.min(14, Math.max(1, Math.round(dayNum))) : parentActionPlan.length + 1,
        action,
      });
    }
  }

  const followUpQuestions = sanitizeStringArray(raw.followUpQuestions, 5, 220);
  const whatToRecordNext = sanitizeStringArray(raw.whatToRecordNext, 6, 220);
  if (whatToRecordNext.length === 0) {
    whatToRecordNext.push(
      'Log bedtime, morning wake time, and approximate night-waking count for the next 3–5 days.'
    );
  }

  const aiSafetyRaw = Array.isArray(raw.safetyFlags) ? raw.safetyFlags : [];
  const safetyFlags: SafetyFlagItem[] = [...preScreen.safetyFlags];
  for (const flag of aiSafetyRaw.slice(0, 6)) {
    if (typeof flag === 'string') {
      const msg = sanitizePromptText(flag, 300);
      if (msg) {
        safetyFlags.push({
          severity: 'pediatrician_consult',
          message: msg,
          source: 'ai_assessment',
        });
      }
    } else if (flag && typeof flag === 'object' && !Array.isArray(flag)) {
      const f = flag as Record<string, unknown>;
      const msg = sanitizePromptText(f.message, 300);
      if (!msg) continue;
      const sev =
        f.severity === 'urgent_medical' ||
        f.severity === 'pediatrician_consult' ||
        f.severity === 'guidance_caution'
          ? f.severity
          : 'pediatrician_consult';
      safetyFlags.push({
        severity: sev,
        message: msg,
        source: 'ai_assessment',
      });
    }
  }

  const nextReviewSuggested =
    sanitizePromptText(raw.nextReviewSuggested, 200) ||
    'Revisit after recording 3–5 additional nights of observations.';

  const assembled: AdaptiveSleepReviewOutput = {
    schemaVersion: 1,
    coachMode,
    childContextSummary,
    analysisPeriod,
    dataQuality,
    progressSummary,
    previousRecommendationsReview,
    newRecommendations,
    parentActionPlan,
    followUpQuestions,
    whatToRecordNext,
    safetyFlags,
    nextReviewSuggested,
  };

  // Deterministic post-generation safety scan across ALL text fields (both primary and fallback models)
  const serializedText = JSON.stringify(assembled);
  const unsafeCode = containsUnsafeSleepAdvice(serializedText);
  if (unsafeCode) {
    return {
      ok: false,
      error: `AI response failed pediatric safety validation (${unsafeCode}).`,
    };
  }

  return { ok: true, data: assembled };
}

export function buildMedicalEscalationReview(
  toddlerName: string,
  recordsAnalysed: number,
  preScreen: MedicalPreScreenResult
): AdaptiveSleepReviewOutput {
  return {
    schemaVersion: 1,
    coachMode: 'escalate',
    childContextSummary: `${toddlerName}'s recent notes include potential medical warning signs. Routine behavioural sleep coaching recommendations have been paused so you can prioritise medical guidance first.`,
    analysisPeriod: 'last_7_days',
    dataQuality: {
      recordsAnalysed,
      sufficientData: recordsAnalysed >= 2,
      limitations: [
        'Sleep-training adjustments are withheld while health or breathing warning signs are present.',
      ],
    },
    progressSummary: {
      improvements: [],
      unchangedAreas: [],
      areasNeedingAttention: preScreen.matchedSignals,
    },
    previousRecommendationsReview: [],
    newRecommendations: [],
    parentActionPlan: [],
    followUpQuestions: [
      'Have you shared these breathing, fever, pain, or lethargy symptoms with your pediatrician or urgent care team?',
    ],
    whatToRecordNext: [
      'Focus on comfort, safety, and tracking any symptoms or timing details requested by your child’s doctor.',
    ],
    safetyFlags: preScreen.safetyFlags,
    nextReviewSuggested:
      'Resume sleep routine coaching only after a qualified clinician confirms it is safe to do so.',
  };
}
