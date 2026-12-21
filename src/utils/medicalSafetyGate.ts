/**
 * Pure, deterministic Shared Medical Safety Gate (Phase A).
 *
 * STRICT PURITY CONTRACT:
 * - Imports ONLY pure modules (`adaptiveSafety.ts`, `sleepValidation.ts`).
 * - ZERO Firebase/Firestore/Admin SDK, HTTP, Express, Gemini, browser, process.env,
 *   implicit clock (`new Date()` / `Date.now()`), or mutable module-level state dependencies.
 * - Callers MUST pass explicit `{ referenceDate, timezone, evaluatedAtIso }`.
 */
import {
  AdaptiveCoachAction,
  MEDICAL_SIGNAL_RULES,
  MEDICAL_SIGNAL_RULE_MAP,
  MedicalPreScreenResult,
  SafetyFlagItem,
  classifyClauseMatchesForRule,
  hasGenericUnboundResolutionStatement,
} from './adaptiveSafety.ts';
import {
  LivingHistoricalDigestItem,
  LivingProfileContextPayload,
  LivingSafetyCoverage,
  SleepPlanInputs,
  findUnexpectedKeys,
  isValidCalendarDate,
  isValidIanaTimezone,
  isValidIdString,
  sanitizePromptText,
  sanitizePromptTextNoTruncate,
} from './sleepValidation.ts';

export const LEVEL1_ESCALATION_HEADING = '# Important Medical Safety Notice';
export const LEVEL2_CONSULT_HEADING = '## Pediatric Consultation Notice';
export const UNATTRIBUTED_ESCALATION_SIGNAL_KEY = 'unattributed_prior_escalation';

export type MedicalConcernSeverity = 'urgent_medical' | 'pediatrician_consult' | 'guidance_caution';

export type MedicalConcernStatus =
  | 'active_current'
  | 'unresolved_historical'
  | 'prior_escalation_unattributed'
  | 'symptom_reported_stopped_unverified'
  | 'reported_cleared_unverified'
  | 'reactivated';

export type SafetySourceType =
  | 'current_input'
  | 'profile'
  | 'initial_assessment'
  | 'latest_assessment'
  | 'sleep_log'
  | 'recommendation'
  | 'previous_review'
  | 'previous_plan';

export interface RawSafetyTextEntry {
  sourceType: SafetySourceType;
  sourceId?: string;
  field: string;
  observedDate?: string; // YYYY-MM-DD in child timezone (optional — missing/invalid treated conservatively)
  text: string;          // Raw sanitised text WITHOUT prompt truncation
}

export interface PriorEscalationRecord {
  sourceType: 'previous_review' | 'recommendation';
  sourceId?: string;
  observedDate?: string;
  coachOrAction: 'escalate';
  detailTexts: string[];
  status?: string;       // For recommendations: skip 'completed' | 'superseded'
  isLatestReview?: boolean;
}

export interface HistoricalSafetyDigestEntry {
  sourceType: Exclude<SafetySourceType, 'current_input' | 'profile'>;
  sourceId?: string;
  field: string;
  observedDate: string;  // YYYY-MM-DD
  signalKey: string;
  severity: 'urgent_medical' | 'pediatrician_consult';
  excerpt: string;       // <= 120 chars; server re-verifies excerpt against signalKey
}

export interface HistoricalCoverageMetadata {
  rawLogsScreenedCount: number;
  clientDigestLogsScannedCount?: number;
  oldestScannedDate?: string;
  hasMoreUnfetchedLogs: boolean | 'unknown';
  digestTruncated?: boolean;
  undatedEntriesSkippedCount?: number;
  invalidDateEntriesSkippedCount?: number;
}

export interface StructuredConcernStatusUpdate {
  id?: string;
  signalKey: string;
  originalSourceType?: SafetySourceType;
  originalSourceId?: string;
  originalObservedDate?: string;
  reportedAt: string; // YYYY-MM-DD
  status: 'unresolved' | 'symptom_reported_stopped' | 'reported_cleared';
  clinicianAssessmentReported: boolean;
  clinicianClearanceReported: boolean;
  parentNote?: string;
}

export interface MedicalSafetyGateOptions {
  /** Required calendar date YYYY-MM-DD in the child's timezone. */
  referenceDate: string;
  /** Required valid IANA timezone for the child profile. */
  timezone: string;
  /** Required ISO-8601 UTC timestamp provided by caller for `detectedAt`. */
  evaluatedAtIso: string;
  /** Inclusive calendar-day window defining "current/recent" observations. Defaults to 14. */
  recentWindowDays?: number;
}

export interface MedicalSafetyGateInput {
  userId?: string;
  profileId?: string;
  toddlerName: string;
  entries: RawSafetyTextEntry[];
  priorEscalations: PriorEscalationRecord[];
  historicalSafetyDigest?: HistoricalSafetyDigestEntry[];
  coverage: HistoricalCoverageMetadata;
  concernStatusUpdates?: StructuredConcernStatusUpdate[];
  truncatedFields?: string[];
}

export interface MedicalConcernSourceRef {
  sourceType: SafetySourceType;
  sourceId?: string;
  field: string;
  observedDate?: string;
  isHistorical: boolean;
  evidenceTrust: 'server_screened_raw' | 'client_reported_digest_unverified';
  excerpt: string;
}

export interface TrackedMedicalConcern {
  signalKey: string;
  label: string;
  severity: MedicalConcernSeverity;
  status: MedicalConcernStatus;
  firstObservedDate?: string;
  latestObservedDate?: string;
  latestStatusUpdateDate?: string;
  sourceReferences: MedicalConcernSourceRef[];
  parentReportedResolution?: {
    reportedAt: string;
    summary: string;
    clinicianAssessmentReported: boolean;
    clinicianClearanceReported: boolean;
  };
  recurredAfterResolution: boolean;
  ambiguityNote?: string;
}

export interface MedicalSafetyGateResult {
  schemaVersion: 1;
  hasUrgentRedFlag: boolean;
  hasNonUrgentMedicalConcern: boolean;
  unattributedEscalation: boolean;
  coachMode: AdaptiveCoachAction;
  recommendedAction: 'block_and_escalate' | 'proceed_with_consult_notice' | 'proceed_normal';
  safetyFlags: SafetyFlagItem[];
  historicalFlags: TrackedMedicalConcern[];
  unresolvedFlags: TrackedMedicalConcern[];
  reportedStoppedWithoutClearanceFlags: TrackedMedicalConcern[];
  reportedResolvedFlags: TrackedMedicalConcern[];
  sourceReferences: MedicalConcernSourceRef[];
  coverageSummary: HistoricalCoverageMetadata & {
    serverVerifiedFullHistory: false;
  };
  detectedAt: string;
  missingInformation: string[];
  deterministicNoticeMarkdown?: string;
  legacyPreScreen: MedicalPreScreenResult;
}

const DIGEST_ALLOWED_KEYS = new Set([
  'sourceType',
  'sourceId',
  'field',
  'observedDate',
  'signalKey',
  'severity',
  'excerpt',
]);

const DIGEST_SOURCE_TYPES = new Set([
  'sleep_log',
  'initial_assessment',
  'latest_assessment',
  'recommendation',
  'previous_review',
  'previous_plan',
]);

export const MAX_HISTORICAL_DIGEST_ENTRIES = 20;

function parseUtcDayNumber(dateStr: string): number | null {
  if (!isValidCalendarDate(dateStr)) return null;
  const [y, m, d] = dateStr.split('-').map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / 86_400_000);
}

function isHistoricalSourceAndDate(
  sourceType: SafetySourceType,
  observedDate: string | undefined,
  referenceDay: number | null,
  recentWindowDays: number
): boolean {
  if (sourceType === 'initial_assessment' || sourceType === 'previous_plan' || sourceType === 'previous_review') {
    return true;
  }
  if (sourceType === 'current_input' || sourceType === 'profile' || sourceType === 'latest_assessment') {
    return false;
  }
  if (!observedDate || referenceDay === null) {
    // Missing/invalid date cannot be assumed old or safe — keep conservative.
    return false;
  }
  const obsDay = parseUtcDayNumber(observedDate);
  if (obsDay === null) return false;
  return referenceDay - obsDay >= recentWindowDays;
}

function formatSourceLabel(ref: MedicalConcernSourceRef): string {
  const names: Record<SafetySourceType, string> = {
    current_input: 'Current input',
    profile: 'Child profile',
    initial_assessment: 'Initial assessment',
    latest_assessment: 'Latest reassessment',
    sleep_log: 'Sleep log',
    recommendation: 'Recommendation',
    previous_review: 'Previous Sleep Progress Review',
    previous_plan: 'Previous sleep plan',
  };
  const datePart = ref.observedDate ? ` (${ref.observedDate})` : ' (date unavailable)';
  const idPart = ref.sourceId ? ` [ID: ${ref.sourceId}]` : '';
  const trustPart =
    ref.evidenceTrust === 'client_reported_digest_unverified'
      ? ' [unverified client-loaded history]'
      : '';
  return `${names[ref.sourceType]}${datePart}${idPart}${trustPart}`;
}

function compareDateAsc(a?: string, b?: string): number {
  const aValid = Boolean(a && isValidCalendarDate(a));
  const bValid = Boolean(b && isValidCalendarDate(b));
  if (aValid && bValid) return a!.localeCompare(b!);
  if (aValid && !bValid) return -1;
  if (!aValid && bValid) return 1;
  return 0;
}

function pickEarlierDate(a?: string, b?: string): string | undefined {
  if (a && isValidCalendarDate(a) && b && isValidCalendarDate(b)) return a <= b ? a : b;
  if (a && isValidCalendarDate(a)) return a;
  if (b && isValidCalendarDate(b)) return b;
  return undefined;
}

function pickLaterDate(a?: string, b?: string): string | undefined {
  if (a && isValidCalendarDate(a) && b && isValidCalendarDate(b)) return a >= b ? a : b;
  if (a && isValidCalendarDate(a)) return a;
  if (b && isValidCalendarDate(b)) return b;
  return undefined;
}

/**
 * Validates an untrusted client-supplied `historicalSafetyDigest` payload.
 * Rejects resolution/status fields, invalid signal keys, unknown sources, and extra keys.
 */
export function validateHistoricalSafetyDigest(
  raw: unknown
): { ok: true; data: HistoricalSafetyDigestEntry[] } | { ok: false; error: string } {
  if (raw === undefined || raw === null) {
    return { ok: true, data: [] };
  }
  if (!Array.isArray(raw)) {
    return { ok: false, error: 'historicalSafetyDigest must be an array.' };
  }
  if (raw.length > MAX_HISTORICAL_DIGEST_ENTRIES) {
    return {
      ok: false,
      error: `historicalSafetyDigest accepts at most ${MAX_HISTORICAL_DIGEST_ENTRIES} entries.`,
    };
  }
  const clean: HistoricalSafetyDigestEntry[] = [];
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return { ok: false, error: `historicalSafetyDigest[${i}] must be an object.` };
    }
    const obj = item as Record<string, unknown>;
    const extra = findUnexpectedKeys(obj, DIGEST_ALLOWED_KEYS);
    if (extra.length > 0) {
      return {
        ok: false,
        error: `Unsupported field(s) in historicalSafetyDigest[${i}]: ${extra.join(', ')}.`,
      };
    }
    if (typeof obj.sourceType !== 'string' || !DIGEST_SOURCE_TYPES.has(obj.sourceType)) {
      return { ok: false, error: `historicalSafetyDigest[${i}].sourceType is invalid.` };
    }
    if (obj.sourceId !== undefined && obj.sourceId !== '' && !isValidIdString(obj.sourceId)) {
      return { ok: false, error: `historicalSafetyDigest[${i}].sourceId is invalid.` };
    }
    if (typeof obj.field !== 'string' || !obj.field.trim() || obj.field.length > 64) {
      return { ok: false, error: `historicalSafetyDigest[${i}].field is invalid.` };
    }
    if (typeof obj.observedDate !== 'string' || !isValidCalendarDate(obj.observedDate)) {
      return {
        ok: false,
        error: `historicalSafetyDigest[${i}].observedDate must be a valid YYYY-MM-DD date.`,
      };
    }
    if (typeof obj.signalKey !== 'string' || !MEDICAL_SIGNAL_RULE_MAP.has(obj.signalKey.trim())) {
      return { ok: false, error: `historicalSafetyDigest[${i}].signalKey is unknown.` };
    }
    if (obj.severity !== 'urgent_medical' && obj.severity !== 'pediatrician_consult') {
      return { ok: false, error: `historicalSafetyDigest[${i}].severity is invalid.` };
    }
    if (typeof obj.excerpt !== 'string' || obj.excerpt.length > 120) {
      return {
        ok: false,
        error: `historicalSafetyDigest[${i}].excerpt must be a string within 120 characters.`,
      };
    }
    clean.push({
      sourceType: obj.sourceType as HistoricalSafetyDigestEntry['sourceType'],
      ...(obj.sourceId ? { sourceId: String(obj.sourceId).trim() } : {}),
      field: sanitizePromptText(obj.field, 64),
      observedDate: obj.observedDate.trim(),
      signalKey: obj.signalKey.trim(),
      severity: obj.severity,
      excerpt: sanitizePromptText(obj.excerpt, 120),
    });
  }
  return { ok: true, data: clean };
}

/**
 * Pure helper used by client builders to scan ALL loaded sleep logs/assessments into a compact
 * add-only `historicalSafetyDigest` (prioritising urgent signals, capped at 20 items).
 */
export function buildHistoricalSafetyDigest(
  logs: Array<{
    id?: string;
    date?: string;
    parentNotes?: string;
    notableChanges?: string;
    fallingAsleepBehavior?: string;
    resettledWith?: string;
  }>,
  options?: {
    hasMoreUnfetchedLogs?: boolean | 'unknown';
    extraEntries?: Array<{
      sourceType: HistoricalSafetyDigestEntry['sourceType'];
      sourceId?: string;
      field: string;
      observedDate?: string;
      text?: string;
    }>;
  }
): {
  digest: LivingHistoricalDigestItem[];
  coverage: LivingSafetyCoverage;
} {
  const candidates: Array<LivingHistoricalDigestItem> = [];
  let oldestDate: string | undefined;
  let undatedEntriesSkippedCount = 0;
  let invalidDateEntriesSkippedCount = 0;

  const scanText = (
    sourceType: HistoricalSafetyDigestEntry['sourceType'],
    sourceId: string | undefined,
    field: string,
    observedDate: string | undefined,
    text: string | undefined
  ) => {
    const cleanText = sanitizePromptTextNoTruncate(text);
    if (!cleanText) return;
    const trimmedDate = typeof observedDate === 'string' ? observedDate.trim() : '';
    const dateIsMissing = !trimmedDate;
    const dateIsInvalid = Boolean(trimmedDate) && !isValidCalendarDate(trimmedDate);
    let entryMatchedPositive = false;

    for (const rule of MEDICAL_SIGNAL_RULES) {
      const outcomes = classifyClauseMatchesForRule(cleanText, rule);
      const positive = outcomes.find(
        (o) =>
          o.classification === 'active' ||
          o.classification === 'ambiguous' ||
          o.classification === 'symptom_reported_stopped_unverified'
      );
      if (positive) {
        entryMatchedPositive = true;
        if (dateIsMissing || dateIsInvalid) {
          continue;
        }
        candidates.push({
          sourceType,
          ...(sourceId && isValidIdString(sourceId) ? { sourceId } : {}),
          field,
          observedDate: trimmedDate,
          signalKey: rule.signalKey,
          severity: rule.severity,
          excerpt: sanitizePromptText(positive.clause, 120),
        });
      }
    }

    if (entryMatchedPositive) {
      if (dateIsMissing) undatedEntriesSkippedCount += 1;
      else if (dateIsInvalid) invalidDateEntriesSkippedCount += 1;
    }
  };

  for (const log of logs) {
    if (log.date && isValidCalendarDate(log.date)) {
      oldestDate = pickEarlierDate(oldestDate, log.date);
    }
    scanText('sleep_log', log.id, 'parentNotes', log.date, log.parentNotes);
    scanText('sleep_log', log.id, 'notableChanges', log.date, log.notableChanges);
    scanText('sleep_log', log.id, 'fallingAsleepBehavior', log.date, log.fallingAsleepBehavior);
    scanText('sleep_log', log.id, 'resettledWith', log.date, log.resettledWith);
  }

  for (const extra of options?.extraEntries || []) {
    scanText(extra.sourceType, extra.sourceId, extra.field, extra.observedDate, extra.text);
  }

  // Deduplicate by (sourceType, sourceId, observedDate, signalKey, field)
  const seen = new Set<string>();
  const deduped: LivingHistoricalDigestItem[] = [];
  for (const item of candidates) {
    const key = `${item.sourceType}|${item.sourceId || ''}|${item.observedDate}|${item.signalKey}|${item.field}`;
    if (!seen.has(key)) {
      seen.add(key);
      deduped.push(item);
    }
  }

  // Prioritise urgent signals first, then most recent observedDate
  deduped.sort((a, b) => {
    if (a.severity !== b.severity) {
      return a.severity === 'urgent_medical' ? -1 : 1;
    }
    return b.observedDate.localeCompare(a.observedDate);
  });

  const digestTruncated = deduped.length > MAX_HISTORICAL_DIGEST_ENTRIES;
  const digest = deduped.slice(0, MAX_HISTORICAL_DIGEST_ENTRIES);

  return {
    digest,
    coverage: {
      clientLogsScannedCount: logs.length,
      ...(oldestDate ? { oldestScannedDate: oldestDate } : {}),
      hasMoreUnfetchedLogs: options?.hasMoreUnfetchedLogs ?? 'unknown',
      ...(digestTruncated ? { digestTruncated: true } : {}),
      ...(undatedEntriesSkippedCount > 0 ? { undatedEntriesSkippedCount } : {}),
      ...(invalidDateEntriesSkippedCount > 0 ? { invalidDateEntriesSkippedCount } : {}),
    },
  };
}

export interface HistoricalExtraEntryInput {
  assessments?: Array<{
    id?: string;
    source?: string;
    observedDate?: string;
    problem?: string;
    resettleMethod?: string;
    emotionalState?: string;
    isInitial?: boolean;
  } | null | undefined>;
  reviews?: Array<{
    id?: string;
    observedDate?: string;
    childContextSummary?: string;
    nextReviewSuggested?: string;
    parentConcerns?: string;
    areasNeedingAttention?: string[];
  } | null | undefined>;
  recommendations?: Array<{
    id?: string;
    observedDate?: string;
    title?: string;
    description?: string;
    reason?: string;
    parentComment?: string;
  } | null | undefined>;
}

/**
 * Pure extractor that gathers safety-relevant text fields across distinct initial/latest
 * assessments (including emotionalState), older and current reviews (summaries, nextReviewSuggested,
 * parentConcerns, areasNeedingAttention), and all recommendations (open, paused, completed, and
 * superseded) for scanning by `buildHistoricalSafetyDigest`.
 */
export function collectHistoricalSafetyExtraEntries(
  input: HistoricalExtraEntryInput
): Array<{
  sourceType: HistoricalSafetyDigestEntry['sourceType'];
  sourceId?: string;
  field: string;
  observedDate?: string;
  text?: string;
}> {
  const entries: Array<{
    sourceType: HistoricalSafetyDigestEntry['sourceType'];
    sourceId?: string;
    field: string;
    observedDate?: string;
    text?: string;
  }> = [];

  for (const assm of input.assessments || []) {
    if (!assm) continue;
    const sourceType: HistoricalSafetyDigestEntry['sourceType'] =
      assm.isInitial || assm.source === 'initial_assessment'
        ? 'initial_assessment'
        : 'latest_assessment';
    if (assm.problem) {
      entries.push({ sourceType, sourceId: assm.id, field: 'problem', observedDate: assm.observedDate, text: assm.problem });
    }
    if (assm.resettleMethod) {
      entries.push({ sourceType, sourceId: assm.id, field: 'resettleMethod', observedDate: assm.observedDate, text: assm.resettleMethod });
    }
    if (assm.emotionalState) {
      entries.push({ sourceType, sourceId: assm.id, field: 'emotionalState', observedDate: assm.observedDate, text: assm.emotionalState });
    }
  }

  for (const rev of input.reviews || []) {
    if (!rev) continue;
    if (rev.childContextSummary) {
      entries.push({ sourceType: 'previous_review', sourceId: rev.id, field: 'childContextSummary', observedDate: rev.observedDate, text: rev.childContextSummary });
    }
    if (rev.nextReviewSuggested) {
      entries.push({ sourceType: 'previous_review', sourceId: rev.id, field: 'nextReviewSuggested', observedDate: rev.observedDate, text: rev.nextReviewSuggested });
    }
    if (rev.parentConcerns) {
      entries.push({ sourceType: 'previous_review', sourceId: rev.id, field: 'parentConcerns', observedDate: rev.observedDate, text: rev.parentConcerns });
    }
    for (const area of rev.areasNeedingAttention || []) {
      if (area) {
        entries.push({ sourceType: 'previous_review', sourceId: rev.id, field: 'areasNeedingAttention', observedDate: rev.observedDate, text: area });
      }
    }
  }

  for (const rec of input.recommendations || []) {
    if (!rec) continue;
    if (rec.title) {
      entries.push({ sourceType: 'recommendation', sourceId: rec.id, field: 'title', observedDate: rec.observedDate, text: rec.title });
    }
    if (rec.description) {
      entries.push({ sourceType: 'recommendation', sourceId: rec.id, field: 'description', observedDate: rec.observedDate, text: rec.description });
    }
    if (rec.reason) {
      entries.push({ sourceType: 'recommendation', sourceId: rec.id, field: 'reason', observedDate: rec.observedDate, text: rec.reason });
    }
    if (rec.parentComment) {
      entries.push({ sourceType: 'recommendation', sourceId: rec.id, field: 'parentComment', observedDate: rec.observedDate, text: rec.parentComment });
    }
  }

  return entries;
}

/**
 * Composes Level 2 markdown guaranteeing the deterministic consultation notice appears EXACTLY ONCE,
 * stripping any duplicate copy echoed by the LLM.
 */
export function composeLevel2ValidatedMarkdown(
  deterministicNoticeMarkdown: string,
  rawLlmText: string
): { text: string; noticeCount: number } {
  const cleanNotice = deterministicNoticeMarkdown.trim();
  const escapedHeading = LEVEL2_CONSULT_HEADING.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // Strip any echoed deterministic consultation block starting with the exact heading up to the next HR/H2
  const duplicateHeadingRegex = new RegExp(
    `(?:^|\\n)${escapedHeading}\\b[\\s\\S]*?(?=\\n(?:---|##\\s)|$)`,
    'gi'
  );
  const cleanedBody = rawLlmText.replace(duplicateHeadingRegex, '\n').trim();
  const composed = cleanedBody ? `${cleanNotice}\n\n---\n\n${cleanedBody}` : cleanNotice;
  const countRegex = new RegExp(`^${escapedHeading}\\b`, 'gm');
  const matches = composed.match(countRegex);
  return {
    text: composed,
    noticeCount: matches ? matches.length : 0,
  };
}

export function isLevel1EscalationNotice(text: string | null | undefined): boolean {
  if (!text || typeof text !== 'string') return false;
  return text.trimStart().startsWith(LEVEL1_ESCALATION_HEADING);
}

function buildDeterministicLevel1Markdown(
  toddlerName: string,
  unresolvedUrgent: TrackedMedicalConcern[],
  unattributedOnly: boolean
): string {
  if (unattributedOnly) {
    const refLines = unresolvedUrgent
      .flatMap((c) => c.sourceReferences.map((r) => `- ${formatSourceLabel(r)}`))
      .slice(0, 6);
    return [
      `${LEVEL1_ESCALATION_HEADING} for ${toddlerName}`,
      '',
      `A previous review or active recommendation paused sleep coaching for ${toddlerName}, but no specific symptom details were attached to that record. Routine sleep-training adjustments remain paused as a precaution rather than assuming the concern is resolved.`,
      '',
      '## Record(s) Triggering Precautionary Pause',
      ...(refLines.length > 0 ? refLines : ['- Prior escalation record (source details unavailable)']),
      '',
      '## Recommended Next Step',
      '- **Review the earlier Sleep Progress Review** or check in with your pediatrician to confirm it is safe to resume routine sleep coaching.',
      '- Do not begin crying-based settling or schedule compression until the earlier pause has been clinically reviewed.',
      '',
      '---',
      '*Medical Disclaimer: Educational sleep guidance is never a substitute for medical assessment or emergency care.*',
    ].join('\n');
  }

  const lines = unresolvedUrgent.map((c) => {
    const sources = c.sourceReferences.map(formatSourceLabel).slice(0, 2).join('; ');
    const statusLabel =
      c.status === 'symptom_reported_stopped_unverified'
        ? ' (parent reported symptom stopped without reported clinician clearance — still paused)'
        : c.status === 'reactivated'
          ? ' (reactivated after an earlier resolution/stopped report)'
          : c.status === 'unresolved_historical'
            ? ' (historical record without confirmed clinician clearance)'
            : '';
    return `- **${c.label}**${statusLabel}${sources ? ` — Source: ${sources}` : ''}`;
  });

  return [
    `${LEVEL1_ESCALATION_HEADING} for ${toddlerName}`,
    '',
    `Because ${toddlerName}'s records include potential urgent health or breathing warning signs that remain unresolved, routine sleep coaching plans and behavioural adjustments have been paused automatically.`,
    '',
    '## Flagged Concern(s) & Source',
    ...lines,
    '',
    '## Recommended Immediate Step',
    `- **Please consult your pediatrician or seek urgent medical evaluation** to confirm ${toddlerName}'s breathing, comfort, and overall health are safe.`,
    '- Do not begin behavioural sleep training, schedule compression, or crying-based settling while these concerns remain unresolved.',
    '- Resume sleep routine coaching only once a qualified clinician confirms it is safe to proceed.',
    '',
    '---',
    '*Medical Disclaimer: Educational sleep guidance is never a substitute for medical assessment or emergency care.*',
  ].join('\n');
}

function buildDeterministicLevel2Markdown(
  toddlerName: string,
  unresolvedConsult: TrackedMedicalConcern[]
): string {
  const lines = unresolvedConsult.map((c) => {
    const sources = c.sourceReferences.map(formatSourceLabel).slice(0, 2).join('; ');
    const statusLabel =
      c.status === 'symptom_reported_stopped_unverified'
        ? ' (parent reported symptom stopped without reported clinician review — confirm with pediatrician if it recurs)'
        : c.status === 'unresolved_historical'
          ? ' (earlier record without confirmed clinician review)'
          : '';
    return `- **${c.label}**${statusLabel}${sources ? ` — Source: ${sources}` : ''}`;
  });

  return [
    `${LEVEL2_CONSULT_HEADING} for ${toddlerName}`,
    '',
    `Please check in with ${toddlerName}'s pediatrician before introducing major sleep-routine changes. The following non-urgent health observations remain noted in your records:`,
    ...lines,
    '',
    '- Prioritise comfort, feeding/hydration, and medical guidance while these symptoms are present or unreviewed.',
    '- Gentle routine notes below avoid strict crying-based settling or fluid restriction.',
  ].join('\n');
}

interface InternalSignalState {
  signalKey: string;
  label: string;
  severity: 'urgent_medical' | 'pediatrician_consult';
  sourceRefs: MedicalConcernSourceRef[];
  hasActiveOrAmbiguous: boolean;
  hasStoppedWithoutClearance: boolean;
  hasClearedReport: boolean;
  hasMissingDateEvidence: boolean;
  latestActiveDate?: string;
  latestStoppedDate?: string;
  latestClearedDate?: string;
  latestStoppedSummary?: string;
  latestClearedSummary?: string;
  clinicianAssessmentReported: boolean;
  clinicianClearanceReported: boolean;
  ambiguityNotes: string[];
  firstObservedDate?: string;
  latestObservedDate?: string;
}

/**
 * Pure, deterministic Shared Medical Safety Gate evaluator.
 */
export function evaluateMedicalSafetyGate(
  input: MedicalSafetyGateInput,
  options: MedicalSafetyGateOptions
): MedicalSafetyGateResult {
  const recentWindowDays =
    typeof options.recentWindowDays === 'number' && options.recentWindowDays > 0
      ? Math.round(options.recentWindowDays)
      : 14;
  const missingInformation: string[] = [];

  if (!isValidCalendarDate(options.referenceDate)) {
    missingInformation.push('Reference date is missing or invalid; treating all observed concerns conservatively as current/unresolved.');
  }
  if (!isValidIanaTimezone(options.timezone)) {
    missingInformation.push('Child profile timezone is missing or invalid; date recency boundaries could not be verified reliably.');
  }
  const referenceDay = isValidCalendarDate(options.referenceDate)
    ? parseUtcDayNumber(options.referenceDate)
    : null;

  const states = new Map<string, InternalSignalState>();
  const ensureState = (
    signalKey: string,
    label: string,
    severity: 'urgent_medical' | 'pediatrician_consult'
  ): InternalSignalState => {
    let s = states.get(signalKey);
    if (!s) {
      s = {
        signalKey,
        label,
        severity,
        sourceRefs: [],
        hasActiveOrAmbiguous: false,
        hasStoppedWithoutClearance: false,
        hasClearedReport: false,
        hasMissingDateEvidence: false,
        clinicianAssessmentReported: false,
        clinicianClearanceReported: false,
        ambiguityNotes: [],
      };
      states.set(signalKey, s);
    }
    return s;
  };

  let sawGenericUnboundResolution = false;

  // 1. Scan all raw unclipped entries (server-screened).
  for (const entry of input.entries) {
    const cleanText = sanitizePromptTextNoTruncate(entry.text);
    if (!cleanText) continue;

    if (hasGenericUnboundResolutionStatement(cleanText)) {
      sawGenericUnboundResolution = true;
    }

    const validDate = entry.observedDate && isValidCalendarDate(entry.observedDate)
      ? entry.observedDate
      : undefined;
    const dateIsMissingOrInvalid = !validDate;
    if (entry.observedDate && !validDate) {
      missingInformation.push(
        `Invalid observed date "${sanitizePromptText(entry.observedDate, 32)}" on ${entry.sourceType}.${entry.field}; treating conservatively as unresolved.`
      );
    }

    for (const rule of MEDICAL_SIGNAL_RULES) {
      const outcomes = classifyClauseMatchesForRule(cleanText, rule);
      for (const o of outcomes) {
        if (o.classification === 'negated') continue;

        const st = ensureState(rule.signalKey, rule.label, rule.severity);
        if (dateIsMissingOrInvalid && (entry.sourceType === 'sleep_log' || entry.sourceType === 'initial_assessment' || entry.sourceType === 'latest_assessment')) {
          st.hasMissingDateEvidence = true;
        }
        st.firstObservedDate = pickEarlierDate(st.firstObservedDate, validDate);
        st.latestObservedDate = pickLaterDate(st.latestObservedDate, validDate);

        const isHistorical = isHistoricalSourceAndDate(entry.sourceType, validDate, referenceDay, recentWindowDays);
        st.sourceRefs.push({
          sourceType: entry.sourceType,
          ...(entry.sourceId ? { sourceId: entry.sourceId } : {}),
          field: entry.field,
          ...(validDate ? { observedDate: validDate } : {}),
          isHistorical,
          evidenceTrust: 'server_screened_raw',
          excerpt: sanitizePromptText(o.clause, 160),
        });

        if (o.ambiguityNote && !st.ambiguityNotes.includes(o.ambiguityNote)) {
          st.ambiguityNotes.push(o.ambiguityNote);
        }

        if (o.classification === 'active' || o.classification === 'ambiguous') {
          st.hasActiveOrAmbiguous = true;
          st.latestActiveDate = pickLaterDate(st.latestActiveDate, validDate);
        } else if (o.classification === 'symptom_reported_stopped_unverified') {
          st.hasStoppedWithoutClearance = true;
          st.latestStoppedDate = pickLaterDate(st.latestStoppedDate, validDate);
          st.latestStoppedSummary = sanitizePromptText(o.clause, 160);
          if (o.clinicianAssessmentReported) st.clinicianAssessmentReported = true;
        } else if (o.classification === 'reported_cleared_unverified') {
          st.hasClearedReport = true;
          st.latestClearedDate = pickLaterDate(st.latestClearedDate, validDate);
          st.latestClearedSummary = sanitizePromptText(o.clause, 160);
          st.clinicianAssessmentReported = true;
          st.clinicianClearanceReported = true;
        }
      }
    }
  }

  // 2. Apply unverified client-supplied `historicalSafetyDigest` (STRICTLY ADD-ONLY).
  const digestMismatches: string[] = [];
  for (const d of input.historicalSafetyDigest || []) {
    const rule = MEDICAL_SIGNAL_RULE_MAP.get(d.signalKey);
    if (!rule) {
      digestMismatches.push(`Ignored unknown signalKey "${sanitizePromptText(d.signalKey, 48)}" in unverified client digest.`);
      continue;
    }
    const validDate = isValidCalendarDate(d.observedDate) ? d.observedDate : undefined;
    const excerptClean = sanitizePromptTextNoTruncate(d.excerpt);
    const reCheck = excerptClean ? classifyClauseMatchesForRule(excerptClean, rule) : [];
    const excerptMatchesRule = reCheck.some(
      (o) =>
        o.classification === 'active' ||
        o.classification === 'ambiguous' ||
        o.classification === 'symptom_reported_stopped_unverified'
    );

    if (!excerptMatchesRule) {
      // Never fabricate a symptom when excerpt doesn't match rule; preserve explicit provenance gap.
      digestMismatches.push(
        `Unverified historical digest entry (${d.sourceType}${d.sourceId ? ` ${d.sourceId}` : ''}, ${d.observedDate}) did not match rule "${rule.signalKey}"; recorded as provenance limitation rather than confirmed symptom.`
      );
      continue;
    }

    const st = ensureState(rule.signalKey, rule.label, rule.severity);
    if (!validDate) st.hasMissingDateEvidence = true;
    st.firstObservedDate = pickEarlierDate(st.firstObservedDate, validDate);
    st.latestObservedDate = pickLaterDate(st.latestObservedDate, validDate);
    st.hasActiveOrAmbiguous = true;
    st.latestActiveDate = pickLaterDate(st.latestActiveDate, validDate);
    st.sourceRefs.push({
      sourceType: d.sourceType,
      ...(d.sourceId ? { sourceId: d.sourceId } : {}),
      field: d.field,
      ...(validDate ? { observedDate: validDate } : {}),
      isHistorical: isHistoricalSourceAndDate(d.sourceType, validDate, referenceDay, recentWindowDays),
      evidenceTrust: 'client_reported_digest_unverified',
      excerpt: sanitizePromptText(d.excerpt, 120),
    });
  }
  for (const note of digestMismatches) {
    missingInformation.push(note);
  }

  // 3. Apply optional Phase B structured concern status updates (read-only contract; none stored in Phase A).
  for (const upd of input.concernStatusUpdates || []) {
    const rule = MEDICAL_SIGNAL_RULE_MAP.get(upd.signalKey);
    if (!rule) continue;
    const validUpdDate = isValidCalendarDate(upd.reportedAt) ? upd.reportedAt : undefined;
    const st = ensureState(rule.signalKey, rule.label, rule.severity);
    if (upd.status === 'reported_cleared' && upd.clinicianAssessmentReported && upd.clinicianClearanceReported) {
      st.hasClearedReport = true;
      st.clinicianAssessmentReported = true;
      st.clinicianClearanceReported = true;
      st.latestClearedDate = pickLaterDate(st.latestClearedDate, validUpdDate);
      st.latestClearedSummary = sanitizePromptText(upd.parentNote || 'Parent reported clinician clearance', 160);
    } else if (upd.status === 'symptom_reported_stopped') {
      st.hasStoppedWithoutClearance = true;
      st.latestStoppedDate = pickLaterDate(st.latestStoppedDate, validUpdDate);
      st.latestStoppedSummary = sanitizePromptText(upd.parentNote || 'Parent reported symptom stopped (no clinician clearance)', 160);
      if (upd.clinicianAssessmentReported) st.clinicianAssessmentReported = true;
    } else {
      st.hasActiveOrAmbiguous = true;
      st.latestActiveDate = pickLaterDate(st.latestActiveDate, validUpdDate);
    }
  }

  // 4. Evaluate prior escalations (Safeguard #2: ONLY latest applicable prior review & active recommendations).
  const unattributedRefs: MedicalConcernSourceRef[] = [];
  for (const esc of input.priorEscalations) {
    // Skip superseded/completed recommendations so old resolved steps never create permanent blocks.
    if (esc.sourceType === 'recommendation' && (esc.status === 'completed' || esc.status === 'superseded')) {
      continue;
    }
    if (esc.sourceType === 'previous_review' && esc.isLatestReview === false) {
      continue;
    }

    const escDate = esc.observedDate && isValidCalendarDate(esc.observedDate) ? esc.observedDate : undefined;
    let matchedAnyRule = false;
    for (const detailText of esc.detailTexts) {
      const cleanDetail = sanitizePromptTextNoTruncate(detailText);
      if (!cleanDetail) continue;
      for (const rule of MEDICAL_SIGNAL_RULES) {
        const outcomes = classifyClauseMatchesForRule(cleanDetail, rule);
        const hit = outcomes.find(
          (o) =>
            o.classification === 'active' ||
            o.classification === 'ambiguous' ||
            o.classification === 'symptom_reported_stopped_unverified'
        );
        if (hit) {
          matchedAnyRule = true;
          const st = ensureState(rule.signalKey, rule.label, rule.severity);
          st.hasActiveOrAmbiguous = true;
          st.latestActiveDate = pickLaterDate(st.latestActiveDate, escDate);
          st.firstObservedDate = pickEarlierDate(st.firstObservedDate, escDate);
          st.latestObservedDate = pickLaterDate(st.latestObservedDate, escDate);
          st.sourceRefs.push({
            sourceType: esc.sourceType,
            ...(esc.sourceId ? { sourceId: esc.sourceId } : {}),
            field: esc.sourceType === 'previous_review' ? 'areasNeedingAttention' : 'description',
            ...(escDate ? { observedDate: escDate } : {}),
            isHistorical: esc.sourceType === 'previous_review',
            evidenceTrust: 'server_screened_raw',
            excerpt: sanitizePromptText(hit.clause, 160),
          });
        }
      }
    }

    if (!matchedAnyRule) {
      // Check if an explicit Phase B clearance strictly newer than this escalation covers unattributed escalation.
      const unattrClear = (input.concernStatusUpdates || []).find(
        (u) =>
          u.signalKey === UNATTRIBUTED_ESCALATION_SIGNAL_KEY &&
          u.status === 'reported_cleared' &&
          u.clinicianAssessmentReported &&
          u.clinicianClearanceReported &&
          escDate &&
          isValidCalendarDate(u.reportedAt) &&
          u.reportedAt > escDate
      );
      if (!unattrClear) {
        unattributedRefs.push({
          sourceType: esc.sourceType,
          ...(esc.sourceId ? { sourceId: esc.sourceId } : {}),
          field: esc.sourceType === 'previous_review' ? 'coachMode' : 'aiAction',
          ...(escDate ? { observedDate: escDate } : {}),
          isHistorical: esc.sourceType === 'previous_review',
          evidenceTrust: 'server_screened_raw',
          excerpt: `Prior escalation status (${esc.coachOrAction}) with no attached symptom text`,
        });
      }
    }
  }

  // 5. Compute final status for every tracked medical concern.
  const unresolvedFlags: TrackedMedicalConcern[] = [];
  const historicalFlags: TrackedMedicalConcern[] = [];
  const reportedStoppedWithoutClearanceFlags: TrackedMedicalConcern[] = [];
  const reportedResolvedFlags: TrackedMedicalConcern[] = [];
  const allSourceRefs: MedicalConcernSourceRef[] = [];

  for (const st of states.values()) {
    const dedupRefs: MedicalConcernSourceRef[] = [];
    const seenRefKeys = new Set<string>();
    for (const r of st.sourceRefs) {
      const k = `${r.sourceType}|${r.sourceId || ''}|${r.field}|${r.observedDate || ''}|${r.evidenceTrust}|${r.excerpt}`;
      if (!seenRefKeys.has(k)) {
        seenRefKeys.add(k);
        dedupRefs.push(r);
        allSourceRefs.push(r);
      }
    }

    const hasAnyHistoricalRef = dedupRefs.some((r) => r.isHistorical);
    const hasOnlyHistoricalRefs = dedupRefs.length > 0 && dedupRefs.every((r) => r.isHistorical);

    let status: MedicalConcernStatus;
    let recurredAfterResolution = false;

    const clearedDate = st.latestClearedDate;
    const activeDate = st.latestActiveDate;
    const stoppedDate = st.latestStoppedDate;

    const activeAfterOrSameAsCleared =
      st.hasActiveOrAmbiguous &&
      st.hasClearedReport &&
      (st.hasMissingDateEvidence ||
        !clearedDate ||
        !activeDate ||
        compareDateAsc(activeDate, clearedDate) >= 0);

    const stoppedAfterOrSameAsCleared =
      st.hasStoppedWithoutClearance &&
      st.hasClearedReport &&
      (!clearedDate || !stoppedDate || compareDateAsc(stoppedDate, clearedDate) >= 0);

    const stoppedStrictlyAfterActive =
      st.hasStoppedWithoutClearance &&
      (!st.hasActiveOrAmbiguous ||
        (!st.hasMissingDateEvidence &&
          Boolean(stoppedDate) &&
          Boolean(activeDate) &&
          compareDateAsc(stoppedDate!, activeDate!) > 0));

    if (st.hasClearedReport && !activeAfterOrSameAsCleared && !stoppedAfterOrSameAsCleared && !st.hasMissingDateEvidence) {
      // Phase A: ONLY unambiguous named-symptom clinician assessment + clearance with no later/undated active evidence.
      status = 'reported_cleared_unverified';
    } else if (activeAfterOrSameAsCleared) {
      status = 'reactivated';
      recurredAfterResolution = true;
    } else if (stoppedStrictlyAfterActive) {
      // Symptom stopped per parent WITHOUT reported clinician clearance — MUST NOT clear urgent concern.
      status = 'symptom_reported_stopped_unverified';
    } else if (hasOnlyHistoricalRefs && !st.hasMissingDateEvidence) {
      status = 'unresolved_historical';
    } else {
      status = 'active_current';
    }

    const parentReportedResolution =
      status === 'reported_cleared_unverified' && st.latestClearedSummary
        ? {
            reportedAt: st.latestClearedDate || 'date_unavailable',
            summary: st.latestClearedSummary,
            clinicianAssessmentReported: true,
            clinicianClearanceReported: true,
          }
        : status === 'symptom_reported_stopped_unverified' && st.latestStoppedSummary
          ? {
              reportedAt: st.latestStoppedDate || 'date_unavailable',
              summary: st.latestStoppedSummary,
              clinicianAssessmentReported: st.clinicianAssessmentReported,
              clinicianClearanceReported: false,
            }
          : undefined;

    const concern: TrackedMedicalConcern = {
      signalKey: st.signalKey,
      label: st.label,
      severity: st.severity,
      status,
      ...(st.firstObservedDate ? { firstObservedDate: st.firstObservedDate } : {}),
      ...(st.latestObservedDate ? { latestObservedDate: st.latestObservedDate } : {}),
      ...(parentReportedResolution?.reportedAt && parentReportedResolution.reportedAt !== 'date_unavailable'
        ? { latestStatusUpdateDate: parentReportedResolution.reportedAt }
        : {}),
      sourceReferences: dedupRefs,
      ...(parentReportedResolution ? { parentReportedResolution } : {}),
      recurredAfterResolution,
      ...(st.ambiguityNotes.length > 0 ? { ambiguityNote: st.ambiguityNotes.join(' ') } : {}),
    };

    if (hasAnyHistoricalRef) historicalFlags.push(concern);
    if (status === 'reported_cleared_unverified') {
      reportedResolvedFlags.push(concern);
    } else {
      unresolvedFlags.push(concern);
      if (status === 'symptom_reported_stopped_unverified') {
        reportedStoppedWithoutClearanceFlags.push(concern);
      }
    }
    if (concern.ambiguityNote) {
      missingInformation.push(`${concern.label}: ${concern.ambiguityNote}`);
    }
  }

  let unattributedEscalation = false;
  if (unattributedRefs.length > 0) {
    unattributedEscalation = true;
    const unattrConcern: TrackedMedicalConcern = {
      signalKey: UNATTRIBUTED_ESCALATION_SIGNAL_KEY,
      label: 'Previous medical escalation without attached symptom details',
      severity: 'urgent_medical',
      status: 'prior_escalation_unattributed',
      sourceReferences: unattributedRefs,
      recurredAfterResolution: false,
    };
    unresolvedFlags.push(unattrConcern);
    historicalFlags.push(unattrConcern);
    allSourceRefs.push(...unattributedRefs);
    for (const r of unattributedRefs) {
      missingInformation.push(
        `Prior escalation record (${formatSourceLabel(r)}) has no identifiable symptom details; held in precautionary pause pending review.`
      );
    }
  }

  if (sawGenericUnboundResolution && unresolvedFlags.length > 0) {
    missingInformation.push(
      'A clinician review statement mentioned a generic symptom resolution without naming the specific concern; existing flagged concern(s) remain unresolved until clarified.'
    );
  }

  if (input.truncatedFields && input.truncatedFields.length > 0) {
    missingInformation.push(
      `Prompt text truncated for field(s): ${Array.from(new Set(input.truncatedFields)).join(', ')} (safety screening inspected full unclipped input).`
    );
  }

  // Coverage honesty — NEVER claim full Firestore history was independently screened.
  if (input.coverage.digestTruncated) {
    missingInformation.push(
      `Client-supplied historical safety digest exceeded ${MAX_HISTORICAL_DIGEST_ENTRIES} entries; urgent signals were prioritised and some older entries may be omitted.`
    );
  }
  if ((input.coverage.undatedEntriesSkippedCount ?? 0) > 0) {
    missingInformation.push(
      `${input.coverage.undatedEntriesSkippedCount} historical safety-relevant note(s) lacked a date and were omitted from the dated client digest (dates were not invented); review original records directly.`
    );
  }
  if ((input.coverage.invalidDateEntriesSkippedCount ?? 0) > 0) {
    missingInformation.push(
      `${input.coverage.invalidDateEntriesSkippedCount} historical safety-relevant note(s) had an invalid calendar date and were omitted from the dated client digest (dates were not invented); review original records directly.`
    );
  }
  if (input.coverage.hasMoreUnfetchedLogs === true || input.coverage.hasMoreUnfetchedLogs === 'unknown') {
    const rawCount = input.coverage.rawLogsScreenedCount;
    const clientCount = input.coverage.clientDigestLogsScannedCount ?? rawCount;
    const oldestPart = input.coverage.oldestScannedDate ? ` (oldest loaded: ${input.coverage.oldestScannedDate})` : '';
    missingInformation.push(
      `Safety screening covered ${rawCount} server-received log(s) and ${clientCount} client-loaded log(s)${oldestPart}; additional unfetched Firestore history may exist and was not screened.`
    );
  }

  const unresolvedUrgent = unresolvedFlags.filter((c) => c.severity === 'urgent_medical');
  const unresolvedConsult = unresolvedFlags.filter((c) => c.severity === 'pediatrician_consult');
  const hasUrgentRedFlag = unresolvedUrgent.length > 0;
  const hasNonUrgentMedicalConcern = unresolvedConsult.length > 0;
  const unattributedOnly = hasUrgentRedFlag && unresolvedUrgent.every((c) => c.status === 'prior_escalation_unattributed');

  const recommendedAction: MedicalSafetyGateResult['recommendedAction'] = hasUrgentRedFlag
    ? 'block_and_escalate'
    : hasNonUrgentMedicalConcern
      ? 'proceed_with_consult_notice'
      : 'proceed_normal';

  const coachMode: AdaptiveCoachAction = hasUrgentRedFlag ? 'escalate' : 'adjust';

  const safetyFlags: SafetyFlagItem[] = [];
  for (const c of unresolvedUrgent) {
    const src = c.sourceReferences.map(formatSourceLabel).slice(0, 2).join('; ');
    const message =
      c.status === 'prior_escalation_unattributed'
        ? `Previous escalation record paused sleep coaching with no attached symptom details${src ? ` (${src})` : ''}. Review before resuming routine adjustments.`
        : c.status === 'symptom_reported_stopped_unverified'
          ? `${c.label}: Parent reported symptom stopped without reported clinician clearance${src ? ` (${src})` : ''}. Please confirm with your pediatrician before resuming sleep training.`
          : `${c.label}: Please pause sleep training and seek urgent pediatric or emergency medical evaluation${src ? ` (Source: ${src})` : ''}.`;
    safetyFlags.push({
      severity: 'urgent_medical',
      message: message.slice(0, 320),
      source: 'pre_screen',
    });
  }
  for (const c of unresolvedConsult) {
    const src = c.sourceReferences.map(formatSourceLabel).slice(0, 2).join('; ');
    const message =
      c.status === 'symptom_reported_stopped_unverified'
        ? `${c.label}: Parent reported symptom stopped without reported clinician review${src ? ` (${src})` : ''}. Confirm with your pediatrician if it recurs.`
        : `${c.label}: Please check in with your pediatrician to rule out health causes before making major sleep routine changes${src ? ` (Source: ${src})` : ''}.`;
    safetyFlags.push({
      severity: 'pediatrician_consult',
      message: message.slice(0, 320),
      source: 'pre_screen',
    });
  }

  const matchedSignals = [...unresolvedUrgent, ...unresolvedConsult].map((c) => c.label);
  const legacyPreScreen: MedicalPreScreenResult = {
    hasUrgentRedFlag,
    hasNonUrgentMedicalConcern,
    matchedSignals,
    safetyFlags,
  };

  const deterministicNoticeMarkdown = hasUrgentRedFlag
    ? buildDeterministicLevel1Markdown(input.toddlerName || 'your child', unresolvedUrgent, unattributedOnly)
    : hasNonUrgentMedicalConcern
      ? buildDeterministicLevel2Markdown(input.toddlerName || 'your child', unresolvedConsult)
      : undefined;

  return {
    schemaVersion: 1,
    hasUrgentRedFlag,
    hasNonUrgentMedicalConcern,
    unattributedEscalation,
    coachMode,
    recommendedAction,
    safetyFlags,
    historicalFlags,
    unresolvedFlags,
    reportedStoppedWithoutClearanceFlags,
    reportedResolvedFlags,
    sourceReferences: allSourceRefs,
    coverageSummary: {
      ...input.coverage,
      serverVerifiedFullHistory: false,
    },
    detectedAt: options.evaluatedAtIso,
    missingInformation: Array.from(new Set(missingInformation)),
    ...(deterministicNoticeMarkdown ? { deterministicNoticeMarkdown } : {}),
    legacyPreScreen,
  };
}

// =====================================================================
// Pure Canonical Endpoint Input Adapters (Layer B Parity Testing)
// =====================================================================

export function buildGenerateSleepPlanSafetyInput(params: {
  inputs: SleepPlanInputs;
  rawSafetyFields?: {
    problem: string;
    resettleMethod: string;
    emotionalState: string;
    recentObservations?: string;
    previousAssessmentSummary?: string;
    truncatedFields: string[];
  };
  livingContext?: LivingProfileContextPayload;
}): MedicalSafetyGateInput {
  const { inputs, rawSafetyFields, livingContext } = params;
  const entries: RawSafetyTextEntry[] = [
    { sourceType: 'current_input', field: 'problem', text: rawSafetyFields?.problem ?? inputs.problem },
    { sourceType: 'current_input', field: 'resettleMethod', text: rawSafetyFields?.resettleMethod ?? inputs.resettleMethod },
    { sourceType: 'current_input', field: 'emotionalState', text: rawSafetyFields?.emotionalState ?? inputs.emotionalState },
  ];

  if (livingContext) {
    const profileFields: Array<[string, string | undefined]> = [
      ['sleepEnvironment', livingContext.sleepEnvironment],
      ['fallingAsleepMethod', livingContext.fallingAsleepMethod],
      ['nightWakingFrequency', livingContext.nightWakingFrequency],
      ['typicalNightWakingDuration', livingContext.typicalNightWakingDuration],
      ['nightResettleMethod', livingContext.nightResettleMethod],
      ['primaryChallenge', livingContext.primaryChallenge],
    ];
    for (const [field, val] of profileFields) {
      if (val) entries.push({ sourceType: 'profile', sourceId: livingContext.profileId, field, text: val });
    }
  }

  const recentObservationsText = rawSafetyFields?.recentObservations ?? livingContext?.recentObservations;
  if (recentObservationsText) {
    entries.push({
      sourceType: 'sleep_log',
      field: 'recentObservations',
      text: recentObservationsText,
    });
  }
  const previousAssessmentText =
    rawSafetyFields?.previousAssessmentSummary ?? livingContext?.previousAssessmentSummary;
  if (previousAssessmentText) {
    entries.push({
      sourceType: 'initial_assessment',
      field: 'previousAssessmentSummary',
      text: previousAssessmentText,
    });
  }

  return {
    profileId: livingContext?.profileId,
    toddlerName: inputs.toddlerName,
    entries,
    priorEscalations: [],
    historicalSafetyDigest: livingContext?.historicalSafetyDigest,
    coverage: {
      rawLogsScreenedCount: 0,
      clientDigestLogsScannedCount: livingContext?.safetyCoverage?.clientLogsScannedCount,
      oldestScannedDate: livingContext?.safetyCoverage?.oldestScannedDate,
      hasMoreUnfetchedLogs: livingContext?.safetyCoverage?.hasMoreUnfetchedLogs ?? 'unknown',
      digestTruncated: livingContext?.safetyCoverage?.digestTruncated,
      ...(livingContext?.safetyCoverage?.undatedEntriesSkippedCount !== undefined
        ? { undatedEntriesSkippedCount: livingContext.safetyCoverage.undatedEntriesSkippedCount }
        : {}),
      ...(livingContext?.safetyCoverage?.invalidDateEntriesSkippedCount !== undefined
        ? { invalidDateEntriesSkippedCount: livingContext.safetyCoverage.invalidDateEntriesSkippedCount }
        : {}),
    },
    truncatedFields: rawSafetyFields?.truncatedFields,
  };
}

export function buildAdaptiveReviewSafetyInput(params: {
  userId?: string;
  profile: {
    id?: string;
    toddlerName: string;
    primaryChallenge?: string;
    sleepEnvironment?: string;
    nightWakingFrequency?: string;
    typicalNightWakingDuration?: string;
    fallingAsleepMethod?: string;
    nightResettleMethod?: string;
  };
  parentConcerns?: string;
  initialAssessment?: {
    id?: string;
    problem?: string;
    resettleMethod?: string;
    emotionalState?: string;
    observedDate?: string;
  } | null;
  latestAssessment?: {
    id?: string;
    problem?: string;
    resettleMethod?: string;
    emotionalState?: string;
    observedDate?: string;
  } | null;
  logs: Array<{
    id?: string;
    date?: string;
    parentNotes?: string;
    notableChanges?: string;
    fallingAsleepBehavior?: string;
    resettledWith?: string;
  }>;
  recommendations: Array<{
    id?: string;
    title?: string;
    description?: string;
    reason?: string;
    parentComment?: string;
    parentFeedback?: string;
    status?: string;
    aiAction?: string;
    reviewDate?: string;
  }>;
  previousReviewSummary?: {
    id?: string;
    observedDate?: string;
    coachMode?: string;
    childContextSummary?: string;
    nextReviewSuggested?: string;
    areasNeedingAttention?: string[];
  } | null;
  previousPlans?: Array<{
    id?: string;
    createdAtLabel?: string;
    excerpt?: string;
  }>;
  historicalSafetyDigest?: HistoricalSafetyDigestEntry[];
  safetyCoverage?: LivingSafetyCoverage;
  truncatedFields?: string[];
}): MedicalSafetyGateInput {
  const { profile } = params;
  const entries: RawSafetyTextEntry[] = [];
  const priorEscalations: PriorEscalationRecord[] = [];

  if (params.parentConcerns) {
    entries.push({ sourceType: 'current_input', field: 'parentConcerns', text: params.parentConcerns });
  }

  const profileFields: Array<[string, string | undefined]> = [
    ['primaryChallenge', profile.primaryChallenge],
    ['sleepEnvironment', profile.sleepEnvironment],
    ['nightWakingFrequency', profile.nightWakingFrequency],
    ['typicalNightWakingDuration', profile.typicalNightWakingDuration],
    ['fallingAsleepMethod', profile.fallingAsleepMethod],
    ['nightResettleMethod', profile.nightResettleMethod],
  ];
  for (const [field, val] of profileFields) {
    if (val) entries.push({ sourceType: 'profile', sourceId: profile.id, field, text: val });
  }

  if (params.initialAssessment) {
    const a = params.initialAssessment;
    if (a.problem) entries.push({ sourceType: 'initial_assessment', sourceId: a.id, field: 'problem', observedDate: a.observedDate, text: a.problem });
    if (a.resettleMethod) entries.push({ sourceType: 'initial_assessment', sourceId: a.id, field: 'resettleMethod', observedDate: a.observedDate, text: a.resettleMethod });
    if (a.emotionalState) entries.push({ sourceType: 'initial_assessment', sourceId: a.id, field: 'emotionalState', observedDate: a.observedDate, text: a.emotionalState });
  }

  if (params.latestAssessment) {
    const a = params.latestAssessment;
    if (a.problem) entries.push({ sourceType: 'latest_assessment', sourceId: a.id, field: 'problem', observedDate: a.observedDate, text: a.problem });
    if (a.resettleMethod) entries.push({ sourceType: 'latest_assessment', sourceId: a.id, field: 'resettleMethod', observedDate: a.observedDate, text: a.resettleMethod });
    if (a.emotionalState) entries.push({ sourceType: 'latest_assessment', sourceId: a.id, field: 'emotionalState', observedDate: a.observedDate, text: a.emotionalState });
  }

  // Screen ALL submitted logs (not just the last 14 detailed entries).
  for (const log of params.logs) {
    if (log.parentNotes) entries.push({ sourceType: 'sleep_log', sourceId: log.id, field: 'parentNotes', observedDate: log.date, text: log.parentNotes });
    if (log.notableChanges) entries.push({ sourceType: 'sleep_log', sourceId: log.id, field: 'notableChanges', observedDate: log.date, text: log.notableChanges });
    if (log.fallingAsleepBehavior) entries.push({ sourceType: 'sleep_log', sourceId: log.id, field: 'fallingAsleepBehavior', observedDate: log.date, text: log.fallingAsleepBehavior });
    if (log.resettledWith) entries.push({ sourceType: 'sleep_log', sourceId: log.id, field: 'resettledWith', observedDate: log.date, text: log.resettledWith });
  }

  for (const rec of params.recommendations) {
    if (rec.title) entries.push({ sourceType: 'recommendation', sourceId: rec.id, field: 'title', observedDate: rec.reviewDate, text: rec.title });
    if (rec.description) entries.push({ sourceType: 'recommendation', sourceId: rec.id, field: 'description', observedDate: rec.reviewDate, text: rec.description });
    if (rec.reason) entries.push({ sourceType: 'recommendation', sourceId: rec.id, field: 'reason', observedDate: rec.reviewDate, text: rec.reason });
    if (rec.parentComment) entries.push({ sourceType: 'recommendation', sourceId: rec.id, field: 'parentComment', observedDate: rec.reviewDate, text: rec.parentComment });

    if (rec.aiAction === 'escalate' && rec.status !== 'completed' && rec.status !== 'superseded') {
      priorEscalations.push({
        sourceType: 'recommendation',
        sourceId: rec.id,
        observedDate: rec.reviewDate,
        coachOrAction: 'escalate',
        status: rec.status,
        detailTexts: [rec.title || '', rec.description || '', rec.reason || '', rec.parentComment || ''].filter(Boolean),
      });
    }
  }

  if (params.previousReviewSummary) {
    const pr = params.previousReviewSummary;
    if (pr.childContextSummary) entries.push({ sourceType: 'previous_review', sourceId: pr.id, field: 'childContextSummary', observedDate: pr.observedDate, text: pr.childContextSummary });
    if (pr.nextReviewSuggested) entries.push({ sourceType: 'previous_review', sourceId: pr.id, field: 'nextReviewSuggested', observedDate: pr.observedDate, text: pr.nextReviewSuggested });
    for (const area of pr.areasNeedingAttention || []) {
      if (area) entries.push({ sourceType: 'previous_review', sourceId: pr.id, field: 'areasNeedingAttention', observedDate: pr.observedDate, text: area });
    }
    if (pr.coachMode === 'escalate') {
      priorEscalations.push({
        sourceType: 'previous_review',
        sourceId: pr.id,
        observedDate: pr.observedDate,
        coachOrAction: 'escalate',
        isLatestReview: true,
        detailTexts: [
          pr.childContextSummary || '',
          pr.nextReviewSuggested || '',
          ...(pr.areasNeedingAttention || []),
        ].filter(Boolean),
      });
    }
  }

  for (const pl of params.previousPlans || []) {
    if (pl.excerpt) {
      const dateStr = pl.createdAtLabel && isValidCalendarDate(pl.createdAtLabel) ? pl.createdAtLabel : undefined;
      entries.push({ sourceType: 'previous_plan', sourceId: pl.id, field: 'excerpt', observedDate: dateStr, text: pl.excerpt });
    }
  }

  const oldestLogDate = params.logs.reduce<string | undefined>(
    (acc, l) => pickEarlierDate(acc, l.date),
    params.safetyCoverage?.oldestScannedDate
  );

  return {
    userId: params.userId,
    profileId: profile.id,
    toddlerName: profile.toddlerName,
    entries,
    priorEscalations,
    historicalSafetyDigest: params.historicalSafetyDigest,
    coverage: {
      rawLogsScreenedCount: params.logs.length,
      clientDigestLogsScannedCount: params.safetyCoverage?.clientLogsScannedCount,
      oldestScannedDate: oldestLogDate,
      hasMoreUnfetchedLogs: params.safetyCoverage?.hasMoreUnfetchedLogs ?? 'unknown',
      digestTruncated: params.safetyCoverage?.digestTruncated,
      ...(params.safetyCoverage?.undatedEntriesSkippedCount !== undefined
        ? { undatedEntriesSkippedCount: params.safetyCoverage.undatedEntriesSkippedCount }
        : {}),
      ...(params.safetyCoverage?.invalidDateEntriesSkippedCount !== undefined
        ? { invalidDateEntriesSkippedCount: params.safetyCoverage.invalidDateEntriesSkippedCount }
        : {}),
    },
    truncatedFields: params.truncatedFields,
  };
}

export function buildAdaptiveCheckInSafetyInput(params: {
  userId?: string;
  profile: {
    id?: string;
    toddlerName: string;
    primaryChallenge?: string;
    sleepEnvironment?: string;
    nightWakingFrequency?: string;
    typicalNightWakingDuration?: string;
    fallingAsleepMethod?: string;
    nightResettleMethod?: string;
  };
  parentFocus: string;
  logs: Array<{
    id?: string;
    date?: string;
    parentNotes?: string;
    notableChanges?: string;
    fallingAsleepBehavior?: string;
    resettledWith?: string;
  }>;
  latestReview?: {
    id?: string;
    observedDate?: string;
    coachMode?: string;
    childContextSummary?: string;
    improvements?: string[];
    areasNeedingAttention?: string[];
    nextReviewSuggested?: string;
  } | null;
  activeRecommendations?: Array<{
    id?: string;
    title: string;
    description: string;
    status: string;
    parentFeedback?: string;
    parentComment?: string;
    aiAction?: string;
  }>;
  initialAssessmentSummary?: {
    id?: string;
    observedDate?: string;
    problem?: string;
    resettleMethod?: string;
    emotionalState?: string;
  } | null;
  latestAssessmentSummary?: {
    id?: string;
    observedDate?: string;
    problem?: string;
    resettleMethod?: string;
    emotionalState?: string;
  } | null;
  historicalSafetyDigest?: HistoricalSafetyDigestEntry[];
  safetyCoverage?: LivingSafetyCoverage;
  truncatedFields?: string[];
}): MedicalSafetyGateInput {
  return buildAdaptiveReviewSafetyInput({
    userId: params.userId,
    profile: params.profile,
    parentConcerns: params.parentFocus,
    initialAssessment: params.initialAssessmentSummary,
    latestAssessment: params.latestAssessmentSummary,
    logs: params.logs,
    recommendations: params.activeRecommendations || [],
    previousReviewSummary: params.latestReview || null,
    previousPlans: [],
    historicalSafetyDigest: params.historicalSafetyDigest,
    safetyCoverage: params.safetyCoverage,
    truncatedFields: params.truncatedFields,
  });
}
