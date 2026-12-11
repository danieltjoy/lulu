export interface SleepPlanInputs {
  motherName: string;
  toddlerName: string;
  gender: 'boy' | 'girl' | 'neutral';
  age: number;
  wakeTime: string;
  bedtime: string;
  naps: number;
  napStart: string;
  napEnd: string;
  nightWakings: number;
  wakeDuration: string;
  resettleMethod: string;
  problem: string;
  emotionalState: string;
  parentStyle: string;
}

export interface LivingProfileContextPayload {
  profileId?: string;
  timezone?: string;
  sleepEnvironment?: string;
  fallingAsleepMethod?: string;
  recentLogsSummary?: string;
  recentObservations?: string;
  previousAssessmentSummary?: string;
  missingOrUnknownNotes?: string;
}

export interface ValidationResult {
  ok: true;
  data: SleepPlanInputs;
  livingContext?: LivingProfileContextPayload;
}

export interface ValidationError {
  ok: false;
  error: string;
}

export const ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;
export const STRICT_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
export const STRICT_HHMM_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function isValidIdString(value: unknown): value is string {
  return typeof value === 'string' && ID_REGEX.test(value.trim());
}

export function isValidCalendarDate(dateStr: unknown): dateStr is string {
  if (typeof dateStr !== 'string') return false;
  const trimmed = dateStr.trim();
  if (!STRICT_DATE_REGEX.test(trimmed)) return false;
  const [y, m, d] = trimmed.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    !Number.isNaN(dt.getTime()) &&
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function isValidIanaTimezone(tz: unknown): boolean {
  if (typeof tz !== 'string') return false;
  const trimmed = tz.trim();
  if (!trimmed || trimmed.length > 64) return false;
  try {
    Intl.DateTimeFormat(undefined, { timeZone: trimmed });
    return true;
  } catch {
    return false;
  }
}

export function isValidTimestampLike(ts: unknown): boolean {
  if (ts === null || ts === undefined) return true;
  if (ts instanceof Date) return Number.isFinite(ts.getTime());
  if (typeof ts === 'number') return Number.isFinite(ts) && ts >= 0;
  if (typeof ts === 'string') {
    const trimmed = ts.trim();
    if (!trimmed || trimmed.length > 64) return false;
    return Number.isFinite(Date.parse(trimmed));
  }
  if (typeof ts === 'object' && !Array.isArray(ts)) {
    const obj = ts as Record<string, unknown>;
    if (typeof obj.toDate === 'function') return true;
    const keys = Object.keys(obj);
    const allowedTsKeys = new Set(['seconds', 'nanoseconds', '_seconds', '_nanoseconds', 'type']);
    if (keys.some((k) => !allowedTsKeys.has(k))) return false;
    const sec = obj.seconds !== undefined ? obj.seconds : obj._seconds;
    const ns = obj.nanoseconds !== undefined ? obj.nanoseconds : obj._nanoseconds;
    if (typeof sec !== 'number' || !Number.isFinite(sec)) return false;
    if (ns !== undefined && (typeof ns !== 'number' || !Number.isFinite(ns) || ns < 0 || ns >= 1_000_000_000)) {
      return false;
    }
    return true;
  }
  return false;
}

export function findUnexpectedKeys(obj: Record<string, unknown>, allowedKeys: ReadonlySet<string>): string[] {
  return Object.keys(obj).filter((k) => !allowedKeys.has(k));
}

const SLEEP_PLAN_ALLOWED_KEYS = new Set([
  'motherName',
  'toddlerName',
  'gender',
  'age',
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
  'livingContext',
]);

const LIVING_CONTEXT_ALLOWED_KEYS = new Set([
  'profileId',
  'timezone',
  'sleepEnvironment',
  'fallingAsleepMethod',
  'recentLogsSummary',
  'recentObservations',
  'previousAssessmentSummary',
  'missingOrUnknownNotes',
]);

/**
 * Strips control characters and neutralizes prompt-injection delimiters/markers
 * from untrusted parent-submitted text before inserting into prompts.
 */
export function sanitizePromptText(value: unknown, maxLength: number): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
    .replace(
      /<\/?(?:family_data|living_profile_context|historical_logs|historical_logs_summary|parent_observations_and_prior_assessment|missing_or_unknown_info|current_child_profile|historical_assessments|deterministic_pattern_analysis|daily_observations|previous_plans_and_reviews|previous_recommendations|data_quality_and_gaps|parent_concerns|latest_progress_review|active_recommendations|deterministic_trends|recent_sleep_logs)>/gi,
      ''
    )
    .replace(/PREMIUM_CONTENT_START/gi, '')
    .replace(/={5,}/g, '---')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

export function sanitizeLivingContext(raw: unknown): LivingProfileContextPayload | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const ctx = raw as Record<string, unknown>;
  const cleaned: LivingProfileContextPayload = {
    profileId: sanitizePromptText(ctx.profileId, 128) || undefined,
    timezone: sanitizePromptText(ctx.timezone, 64) || undefined,
    sleepEnvironment: sanitizePromptText(ctx.sleepEnvironment, 300) || undefined,
    fallingAsleepMethod: sanitizePromptText(ctx.fallingAsleepMethod, 200) || undefined,
    recentLogsSummary: sanitizePromptText(ctx.recentLogsSummary, 1000) || undefined,
    recentObservations: sanitizePromptText(ctx.recentObservations, 600) || undefined,
    previousAssessmentSummary: sanitizePromptText(ctx.previousAssessmentSummary, 600) || undefined,
    missingOrUnknownNotes: sanitizePromptText(ctx.missingOrUnknownNotes, 400) || undefined,
  };
  const hasAny = Object.values(cleaned).some(Boolean);
  return hasAny ? cleaned : undefined;
}

export function validateLivingContext(raw: unknown):
  | { ok: true; data: LivingProfileContextPayload | undefined }
  | { ok: false; error: string } {
  if (raw === undefined || raw === null) {
    return { ok: true, data: undefined };
  }
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Invalid livingContext payload.' };
  }
  const ctx = raw as Record<string, unknown>;
  const extra = findUnexpectedKeys(ctx, LIVING_CONTEXT_ALLOWED_KEYS);
  if (extra.length > 0) {
    return { ok: false, error: `Unsupported field(s) in livingContext: ${extra.join(', ')}.` };
  }

  const limits: Array<[keyof LivingProfileContextPayload, number]> = [
    ['profileId', 128],
    ['timezone', 64],
    ['sleepEnvironment', 350],
    ['fallingAsleepMethod', 250],
    ['recentLogsSummary', 1200],
    ['recentObservations', 700],
    ['previousAssessmentSummary', 700],
    ['missingOrUnknownNotes', 500],
  ];

  for (const [field, maxLen] of limits) {
    const val = ctx[field];
    if (val !== undefined) {
      if (typeof val !== 'string') {
        return { ok: false, error: `livingContext.${field} must be a string.` };
      }
      if (val.length > maxLen) {
        return { ok: false, error: `livingContext.${field} exceeds maximum length of ${maxLen}.` };
      }
    }
  }

  if (ctx.profileId !== undefined && typeof ctx.profileId === 'string' && ctx.profileId.trim()) {
    if (!isValidIdString(ctx.profileId)) {
      return { ok: false, error: 'livingContext.profileId contains invalid characters.' };
    }
  }
  if (ctx.timezone !== undefined && typeof ctx.timezone === 'string' && ctx.timezone.trim()) {
    if (!isValidIanaTimezone(ctx.timezone)) {
      return { ok: false, error: 'livingContext.timezone must be a valid IANA timezone.' };
    }
  }

  return { ok: true, data: sanitizeLivingContext(ctx) };
}

export function validateSleepPlanPayload(raw: unknown): ValidationResult | ValidationError {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Invalid request payload.' };
  }

  const body = raw as Record<string, unknown>;
  const unexpected = findUnexpectedKeys(body, SLEEP_PLAN_ALLOWED_KEYS);
  if (unexpected.length > 0) {
    return { ok: false, error: `Unsupported field(s) in request: ${unexpected.join(', ')}.` };
  }

  const stringLengths: Array<[string, number]> = [
    ['motherName', 120],
    ['toddlerName', 120],
    ['gender', 32],
    ['wakeTime', 20],
    ['bedtime', 20],
    ['napStart', 20],
    ['napEnd', 20],
    ['wakeDuration', 80],
    ['resettleMethod', 350],
    ['problem', 1200],
    ['emotionalState', 250],
    ['parentStyle', 250],
  ];
  for (const [key, maxLen] of stringLengths) {
    const val = body[key];
    if (val !== undefined) {
      if (typeof val !== 'string') {
        return { ok: false, error: `Field "${key}" must be a string.` };
      }
      if (val.length > maxLen) {
        return { ok: false, error: `Field "${key}" exceeds maximum allowed length.` };
      }
    }
  }

  const motherName = sanitizePromptText(body.motherName, 100);
  if (!motherName) {
    return { ok: false, error: 'Parent name is required.' };
  }

  const toddlerName = sanitizePromptText(body.toddlerName, 100);
  if (!toddlerName) {
    return { ok: false, error: "Toddler's name is required." };
  }

  const rawGender = typeof body.gender === 'string' ? body.gender.trim().toLowerCase() : '';
  if (rawGender !== 'boy' && rawGender !== 'girl' && rawGender !== 'neutral') {
    return { ok: false, error: 'Gender must be boy, girl, or neutral.' };
  }
  const gender: 'boy' | 'girl' | 'neutral' = rawGender;

  const age = typeof body.age === 'number' ? body.age : typeof body.age === 'string' && body.age.trim() ? Number(body.age) : Number.NaN;
  if (!Number.isFinite(age) || age < 12 || age > 48) {
    return { ok: false, error: 'Child age must be between 12 and 48 months.' };
  }

  const wakeTime = sanitizePromptText(body.wakeTime, 20);
  if (!wakeTime || !STRICT_HHMM_REGEX.test(wakeTime)) {
    return { ok: false, error: 'Morning wake time must be a valid HH:MM time.' };
  }

  const bedtime = sanitizePromptText(body.bedtime, 20);
  if (!bedtime || !STRICT_HHMM_REGEX.test(bedtime)) {
    return { ok: false, error: 'Bedtime must be a valid HH:MM time.' };
  }

  const naps = typeof body.naps === 'number' ? body.naps : typeof body.naps === 'string' && body.naps.trim() ? Number(body.naps) : Number.NaN;
  if (!Number.isFinite(naps) || naps < 0 || naps > 3) {
    return { ok: false, error: 'Current naps per day must be between 0 and 3.' };
  }

  const napStart = sanitizePromptText(body.napStart, 20);
  const napEnd = sanitizePromptText(body.napEnd, 20);
  if (napStart && !STRICT_HHMM_REGEX.test(napStart)) {
    return { ok: false, error: 'Nap start time must be a valid HH:MM time or blank.' };
  }
  if (napEnd && !STRICT_HHMM_REGEX.test(napEnd)) {
    return { ok: false, error: 'Nap end time must be a valid HH:MM time or blank.' };
  }

  const nightWakings =
    typeof body.nightWakings === 'number'
      ? body.nightWakings
      : typeof body.nightWakings === 'string' && body.nightWakings.trim()
        ? Number(body.nightWakings)
        : Number.NaN;
  if (!Number.isFinite(nightWakings) || nightWakings < 0 || nightWakings > 15) {
    return { ok: false, error: 'Average night wakings must be between 0 and 15.' };
  }

  const problem = sanitizePromptText(body.problem, 1000);
  if (!problem) {
    return { ok: false, error: 'Please describe the main sleep challenge.' };
  }

  const wakeDuration = sanitizePromptText(body.wakeDuration, 50) || 'Not specified';
  const resettleMethod = sanitizePromptText(body.resettleMethod, 300) || 'Not specified';
  const emotionalState = sanitizePromptText(body.emotionalState, 200) || 'Seeking supportive guidance';
  const parentStyle = sanitizePromptText(body.parentStyle, 200) || 'Balanced / Gentle approach';

  const livingCheck = validateLivingContext(body.livingContext);
  if (!livingCheck.ok) {
    return { ok: false, error: 'error' in livingCheck ? livingCheck.error : 'Invalid livingContext.' };
  }
  const livingContext = livingCheck.data;

  return {
    ok: true,
    data: {
      motherName,
      toddlerName,
      gender,
      age: Math.round(age),
      wakeTime,
      bedtime,
      naps: Math.round(naps),
      napStart,
      napEnd,
      nightWakings: Math.round(nightWakings),
      wakeDuration,
      resettleMethod,
      problem,
      emotionalState,
      parentStyle,
    },
    ...(livingContext ? { livingContext } : {}),
  };
}

export function getPronounDirective(gender: 'boy' | 'girl' | 'neutral'): string {
  if (gender === 'boy') {
    return 'Use these pronouns throughout the ENTIRE report without exception: he / him / his. Never use "they/them" for this child.';
  }
  if (gender === 'girl') {
    return 'Use these pronouns throughout the ENTIRE report without exception: she / her / hers. Never use "they/them" for this child.';
  }
  return 'Use gender-neutral pronouns throughout the ENTIRE report without exception: they / them / their.';
}

export interface ParsedSleepReport {
  hasPremiumSplit: boolean;
  freeSection: string;
  premiumSection: string;
  sleepScore: number | null;
}

const PREMIUM_SPLIT_REGEX = /(?:\*\*|#+)?\s*={5,}\s*(?:\*\*|#+)?\s*PREMIUM_CONTENT_START\s*(?:\*\*|#+)?\s*={5,}\s*(?:\*\*|#+)?/i;

export function parseSleepReport(rawMarkdown: string, isUnlocked: boolean): ParsedSleepReport {
  const parts = rawMarkdown.split(PREMIUM_SPLIT_REGEX);
  const hasPremiumSplit = parts.length >= 2;

  let freeSection = hasPremiumSplit ? parts[0] : rawMarkdown;
  const premiumSection = hasPremiumSplit ? parts.slice(1).join('\n\n') : '';

  if (hasPremiumSplit && isUnlocked) {
    freeSection = freeSection.replace(/(?:\*\*|#+)?\s*🔓\s*Unlock[\s\S]*$/i, '');
  }

  let sleepScore: number | null = null;
  const scoreMatch =
    freeSection.match(/(?:^|\n)#+\s*🧠\s*Sleep\s*Score\s*\n+\s*\*\*(\d{1,3})(?:\/100)?\*\*/i) ||
    freeSection.match(/🧠\s*\*\*Sleep\s*Score:\s*(\d{1,3})(?:\/100)?\*\*/i) ||
    freeSection.match(/🧠\s*Sleep\s*Score:\s*(\d{1,3})(?:\/100)?/i) ||
    freeSection.match(/Sleep\s*Score:\s*(\d{1,3})(?:\/100)?/i);

  if (scoreMatch) {
    sleepScore = Math.min(100, Math.max(0, parseInt(scoreMatch[1], 10)));
    freeSection = freeSection.replace(/(?:^|\n)#+\s*🧠\s*Sleep\s*Score\s*\n+\s*\*\*\d{1,3}(?:\/100)?\*\*\s*/i, '\n');
    freeSection = freeSection.replace(/🧠\s*\*\*Sleep\s*Score:\s*\d+(?:\/100)?\*\*\s*/i, '');
    freeSection = freeSection.replace(/🧠\s*Sleep\s*Score:\s*\d+(?:\/100)?\s*/i, '');
  }

  return {
    hasPremiumSplit,
    freeSection,
    premiumSection,
    sleepScore,
  };
}

/**
 * Escapes CSV values and mitigates spreadsheet formula injection.
 */
export function escapeCsvCell(value: unknown): string {
  let str = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

export function buildLeadsCsv(leads: Array<Record<string, any>>): string {
  const headers = [
    'id', 'createdAt', 'email', 'motherName', 'toddlerName', 'gender', 'age', 'whatsapp',
    'wakeTime', 'bedtime', 'naps', 'napStart', 'napEnd', 'nightWakings', 'wakeDuration',
    'resettleMethod', 'problem', 'emotionalState', 'parentStyle',
  ];

  const rows = [headers.join(',')];
  for (const lead of leads) {
    const row = headers.map((header) => {
      let val = lead[header] ?? '';
      if (header === 'createdAt' && lead.createdAt) {
        val = typeof lead.createdAt.toDate === 'function'
          ? lead.createdAt.toDate().toISOString()
          : String(lead.createdAt);
      }
      return escapeCsvCell(val);
    });
    rows.push(row.join(','));
  }

  return rows.join('\n') + '\n';
}

export function calculatePdfPageCount(pdfHeightMm: number, pageHeightMm: number): number {
  if (pdfHeightMm <= 0 || pageHeightMm <= 0) return 0;
  return Math.max(1, Math.ceil((pdfHeightMm - 0.5) / pageHeightMm));
}
