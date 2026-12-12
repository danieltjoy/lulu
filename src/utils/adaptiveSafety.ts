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
    regex: /\b(stop(?:s|ped|ping)?\s+(?:taking\s+breaths?|breathing)|breath(?:ing)?\s+pauses?|paus(?:e|es|ed|ing)\s+(?:(?:in|between)\s+)?(?:(?:his|her|their)\s+)?breath(?:s|ing)?|not\s+breathing\s+for\s+(?:a\s+(?:short\s+)?(?:period|time|moment|while)|(?:\d+|several|a\s+few|some|many)\s*(?:seconds?|secs?|minutes?|mins?))|hold(?:s|ing)?\s+(?:(?:his|her|their)\s+)?breath\s+until\b|apnea|apnoea|chok(?:e|ing)\s+for\s+air|long\s+gaps?\s+between\s+breaths?)\b/i,
  },
  {
    label: 'Difficulty breathing, chest retractions, or gasping for air',
    regex: /\b(trouble\s+breathing|difficult(?:y)?\s+breathing|labou?red\s+breathing|(?:rapid|fast)\s+breathing|short(?:ness)?\s+of\s+breath|stridor|head\s+bobbing|grunting\s+(?:(?:when|while|during|to)\s+breath(?:e|ing)|(?:with\s+)?(?:every|each)\s+breath)|gasp(?:ed|s|ing)?\s+(?:for\s+(?:air|breath)|(?:during|in)\s+(?:(?:his|her|their)\s+)?sleep|at\s+night|awake)|waking\s+up\s+gasp(?:ed|ing)?|struggl(?:e|ing)\s+to\s+breathe|working\s+hard\s+to\s+breathe|can'?t\s+catch\s+(?:his|her|their)\s+breath|retractions?|(?:ribs?|chest|skin|neck|belly|stomach)\s+(?:is\s+|are\s+|was\s+|were\s+|kept\s+|started\s+|being\s+)?(?:suck(?:ing|ed)|pull(?:ing|ed)|draw(?:ing|n)|sink(?:ing|s))\s+in|(?:suck(?:ing|ed)|pull(?:ing|ed))\s+in\s+(?:under|around|between|during)\s+(?:[\w]+\s+){0,3}(?:ribs?|chest|breath(?:ing)?)|flaring\s+nostrils?)\b/i,
  },
  {
    label: 'Blue, grey, dusky, or severely pale lip/skin discolouration',
    regex: /\b(blue\s+lips?|purple\s+lips?|grey\s+lips?|gray\s+lips?|cyanosis|turn(?:ed|ing)\s+blue|dusky\s+(?:around\s+(?:the\s+)?)?lips?|(?:bluish|blue|purple|grey(?:ish)?|gray(?:ish)?|dusky)\s+(?:around\s+(?:(?:his|her|their|the)\s+)?)?(?:mouth|lips?|tongue|face|(?:finger)?nails?|nail\s*beds?)|(?:grey(?:ish)?|gray(?:ish)?)\s+(?:colou?r|tint|tone|skin|lips?|face)|(?:lips?|face|skin|tongue|mouth|(?:finger)?nails?|nail\s*beds?|colou?r)\s+(?:is\s+|was\s+|looks?\s+|looked\s+|looking\s+|turn(?:ed|ing)\s+)?(?:bluish|blue|purple|grey(?:ish)?|gray(?:ish)?|dusky|ashy|very\s+pale)|pale\s+and\s+(?:clammy|mottled|lethargic)|mottled\s+skin)\b/i,
  },
  {
    label: 'Unusual difficulty waking, limpness, or severe lethargy',
    regex: /\b((?:hard|difficult|trouble)\s+(?:to\s+)?(?:wake|waking|arouse)(?:\s+up)?|cannot\s+wake|(?:won'?t|wouldn'?t|could\s+not|can'?t)\s+wake\s+up|unresponsive|(?:won'?t|will\s+not|wouldn'?t|did(?:n'?t|\s+not)|does(?:n'?t|\s+not)|not)\s+respond(?:ing)?|(?:severe|extreme|very|so)\s+letharg(?:y|ic)|listless|unusually\s+(?:drowsy|lethargic|limp)|(?:floppy|limp)\s+(?:(?:and|or)\s+(?:sleepy|not\s+responding|unresponsive|hard\s+to\s+wake|weak)|like\s+a\s+ragdoll|all\s+over)|barely\s+(?:awake|waking\s+up|responding|conscious))\b/i,
  },
  {
    label: 'Suspected seizure or convulsion',
    regex: /\b(seizures?|convulsions?|febrile\s+fits?)\b/i,
  },
];

const CONSULT_MEDICAL_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  {
    label: 'Habitual loud snoring, mouth breathing, or noisy sleep breathing',
    regex: /\b((?:loud(?:ly)?|heavy|habitual)\s+snor(?:e|es|ing)|snor(?:e|es|ing)\s+(?:loudly|heavily|every\s+night|all\s+night|constantly)|snort(?:s|ing)?\s+(?:during|in)\s+sleep|chok(?:e|es|ing)\s+(?:during|in|while)\s+sleep(?:ing)?|mouth\s+breath(?:ing|es|er)\s+(?:all\s+night|every\s+night|constantly)|noisy\s+breathing\s+(?:every|all)\s+night)\b/i,
  },
  {
    label: 'Persistent pain, ear tugging, dehydration signs, or recurrent fever/vomiting',
    regex: /\b(persistent\s+(?:pain|fever|vomit(?:ing)?)|high\s+(?:fever|temperature)|fever\s+(?:for|over|lasting)\s+\d+\s+days?|(?:fever|temp(?:erature)?)\s*(?:of|at|around|above|over|:)?\s*(?:10[2-6](?:\.\d+)?(?:\s*°?\s*f)?|(?:39\.[1-9]|4[0-2](?:\.\d+)?)\s*°?\s*c?)|(?:10[3-6](?:\.\d+)?\s*°?\s*f|(?:39\.[5-9]|4[0-2](?:\.\d+)?)\s*°?\s*c)|repeatedly\s+vomit(?:ing)?|(?:throw(?:ing)?\s+up|vomit(?:ing|ed)?)\s+(?:all\s+night|repeatedly|frequently|multiple\s+times)|coughing\s+(?:until|till|so\s+hard(?:\s+(?:that|he|she|they|the\s+child|toddler))?)\s+(?:(?:he|she|they|the\s+child|toddler)\s+)?(?:vomit(?:s|ing)?|throw(?:s|ing)?\s+up)|refus(?:e|es|ing)\s+(?:all\s+)?(?:fluids?|liquids?|drinks?)|(?:won'?t|will\s+not|refuses?\s+to)\s+drink(?:\s+anything|\s+fluids?|\s+water)?|(?:dry\s+diapers?|no\s+wet\s+diapers?|fewer\s+wet\s+diapers?)|ear\s+infections?|(?:screaming|crying)\s+in\s+pain|(?:pull(?:ing|ed)?|tug(?:ging|ged)?|rubbing)\s+(?:at\s+)?(?:his|her|their)?\s*ears?(?:\s+(?:with|and)\s+(?:fever|crying|pain))?|arching\s+(?:his|her|their)?\s*back\s+and\s+(?:crying|screaming))\b/i,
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

const PRE_NEGATION_OR_RESOLVED_REGEX =
  /\b(?:no(?:\s+signs?\s+of|\s+evidence\s+of|\s+longer(?:\s+has|\s+have|\s+having|\s+present|\s+occurs?|\s+happening)?)?|not(?:\s+seeing(?:\s+any)?)?|never|without|none|zero|didn't(?:\s+see(?:\s+any)?)?|did\s+not(?:\s+see(?:\s+any)?)?|doesn't(?:\s+have|\s+show)?|does\s+not(?:\s+have|\s+show)?|don't(?:\s+see(?:\s+any)?)?|do\s+not(?:\s+see(?:\s+any)?)?|can(?:not|'t)\s+see(?:\s+any)?|denies|denied|ruled\s+out|rule\s+out|negative\s+for|clear(?:ed)?\s+of|free\s+of|absent|resolved|cleared\s+up|subsided)\b/i;

const POST_NEGATION_OR_RESOLVED_REGEX =
  /^\s*(?:,\s*)?(?:(?:was|were|is|are|has\s+been|have\s+been|had)\s+)?(?:ruled\s+out|negative|absent|resolved|cleared\s+up|subsided|not\s+(?:present|seen|observed|heard|found)|no\s+longer\s+present)\b/i;

const TRAILING_RESOLUTION_MODIFIER_CLAUSE_REGEX =
  /^(?:(?:now|since|fully|completely|all)\s+|which\s+(?:has\s+|have\s+)?)*(?:resolved|cleared\s+up|subsided|ruled\s+out)(?:\s+(?:after|with|since|by|on|in|for|now|last|\d)|$)/i;

function splitIntoScreenedClauses(text: string): string[] {
  const sentences = text
    .replace(/[’‘]/g, "'")
    .split(/(?:(?<!\d)\.(?!\d)|[!?\n;|]+)/)
    .map((s) => s.trim())
    .filter(Boolean);

  const clauses: string[] = [];
  for (const sentence of sentences) {
    const parts = sentence
      .split(/(?:,\s*(?:and|but)\b|\s+(?:but|however|though|although|yet|whereas|except)\b|,)/i)
      .map((c) => c.trim())
      .filter(Boolean);

    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      const next = parts[i + 1];
      if (next && TRAILING_RESOLUTION_MODIFIER_CLAUSE_REGEX.test(next)) {
        // Attach a trailing comma-separated resolution modifier ("..., resolved after antibiotics") back to its clause.
        clauses.push(`${part}, ${next}`);
        i++;
      } else {
        clauses.push(part);
      }
    }
  }
  return clauses;
}

function isMatchNegatedOrResolved(clause: string, matchStart: number, matchLength: number): boolean {
  const before = clause.slice(0, matchStart);
  // Scope `localBefore` to the nearest `and` / `plus` so a prior "No fever and ..." cannot negate a positive symptom after "and".
  // Intentionally keep `or` / `nor` inside `localBefore` so phrases like "Didn't see any blue lips or retractions" remain negated.
  const localBefore = before.split(/\b(?:and|plus)\b/i).pop() || '';
  if (PRE_NEGATION_OR_RESOLVED_REGEX.test(localBefore)) {
    return true;
  }

  const after = clause.slice(matchStart + matchLength);
  const localAfter = after.split(/\b(?:and|or)\b/i)[0] || '';
  if (POST_NEGATION_OR_RESOLVED_REGEX.test(localAfter)) {
    return true;
  }

  return false;
}

function hasPositiveUnnegatedMatch(clauses: string[], regex: RegExp): boolean {
  const globalRegex = new RegExp(
    regex.source,
    regex.flags.includes('g') ? regex.flags : `${regex.flags}g`
  );
  for (const clause of clauses) {
    globalRegex.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = globalRegex.exec(clause)) !== null) {
      if (!isMatchNegatedOrResolved(clause, match.index, match[0].length)) {
        return true;
      }
    }
  }
  return false;
}

export function screenInputForMedicalRedFlags(texts: Array<string | undefined | null>): MedicalPreScreenResult {
  const clauses = texts
    .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
    .flatMap((t) => splitIntoScreenedClauses(t));

  const matchedSignals: string[] = [];
  const safetyFlags: SafetyFlagItem[] = [];
  let hasUrgentRedFlag = false;
  let hasNonUrgentMedicalConcern = false;

  for (const rule of URGENT_MEDICAL_PATTERNS) {
    if (hasPositiveUnnegatedMatch(clauses, rule.regex)) {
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
    if (hasPositiveUnnegatedMatch(clauses, rule.regex)) {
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

const SAFETY_SEVERITY_RANK: Record<SafetyFlagItem['severity'], number> = {
  urgent_medical: 3,
  pediatrician_consult: 2,
  guidance_caution: 1,
};

function deduplicateSafetyFlags(flags: SafetyFlagItem[], maxItems = 12): SafetyFlagItem[] {
  const deduped: SafetyFlagItem[] = [];
  const indexByKey = new Map<string, number>();

  for (const flag of flags) {
    const cleanMessage = sanitizePromptText(flag.message, 300);
    if (!cleanMessage) continue;
    const normalizedKey = cleanMessage
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!normalizedKey) continue;

    const existingIdx = indexByKey.get(normalizedKey);
    if (existingIdx === undefined) {
      indexByKey.set(normalizedKey, deduped.length);
      deduped.push({
        severity: flag.severity,
        message: cleanMessage,
        source: flag.source,
      });
    } else {
      const existing = deduped[existingIdx];
      if (SAFETY_SEVERITY_RANK[flag.severity] > SAFETY_SEVERITY_RANK[existing.severity]) {
        deduped[existingIdx] = {
          ...existing,
          severity: flag.severity,
        };
      }
    }

    if (deduped.length >= maxItems) break;
  }

  return deduped;
}

export interface BackendDataQualityContext {
  sufficientData?: boolean;
  limitations?: string[];
}

function deduplicateLimitations(items: string[], maxItems = 8): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const rawItem of items) {
    const clean = sanitizePromptText(rawItem, 220);
    if (!clean) continue;
    const key = clean
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= maxItems) break;
  }
  return out;
}

export function validateAndSanitizeAdaptiveReviewJson(
  rawInput: unknown,
  recordsAnalysed: number,
  preScreen: MedicalPreScreenResult,
  backendDataQuality?: BackendDataQualityContext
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

  const aiSafetyRaw = Array.isArray(raw.safetyFlags) ? raw.safetyFlags : [];
  const aiSafetyFlags: SafetyFlagItem[] = [];
  for (const flag of aiSafetyRaw.slice(0, 6)) {
    if (typeof flag === 'string') {
      const msg = sanitizePromptText(flag, 300);
      if (msg) {
        aiSafetyFlags.push({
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
      aiSafetyFlags.push({
        severity: sev,
        message: msg,
        source: 'ai_assessment',
      });
    }
  }

  const safetyFlags = deduplicateSafetyFlags([...preScreen.safetyFlags, ...aiSafetyFlags]);
  const hasAiUrgentFlag = aiSafetyFlags.some((f) => f.severity === 'urgent_medical');
  const shouldEscalate =
    preScreen.hasUrgentRedFlag || hasAiUrgentFlag || raw.coachMode === 'escalate';

  if (shouldEscalate && safetyFlags.length === 0) {
    safetyFlags.push({
      severity: 'pediatrician_consult',
      message:
        'Routine sleep coaching adjustments have been paused for clinical review. Please consult your pediatrician before resuming sleep training.',
      source: 'safety_validator',
    });
  }

  const backendSufficient =
    recordsAnalysed < 2
      ? false
      : backendDataQuality?.sufficientData !== undefined
        ? Boolean(backendDataQuality.sufficientData)
        : true;

  const coachMode: AdaptiveCoachAction = shouldEscalate
    ? 'escalate'
    : ALLOWED_COACH_ACTIONS.includes(raw.coachMode as AdaptiveCoachAction)
      ? (raw.coachMode as AdaptiveCoachAction)
      : !backendSufficient
        ? 'reassess'
        : 'adjust';

  const dqRaw = (raw.dataQuality && typeof raw.dataQuality === 'object' ? raw.dataQuality : {}) as Record<string, unknown>;
  const aiLimitations = sanitizeStringArray(dqRaw.limitations, 8, 220);
  const backendLimitations = sanitizeStringArray(backendDataQuality?.limitations, 8, 220);

  const deterministicLimitations: string[] = [...backendLimitations];
  if (!backendSufficient && deterministicLimitations.length === 0) {
    deterministicLimitations.push(
      recordsAnalysed < 2
        ? 'Fewer than 2 daily sleep records in this window; pattern insights remain preliminary.'
        : 'Insufficient measurable sleep metrics in this window; pattern insights remain preliminary.'
    );
  }
  if (
    shouldEscalate &&
    ![...deterministicLimitations, ...aiLimitations].some((l) =>
      /withheld|paused|medical|clinician|pediatrician/i.test(l)
    )
  ) {
    deterministicLimitations.unshift(
      'Sleep-training adjustments are withheld while potential medical warning signs are reviewed.'
    );
  }

  const mergedLimitations = deduplicateLimitations(
    [...deterministicLimitations, ...aiLimitations],
    8
  );
  if (!backendSufficient && mergedLimitations.length === 0) {
    mergedLimitations.push(
      'Insufficient measurable sleep data in this window; pattern insights remain preliminary.'
    );
  }

  const dataQuality: AdaptiveReviewDataQuality = {
    recordsAnalysed,
    sufficientData: !backendSufficient
      ? false
      : typeof dqRaw.sufficientData === 'boolean'
        ? dqRaw.sufficientData
        : true,
    limitations: mergedLimitations,
  };

  const psRaw = (raw.progressSummary && typeof raw.progressSummary === 'object' ? raw.progressSummary : {}) as Record<string, unknown>;
  const progressSummary: AdaptiveReviewProgressSummary = {
    improvements: sanitizeStringArray(psRaw.improvements, 8, 260),
    unchangedAreas: sanitizeStringArray(psRaw.unchangedAreas, 8, 260),
    areasNeedingAttention: sanitizeStringArray(psRaw.areasNeedingAttention, 8, 260),
  };

  const previousRecommendationsReview: PreviousRecommendationReviewItem[] = [];
  if (!shouldEscalate) {
    const prevListRaw = Array.isArray(raw.previousRecommendationsReview)
      ? raw.previousRecommendationsReview
      : [];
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
  }

  const newRecommendations: NewRecommendationItem[] = [];
  if (!shouldEscalate) {
    const newRecsRaw = Array.isArray(raw.newRecommendations) ? raw.newRecommendations : [];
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

  const parentActionPlan: ParentActionPlanStep[] = [];
  if (!shouldEscalate) {
    const actionPlanRaw = Array.isArray(raw.parentActionPlan) ? raw.parentActionPlan : [];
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
  preScreen: MedicalPreScreenResult,
  backendDataQuality?: BackendDataQualityContext
): AdaptiveSleepReviewOutput {
  const sufficientData =
    recordsAnalysed < 2
      ? false
      : backendDataQuality?.sufficientData !== undefined
        ? Boolean(backendDataQuality.sufficientData)
        : true;
  const limitations = deduplicateLimitations(
    [
      'Sleep-training adjustments are withheld while health or breathing warning signs are present.',
      ...(Array.isArray(backendDataQuality?.limitations) ? backendDataQuality.limitations : []),
    ],
    8
  );

  return {
    schemaVersion: 1,
    coachMode: 'escalate',
    childContextSummary: `${toddlerName}'s recent notes include potential medical warning signs. Routine behavioural sleep coaching recommendations have been paused so you can prioritise medical guidance first.`,
    analysisPeriod: 'last_7_days',
    dataQuality: {
      recordsAnalysed,
      sufficientData,
      limitations,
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
    safetyFlags: deduplicateSafetyFlags(preScreen.safetyFlags),
    nextReviewSuggested:
      'Resume sleep routine coaching only after a qualified clinician confirms it is safe to do so.',
  };
}
