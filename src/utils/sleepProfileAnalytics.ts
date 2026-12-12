import {
  findUnexpectedKeys,
  isValidCalendarDate,
  isValidIanaTimezone,
  isValidIdString,
  isValidTimestampLike,
  sanitizePromptText,
} from './sleepValidation.ts';

export type ProfileStatus = 'active' | 'archived';

export interface ChildProfileRecord {
  id?: string;
  userId?: string;
  motherName?: string;
  toddlerName: string;
  dateOfBirth?: string;
  ageMonths: number;
  gender: 'boy' | 'girl' | 'neutral';
  timezone?: string;
  status?: ProfileStatus;
  baselineWakeTime: string;
  baselineBedtime: string;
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
  createdAt?: any;
  updatedAt?: any;
}

export interface SleepLogEntry {
  id?: string;
  userId?: string;
  profileId?: string;
  date: string;
  // Night sleep
  bedtime?: string;
  fellAsleepTime?: string;
  wakeTime?: string;
  nightWakingsCount?: number;
  nightWakingDurationMinutes?: number;
  neededParentAssistance?: 'yes' | 'no' | 'unsure';
  // Naps
  napCount?: number;
  napStart?: string;
  napEnd?: string;
  napDurationMinutes?: number;
  napSkipped?: boolean;
  // Sleep behaviour
  fallingAsleepBehavior?: string;
  resistedBedtime?: boolean;
  wokeCrying?: boolean;
  requiredComfort?: boolean;
  notableChanges?: string;
  // Parent observations
  resettledWith?: string;
  parentNotes?: string;
  parentFeeling?: 'calm' | 'hopeful' | 'tired' | 'stressed' | 'overwhelmed';
  followedRoutine?: 'yes' | 'mostly' | 'no';
  isEstimated?: boolean;
  createdAt?: any;
  updatedAt?: any;
}

export interface AssessmentRecord {
  id?: string;
  userId: string;
  profileId: string;
  planId?: string;
  source: 'initial_assessment' | 'child_reassessment';
  toddlerName: string;
  ageMonths: number;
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
  createdAt?: any;
}

export type SleepRangeFilter = '7d' | '14d' | '30d' | 'custom';

export interface SleepTrendSummary {
  logsAnalyzed: number;
  measurableLogsCount?: number;
  dateRange: { start: string; end: string } | null;
  avgBedtime: string | null;
  avgWakeTime: string | null;
  avgNightSleepMinutes: number | null;
  avgNapMinutes: number | null;
  avgTotalSleepMinutes: number | null;
  avgNightWakings: number;
  bedtimeSpreadMinutes: number;
  napDaysCount: number;
  missedNapDaysCount: number;
  unloggedNapDaysCount?: number;
  estimatedLogsCount: number;
  wakingsDeltaRecentVsEarly: number | null;
  bedtimeShiftMinutesFromBaseline: number | null;
  wakeShiftMinutesFromBaseline: number | null;
  recommendedSleepRangeHours: [number, number];
}

export interface SleepInsight {
  id: string;
  category: 'schedule' | 'wakings' | 'naps' | 'duration' | 'data_quality';
  title: string;
  observation: string;
}

export interface SleepInsightsResult {
  hasSufficientData: boolean;
  message: string;
  insights: SleepInsight[];
}

export interface AdaptiveCheckInReviewContext {
  coachMode?: string;
  childContextSummary?: string;
  improvements?: string[];
  areasNeedingAttention?: string[];
  nextReviewSuggested?: string;
}

export interface AdaptiveCheckInRecommendationContext {
  title: string;
  description: string;
  status: string;
  parentFeedback?: string;
  aiAction?: string;
}

export interface AdaptiveCheckInInputs {
  profile: ChildProfileRecord;
  logs: SleepLogEntry[];
  parentFocus: string;
  latestReview?: AdaptiveCheckInReviewContext | null;
  activeRecommendations?: AdaptiveCheckInRecommendationContext[];
}

const HHMM_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export function getBrowserTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export function getTodayDateString(timezone?: string): string {
  try {
    if (timezone) {
      const formatter = new Intl.DateTimeFormat('en-CA', {
        timeZone: timezone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      });
      const formatted = formatter.format(new Date());
      if (DATE_REGEX.test(formatted)) return formatted;
    }
  } catch {
    // Fallback below if invalid timezone
  }
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function calculateAgeMonthsFromDob(
  dateOfBirth: string,
  referenceDate?: Date
): { ageMonths: number; inToddlerRange: boolean; notice: string | null } | null {
  if (!DATE_REGEX.test(dateOfBirth)) return null;
  const [yStr, mStr, dStr] = dateOfBirth.split('-');
  const year = Number(yStr);
  const month = Number(mStr) - 1;
  const day = Number(dStr);
  const dob = new Date(Date.UTC(year, month, day));
  if (
    Number.isNaN(dob.getTime()) ||
    dob.getUTCFullYear() !== year ||
    dob.getUTCMonth() !== month ||
    dob.getUTCDate() !== day
  ) {
    return null;
  }

  const ref = referenceDate || new Date();
  const refYear = ref.getUTCFullYear();
  const refMonth = ref.getUTCMonth();
  const refDay = ref.getUTCDate();

  let months = (refYear - year) * 12 + (refMonth - month);
  if (refDay < day) months -= 1;
  if (months < 0) return null;

  const rounded = Math.max(0, months);
  if (rounded < 12) {
    return {
      ageMonths: rounded,
      inToddlerRange: false,
      notice: `Calculated age is ${rounded} month(s). Lullaby & Nest sleep guidance is designed for toddlers aged 12–48 months; please consult your pediatrician for infant sleep support.`,
    };
  }
  if (rounded > 48) {
    return {
      ageMonths: rounded,
      inToddlerRange: false,
      notice: `Calculated age is ${rounded} months. Automated toddler sleep plans target 12–48 months, though you can continue tracking logs here.`,
    };
  }
  return {
    ageMonths: rounded,
    inToddlerRange: true,
    notice: null,
  };
}

export function parseClockMinutes(hhmm?: string): number | null {
  if (typeof hhmm !== 'string') return null;
  const trimmed = hhmm.trim();
  const m = trimmed.match(HHMM_REGEX);
  if (!m) return null;
  return parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
}

export function formatClockMinutes(minutes: number): string {
  const normalized = ((Math.round(minutes) % 1440) + 1440) % 1440;
  const h = Math.floor(normalized / 60);
  const m = normalized % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * Unwraps evening/post-midnight bedtimes around a 12:00 PM anchor so
 * averaging 23:30 and 00:30 yields 00:00 instead of noon.
 */
export function unwrapBedtimeMinutes(hhmm?: string): number | null {
  const mins = parseClockMinutes(hhmm);
  if (mins === null) return null;
  return mins < 12 * 60 ? mins + 24 * 60 : mins;
}

export function computeOvernightMinutes(
  bedtime?: string,
  wakeTime?: string,
  fellAsleepTime?: string
): number | null {
  const sleepStart = parseClockMinutes(fellAsleepTime) ?? parseClockMinutes(bedtime);
  const wake = parseClockMinutes(wakeTime);
  if (sleepStart === null || wake === null) return null;
  let diff = wake - sleepStart;
  if (diff <= 0) diff += 1440;
  // Sanity bounds for toddler overnight span (3h to 16h)
  if (diff < 180 || diff > 960) return null;
  return diff;
}

export function computeNapMinutes(napStart?: string, napEnd?: string): number | null {
  if (!napStart || !napEnd) return null;
  const start = parseClockMinutes(napStart);
  const end = parseClockMinutes(napEnd);
  if (start === null || end === null) return null;
  const diff = end - start;
  if (diff <= 0 || diff > 360) return null;
  return diff;
}

export function getEffectiveNapMinutes(log: SleepLogEntry): number | null {
  if (log.napSkipped) return 0;
  const computed = computeNapMinutes(log.napStart, log.napEnd);
  if (computed !== null) return computed;
  if (
    typeof log.napDurationMinutes === 'number' &&
    Number.isFinite(log.napDurationMinutes) &&
    log.napDurationMinutes > 0 &&
    log.napDurationMinutes <= 360
  ) {
    return Math.round(log.napDurationMinutes);
  }
  return null;
}

export function hasMeasurableSleepData(log: SleepLogEntry): boolean {
  if (!log || typeof log !== 'object') return false;
  if (parseClockMinutes(log.bedtime) !== null) return true;
  if (parseClockMinutes(log.fellAsleepTime) !== null) return true;
  if (parseClockMinutes(log.wakeTime) !== null) return true;
  if (log.napSkipped === true) return true;
  if (getEffectiveNapMinutes(log) !== null) return true;
  if (
    typeof log.napDurationMinutes === 'number' &&
    Number.isFinite(log.napDurationMinutes) &&
    log.napDurationMinutes >= 0 &&
    log.napDurationMinutes <= 360
  ) {
    return true;
  }
  if (
    typeof log.napCount === 'number' &&
    Number.isFinite(log.napCount) &&
    log.napCount >= 0 &&
    log.napCount <= 5
  ) {
    return true;
  }
  if (
    typeof log.nightWakingsCount === 'number' &&
    Number.isFinite(log.nightWakingsCount) &&
    log.nightWakingsCount >= 0
  ) {
    return true;
  }
  if (
    typeof log.nightWakingDurationMinutes === 'number' &&
    Number.isFinite(log.nightWakingDurationMinutes) &&
    log.nightWakingDurationMinutes >= 0
  ) {
    return true;
  }
  return false;
}

export function getRecommendedSleepRangeHours(ageMonths: number): [number, number] {
  // Based on AASM pediatric consensus: 1-2 years = 11-14h, 3-4 years = 10-13h
  return ageMonths < 36 ? [11, 14] : [10, 13];
}

export function shiftDateString(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function parseTimestampMs(ts: unknown): number {
  if (!ts) return 0;
  if (ts instanceof Date) {
    const t = ts.getTime();
    return Number.isFinite(t) ? t : 0;
  }
  if (typeof ts === 'number') {
    return Number.isFinite(ts) ? ts : 0;
  }
  if (typeof ts === 'string') {
    const t = Date.parse(ts);
    return Number.isFinite(t) ? t : 0;
  }
  if (typeof ts === 'object') {
    const obj = ts as Record<string, unknown>;
    if (typeof obj.toDate === 'function') {
      try {
        const d = (obj.toDate as () => Date)();
        const t = d instanceof Date ? d.getTime() : 0;
        return Number.isFinite(t) ? t : 0;
      } catch {
        return 0;
      }
    }
    const sec =
      typeof obj.seconds === 'number'
        ? obj.seconds
        : typeof obj._seconds === 'number'
          ? obj._seconds
          : null;
    if (sec !== null && Number.isFinite(sec)) {
      const ns =
        typeof obj.nanoseconds === 'number'
          ? obj.nanoseconds
          : typeof obj._nanoseconds === 'number'
            ? obj._nanoseconds
            : 0;
      return sec * 1000 + Math.round(ns / 1e6);
    }
  }
  return 0;
}

export function formatTimestampDate(ts: unknown): string | null {
  if (typeof ts === 'string' && DATE_REGEX.test(ts.trim())) {
    return ts.trim();
  }
  const ms = parseTimestampMs(ts);
  if (ms > 0) {
    return new Date(ms).toISOString().slice(0, 10);
  }
  return null;
}

export function deduplicateSleepLogsByDate(logs: SleepLogEntry[]): SleepLogEntry[] {
  const byDate = new Map<
    string,
    { log: SleepLogEntry; updatedTs: number; createdTs: number }
  >();
  for (const l of logs || []) {
    if (!l || typeof l.date !== 'string' || !isValidCalendarDate(l.date)) continue;
    const cleanDate = l.date.trim();
    const updatedTs = parseTimestampMs(l.updatedAt);
    const createdTs = parseTimestampMs(l.createdAt);
    const nextPrimaryTs = updatedTs || createdTs;

    const prev = byDate.get(cleanDate);
    if (!prev) {
      byDate.set(cleanDate, {
        log: cleanDate === l.date ? l : { ...l, date: cleanDate },
        updatedTs,
        createdTs,
      });
      continue;
    }

    const prevPrimaryTs = prev.updatedTs || prev.createdTs;
    let shouldReplace = false;
    if (nextPrimaryTs > prevPrimaryTs) {
      shouldReplace = true;
    } else if (nextPrimaryTs === prevPrimaryTs) {
      if (updatedTs !== prev.updatedTs) {
        shouldReplace = updatedTs > prev.updatedTs;
      } else if (createdTs !== prev.createdTs) {
        shouldReplace = createdTs > prev.createdTs;
      } else {
        // Deterministic tie-breaker when timestamps are missing or identical:
        // prefer records with measurable sleep data; otherwise keep the later record in input order.
        const prevMeasurable = hasMeasurableSleepData(prev.log);
        const nextMeasurable = hasMeasurableSleepData(l);
        shouldReplace = nextMeasurable || !prevMeasurable;
      }
    }

    if (shouldReplace) {
      byDate.set(cleanDate, {
        log: {
          ...(prev.log.id && !l.id ? { id: prev.log.id } : {}),
          ...(prev.log.userId && !l.userId ? { userId: prev.log.userId } : {}),
          ...(prev.log.profileId && !l.profileId ? { profileId: prev.log.profileId } : {}),
          ...l,
          date: cleanDate,
        },
        updatedTs,
        createdTs,
      });
    }
  }
  return Array.from(byDate.values())
    .map((entry) => entry.log)
    .sort((a, b) => a.date.localeCompare(b.date));
}

export function filterSleepLogsByRange(
  logs: SleepLogEntry[],
  filterMode: SleepRangeFilter,
  customStart?: string,
  customEnd?: string,
  referenceDateStr?: string
): SleepLogEntry[] {
  if (!logs || logs.length === 0) return [];
  const sorted = deduplicateSleepLogsByDate(logs);
  if (sorted.length === 0) return [];

  if (filterMode === 'custom') {
    const start = isValidCalendarDate(customStart) ? customStart.trim() : '0000-01-01';
    const end = isValidCalendarDate(customEnd) ? customEnd.trim() : '9999-12-31';
    return sorted.filter((l) => l.date >= start && l.date <= end);
  }

  const days = filterMode === '7d' ? 7 : filterMode === '14d' ? 14 : 30;
  const anchor =
    referenceDateStr && isValidCalendarDate(referenceDateStr)
      ? referenceDateStr.trim()
      : sorted[sorted.length - 1].date;
  const cutoff = shiftDateString(anchor, -(days - 1));
  return sorted.filter((l) => l.date >= cutoff && l.date <= anchor);
}

export function aggregateSleepTrends(
  logs: SleepLogEntry[],
  baseline?: { baselineWakeTime?: string; baselineBedtime?: string; ageMonths?: number }
): SleepTrendSummary {
  const ageMonths = baseline?.ageMonths ?? 24;
  const recommendedSleepRangeHours = getRecommendedSleepRangeHours(ageMonths);

  const sorted = deduplicateSleepLogsByDate(logs || []);
  if (sorted.length === 0) {
    return {
      logsAnalyzed: 0,
      measurableLogsCount: 0,
      dateRange: null,
      avgBedtime: null,
      avgWakeTime: null,
      avgNightSleepMinutes: null,
      avgNapMinutes: null,
      avgTotalSleepMinutes: null,
      avgNightWakings: 0,
      bedtimeSpreadMinutes: 0,
      napDaysCount: 0,
      missedNapDaysCount: 0,
      unloggedNapDaysCount: 0,
      estimatedLogsCount: 0,
      wakingsDeltaRecentVsEarly: null,
      bedtimeShiftMinutesFromBaseline: null,
      wakeShiftMinutesFromBaseline: null,
      recommendedSleepRangeHours,
    };
  }

  const bedMinutes: number[] = [];
  const wakeMinutes: number[] = [];
  const overnightDurations: number[] = [];
  const napDurations: number[] = [];
  const completeDailyTotals: number[] = [];
  const wakingsValues: number[] = [];
  let measurableLogsCount = 0;
  let napDaysCount = 0;
  let missedNapDaysCount = 0;
  let unloggedNapDaysCount = 0;
  let estimatedLogsCount = 0;

  for (const log of sorted) {
    if (hasMeasurableSleepData(log)) measurableLogsCount++;
    if (log.isEstimated) estimatedLogsCount++;

    const uBed = unwrapBedtimeMinutes(log.bedtime);
    if (uBed !== null) bedMinutes.push(uBed);

    const wMin = parseClockMinutes(log.wakeTime);
    if (wMin !== null) wakeMinutes.push(wMin);

    const nightMin = computeOvernightMinutes(log.bedtime, log.wakeTime, log.fellAsleepTime);
    if (nightMin !== null) overnightDurations.push(nightMin);

    let knownNapForDay: number | null = null;
    if (log.napSkipped === true) {
      missedNapDaysCount++;
      knownNapForDay = 0;
    } else {
      const napMin = getEffectiveNapMinutes(log);
      if (napMin !== null && napMin > 0) {
        napDaysCount++;
        napDurations.push(napMin);
        knownNapForDay = napMin;
      } else if (
        (typeof log.napDurationMinutes === 'number' && log.napDurationMinutes === 0) ||
        (typeof log.napCount === 'number' && log.napCount === 0)
      ) {
        missedNapDaysCount++;
        knownNapForDay = 0;
      } else {
        unloggedNapDaysCount++;
      }
    }

    if (nightMin !== null && knownNapForDay !== null) {
      completeDailyTotals.push(nightMin + knownNapForDay);
    }

    if (typeof log.nightWakingsCount === 'number' && Number.isFinite(log.nightWakingsCount)) {
      wakingsValues.push(log.nightWakingsCount);
    }
  }

  const avgBedUnwrapped = bedMinutes.length > 0
    ? bedMinutes.reduce((a, b) => a + b, 0) / bedMinutes.length
    : null;
  const avgWakeNum = wakeMinutes.length > 0
    ? wakeMinutes.reduce((a, b) => a + b, 0) / wakeMinutes.length
    : null;

  const avgNightSleepMinutes = overnightDurations.length > 0
    ? Math.round(overnightDurations.reduce((a, b) => a + b, 0) / overnightDurations.length)
    : null;

  const avgNapMinutes = napDurations.length > 0
    ? Math.round(napDurations.reduce((a, b) => a + b, 0) / napDurations.length)
    : null;

  const avgTotalSleepMinutes = completeDailyTotals.length > 0
    ? Math.round(completeDailyTotals.reduce((a, b) => a + b, 0) / completeDailyTotals.length)
    : null;

  const bedtimeSpreadMinutes = bedMinutes.length >= 2
    ? Math.round(Math.max(...bedMinutes) - Math.min(...bedMinutes))
    : 0;

  const wakingsLogs = sorted.filter(
    (l) => typeof l.nightWakingsCount === 'number' && Number.isFinite(l.nightWakingsCount)
  );
  let wakingsDeltaRecentVsEarly: number | null = null;
  if (wakingsLogs.length >= 2) {
    const mid = Math.floor(wakingsLogs.length / 2);
    const early = wakingsLogs.slice(0, mid);
    const recent = wakingsLogs.slice(mid);
    const earlyAvg = early.reduce((acc, l) => acc + (l.nightWakingsCount || 0), 0) / early.length;
    const recentAvg = recent.reduce((acc, l) => acc + (l.nightWakingsCount || 0), 0) / recent.length;
    wakingsDeltaRecentVsEarly = Number((recentAvg - earlyAvg).toFixed(2));
  }

  let bedtimeShiftMinutesFromBaseline: number | null = null;
  if (avgBedUnwrapped !== null && baseline?.baselineBedtime) {
    const baseBed = unwrapBedtimeMinutes(baseline.baselineBedtime);
    if (baseBed !== null) {
      bedtimeShiftMinutesFromBaseline = Math.round(avgBedUnwrapped - baseBed);
    }
  }

  let wakeShiftMinutesFromBaseline: number | null = null;
  if (avgWakeNum !== null && baseline?.baselineWakeTime) {
    const baseWake = parseClockMinutes(baseline.baselineWakeTime);
    if (baseWake !== null) {
      wakeShiftMinutesFromBaseline = Math.round(avgWakeNum - baseWake);
    }
  }

  return {
    logsAnalyzed: sorted.length,
    measurableLogsCount,
    dateRange: { start: sorted[0].date, end: sorted[sorted.length - 1].date },
    avgBedtime: avgBedUnwrapped !== null ? formatClockMinutes(avgBedUnwrapped) : null,
    avgWakeTime: avgWakeNum !== null ? formatClockMinutes(avgWakeNum) : null,
    avgNightSleepMinutes,
    avgNapMinutes,
    avgTotalSleepMinutes,
    avgNightWakings: wakingsValues.length > 0
      ? Number((wakingsValues.reduce((a, b) => a + b, 0) / wakingsValues.length).toFixed(2))
      : 0,
    bedtimeSpreadMinutes,
    napDaysCount,
    missedNapDaysCount,
    unloggedNapDaysCount,
    estimatedLogsCount,
    wakingsDeltaRecentVsEarly,
    bedtimeShiftMinutesFromBaseline,
    wakeShiftMinutesFromBaseline,
    recommendedSleepRangeHours,
  };
}

/**
 * Generates descriptive, non-causal, non-diagnostic observations strictly from
 * actual logged records. Never invents missing days or claims medical certainty.
 */
export function generateSleepInsights(
  summary: SleepTrendSummary,
  logs: SleepLogEntry[],
  baseline?: { toddlerName?: string; ageMonths?: number }
): SleepInsightsResult {
  const childLabel = baseline?.toddlerName?.trim() || 'your child';
  const validDedupedLogs = deduplicateSleepLogsByDate(logs || []);
  const measurableLogs = validDedupedLogs.filter(hasMeasurableSleepData);

  if (validDedupedLogs.length < 2) {
    return {
      hasSufficientData: false,
      message: `Log at least 2 distinct daily sleep records for ${childLabel} in this date range to view factual sleep pattern observations. Missing days are never estimated automatically.`,
      insights: [],
    };
  }

  if (measurableLogs.length < 2) {
    return {
      hasSufficientData: false,
      message: `At least 2 logged days with measurable sleep data (such as bedtime, wake time, nap timing, or night wakings) for ${childLabel} are needed to view sleep pattern observations. Notes-only entries are excluded.`,
      insights: [],
    };
  }

  const insights: SleepInsight[] = [];
  const bedtimeCount = validDedupedLogs.filter((l) => parseClockMinutes(l.bedtime) !== null).length;

  if (bedtimeCount >= 2 && summary.bedtimeSpreadMinutes >= 45) {
    insights.push({
      id: 'bedtime-spread',
      category: 'schedule',
      title: 'Variable bedtime timing observed',
      observation: `Logged bedtimes across these ${summary.logsAnalyzed} recorded day(s) varied by ${summary.bedtimeSpreadMinutes} minutes (averaging ${summary.avgBedtime ?? 'N/A'}). Greater evening consistency often helps toddlers settle more predictably.`,
    });
  } else if (bedtimeCount >= 2 && summary.avgBedtime) {
    insights.push({
      id: 'bedtime-steady',
      category: 'schedule',
      title: 'Steady bedtime rhythm',
      observation: `Logged bedtimes stayed within a ${summary.bedtimeSpreadMinutes}-minute window (averaging ${summary.avgBedtime}), giving ${childLabel} a predictable evening cue.`,
    });
  }

  if (summary.wakingsDeltaRecentVsEarly !== null) {
    if (summary.wakingsDeltaRecentVsEarly <= -0.5) {
      insights.push({
        id: 'wakings-down',
        category: 'wakings',
        title: 'Fewer night wakings in recent entries',
        observation: `Recent logs averaged ${Math.abs(summary.wakingsDeltaRecentVsEarly)} fewer night wakings per night compared with earlier entries in this range (overall average ${summary.avgNightWakings}/night).`,
      });
    } else if (summary.wakingsDeltaRecentVsEarly >= 0.5) {
      insights.push({
        id: 'wakings-up',
        category: 'wakings',
        title: 'More frequent night wakings in recent entries',
        observation: `Recent logs show about ${summary.wakingsDeltaRecentVsEarly} more night wakings per night than earlier entries (overall average ${summary.avgNightWakings}/night). This pattern may reflect schedule drift, skipped naps, teething, or everyday changes noted in your logs.`,
      });
    }
  }

  if (summary.missedNapDaysCount > 0 && validDedupedLogs.length >= 3) {
    const unloggedCount = summary.unloggedNapDaysCount ?? 0;
    insights.push({
      id: 'nap-skips',
      category: 'naps',
      title: 'Mixed daytime nap days recorded',
      observation: `${summary.napDaysCount} of ${summary.logsAnalyzed} logged day(s) included a recorded nap${summary.avgNapMinutes ? ` averaging ${Math.floor(summary.avgNapMinutes / 60)}h ${summary.avgNapMinutes % 60}m` : ''}, while ${summary.missedNapDaysCount} day(s) had explicitly skipped naps${unloggedCount > 0 ? ` (${unloggedCount} day(s) unlogged)` : ''}.`,
    });
  }

  if (summary.avgTotalSleepMinutes !== null) {
    const avgHours = Number((summary.avgTotalSleepMinutes / 60).toFixed(1));
    const [minH, maxH] = summary.recommendedSleepRangeHours;
    if (avgHours < minH) {
      insights.push({
        id: 'duration-below',
        category: 'duration',
        title: 'Recorded sleep below typical age range',
        observation: `Based on entries with complete sleep-onset/bedtime and wake time, logged 24-hour sleep averaged ${avgHours} hours, compared with the typical ${minH}–${maxH} hour guidance range for ${baseline?.ageMonths ?? 24}-month toddlers. Consider reviewing bedtime timing or daytime rest if signs of tiredness appear.`,
      });
    } else {
      insights.push({
        id: 'duration-in-range',
        category: 'duration',
        title: 'Recorded sleep aligns with age guidance',
        observation: `Across complete entries, logged 24-hour sleep averaged ${avgHours} hours, sitting within the typical ${minH}–${maxH} hour guidance range.`,
      });
    }
  }

  if (summary.estimatedLogsCount > 0) {
    insights.push({
      id: 'estimated-note',
      category: 'data_quality',
      title: 'Includes parent-estimated entries',
      observation: `${summary.estimatedLogsCount} of ${summary.logsAnalyzed} record(s) in this range were marked as approximate estimates rather than exact clock timings.`,
    });
  }

  return {
    hasSufficientData: true,
    message: `Observational summary across ${summary.logsAnalyzed} logged day(s). These patterns are informational only and are not medical diagnoses.`,
    insights,
  };
}

export const CHILD_PROFILE_ALLOWED_KEYS = new Set([
  'id',
  'userId',
  'motherName',
  'toddlerName',
  'dateOfBirth',
  'ageMonths',
  'gender',
  'timezone',
  'status',
  'baselineWakeTime',
  'baselineBedtime',
  'baselineNaps',
  'napSchedule',
  'typicalNapDurationMinutes',
  'approxTotalDailySleepHours',
  'nightWakingFrequency',
  'typicalNightWakingDuration',
  'fallingAsleepMethod',
  'nightResettleMethod',
  'sleepEnvironment',
  'preferredStyle',
  'primaryChallenge',
  'latestPlanId',
  'currentSleepScore',
  'createdAt',
  'updatedAt',
]);

export const SLEEP_LOG_ALLOWED_KEYS = new Set([
  'id',
  'userId',
  'profileId',
  'date',
  'bedtime',
  'fellAsleepTime',
  'wakeTime',
  'nightWakingsCount',
  'nightWakingDurationMinutes',
  'neededParentAssistance',
  'napCount',
  'napStart',
  'napEnd',
  'napDurationMinutes',
  'napSkipped',
  'fallingAsleepBehavior',
  'resistedBedtime',
  'wokeCrying',
  'requiredComfort',
  'notableChanges',
  'resettledWith',
  'parentNotes',
  'parentFeeling',
  'followedRoutine',
  'isEstimated',
  'createdAt',
  'updatedAt',
]);

const CHECK_IN_TOP_LEVEL_KEYS = new Set([
  'profile',
  'logs',
  'parentFocus',
  'latestReview',
  'activeRecommendations',
]);

const CHECK_IN_LATEST_REVIEW_KEYS = new Set([
  'coachMode',
  'childContextSummary',
  'improvements',
  'areasNeedingAttention',
  'nextReviewSuggested',
]);

const CHECK_IN_ACTIVE_REC_KEYS = new Set([
  'id',
  'userId',
  'profileId',
  'title',
  'description',
  'status',
  'parentFeedback',
  'aiAction',
]);

const ALLOWED_CHECKIN_REC_STATUSES = new Set([
  'suggested',
  'accepted',
  'in_progress',
  'followed',
  'partially_followed',
  'not_followed',
  'paused',
  'completed',
  'superseded',
]);

const ALLOWED_CHECKIN_FEEDBACK = new Set([
  'working',
  'partly_working',
  'not_working',
  'not_tried',
  'need_help',
]);

const ALLOWED_COACH_ACTION_SET = new Set([
  'continue',
  'adjust',
  'pause',
  'reassess',
  'escalate',
]);

export function validateChildProfileInput(
  rawProfile: unknown,
  options?: {
    authenticatedUid?: string;
    requireId?: boolean;
  }
):
  | { ok: true; data: ChildProfileRecord }
  | { ok: false; status: 400 | 403; error: string } {
  if (!rawProfile || typeof rawProfile !== 'object' || Array.isArray(rawProfile)) {
    return { ok: false, status: 400, error: 'Child profile is required.' };
  }

  const p = rawProfile as Record<string, unknown>;
  const profileUnexpected = findUnexpectedKeys(p, CHILD_PROFILE_ALLOWED_KEYS);
  if (profileUnexpected.length > 0) {
    return {
      ok: false,
      status: 400,
      error: `Unsupported child profile field(s): ${profileUnexpected.join(', ')}.`,
    };
  }

  if (options?.requireId) {
    if (!isValidIdString(p.id)) {
      return { ok: false, status: 400, error: 'A valid child profile id is required.' };
    }
  } else if (p.id !== undefined && p.id !== '' && !isValidIdString(p.id)) {
    return { ok: false, status: 400, error: 'Invalid child profile identifier.' };
  }
  const profileId = typeof p.id === 'string' && p.id.trim() ? p.id.trim() : undefined;

  if (p.userId !== undefined && p.userId !== '') {
    if (!isValidIdString(p.userId)) {
      return { ok: false, status: 400, error: 'Invalid profile owner identifier.' };
    }
    if (options?.authenticatedUid && String(p.userId).trim() !== options.authenticatedUid) {
      return {
        ok: false,
        status: 403,
        error: 'Selected child profile does not belong to the signed-in parent account.',
      };
    }
  }
  if (!isValidTimestampLike(p.createdAt) || !isValidTimestampLike(p.updatedAt)) {
    return { ok: false, status: 400, error: 'Child profile contains an invalid timestamp format.' };
  }

  const stringLimits: Array<[string, number]> = [
    ['motherName', 120],
    ['toddlerName', 120],
    ['dateOfBirth', 20],
    ['timezone', 64],
    ['baselineWakeTime', 20],
    ['baselineBedtime', 20],
    ['napSchedule', 150],
    ['nightWakingFrequency', 120],
    ['typicalNightWakingDuration', 120],
    ['fallingAsleepMethod', 250],
    ['nightResettleMethod', 250],
    ['sleepEnvironment', 350],
    ['preferredStyle', 250],
    ['primaryChallenge', 1200],
    ['latestPlanId', 128],
  ];
  for (const [field, maxLen] of stringLimits) {
    if (p[field] !== undefined) {
      if (typeof p[field] !== 'string') {
        return { ok: false, status: 400, error: `Child profile "${field}" must be a string.` };
      }
      if ((p[field] as string).length > maxLen) {
        return {
          ok: false,
          status: 400,
          error: `Child profile "${field}" exceeds maximum length of ${maxLen}.`,
        };
      }
    }
  }

  const toddlerName = sanitizePromptText(p.toddlerName, 100);
  if (!toddlerName) {
    return { ok: false, status: 400, error: "Toddler's name is required." };
  }
  const motherName = sanitizePromptText(p.motherName, 100) || undefined;

  const rawGender = typeof p.gender === 'string' ? p.gender.trim().toLowerCase() : '';
  if (rawGender !== 'boy' && rawGender !== 'girl' && rawGender !== 'neutral') {
    return { ok: false, status: 400, error: 'Gender must be boy, girl, or neutral.' };
  }

  const ageMonths = typeof p.ageMonths === 'number' ? p.ageMonths : Number(p.ageMonths);
  if (!Number.isFinite(ageMonths) || ageMonths < 12 || ageMonths > 48) {
    return { ok: false, status: 400, error: 'Child age must be between 12 and 48 months.' };
  }

  let dateOfBirth: string | undefined;
  if (typeof p.dateOfBirth === 'string' && p.dateOfBirth.trim()) {
    if (!isValidCalendarDate(p.dateOfBirth)) {
      return { ok: false, status: 400, error: 'Profile dateOfBirth must be a valid YYYY-MM-DD calendar date.' };
    }
    dateOfBirth = p.dateOfBirth.trim();
  }

  let timezone = 'UTC';
  if (typeof p.timezone === 'string' && p.timezone.trim()) {
    if (!isValidIanaTimezone(p.timezone)) {
      return { ok: false, status: 400, error: 'Profile timezone must be a valid IANA timezone.' };
    }
    timezone = p.timezone.trim();
  }

  if (p.status !== undefined && p.status !== 'active' && p.status !== 'archived') {
    return { ok: false, status: 400, error: 'Profile status must be active or archived.' };
  }

  const baselineWakeTime = typeof p.baselineWakeTime === 'string' ? p.baselineWakeTime.trim() : '';
  const baselineBedtime = typeof p.baselineBedtime === 'string' ? p.baselineBedtime.trim() : '';
  if (
    (baselineWakeTime && !HHMM_REGEX.test(baselineWakeTime)) ||
    (baselineBedtime && !HHMM_REGEX.test(baselineBedtime))
  ) {
    return { ok: false, status: 400, error: 'Baseline wake time and bedtime must be valid HH:MM times.' };
  }

  const numericBounds: Array<[string, number, number]> = [
    ['baselineNaps', 0, 5],
    ['typicalNapDurationMinutes', 0, 360],
    ['approxTotalDailySleepHours', 2, 22],
    ['currentSleepScore', 0, 100],
  ];
  for (const [field, minVal, maxVal] of numericBounds) {
    if (p[field] !== undefined) {
      if (typeof p[field] !== 'number' || !Number.isFinite(p[field]) || (p[field] as number) < minVal || (p[field] as number) > maxVal) {
        return {
          ok: false,
          status: 400,
          error: `Child profile "${field}" must be between ${minVal} and ${maxVal}.`,
        };
      }
    }
  }

  if (typeof p.latestPlanId === 'string' && p.latestPlanId.trim() && !isValidIdString(p.latestPlanId)) {
    return { ok: false, status: 400, error: 'Invalid latestPlanId on child profile.' };
  }

  const profileStatus = p.status === 'active' || p.status === 'archived' ? p.status : undefined;

  return {
    ok: true,
    data: {
      ...(profileId ? { id: profileId } : {}),
      ...(typeof p.userId === 'string' && p.userId.trim() ? { userId: p.userId.trim() } : {}),
      ...(motherName ? { motherName } : {}),
      toddlerName,
      ...(dateOfBirth ? { dateOfBirth } : {}),
      ageMonths: Math.round(ageMonths),
      gender: rawGender,
      timezone,
      ...(profileStatus ? { status: profileStatus } : {}),
      baselineWakeTime: baselineWakeTime || '07:00',
      baselineBedtime: baselineBedtime || '20:00',
      ...(typeof p.baselineNaps === 'number' ? { baselineNaps: Math.round(p.baselineNaps) } : {}),
      ...(typeof p.napSchedule === 'string' && sanitizePromptText(p.napSchedule, 120)
        ? { napSchedule: sanitizePromptText(p.napSchedule, 120) }
        : {}),
      ...(typeof p.typicalNapDurationMinutes === 'number'
        ? { typicalNapDurationMinutes: Math.round(p.typicalNapDurationMinutes) }
        : {}),
      ...(typeof p.approxTotalDailySleepHours === 'number'
        ? { approxTotalDailySleepHours: Number(p.approxTotalDailySleepHours.toFixed(1)) }
        : {}),
      ...(typeof p.nightWakingFrequency === 'string' && sanitizePromptText(p.nightWakingFrequency, 100)
        ? { nightWakingFrequency: sanitizePromptText(p.nightWakingFrequency, 100) }
        : {}),
      ...(typeof p.typicalNightWakingDuration === 'string' && sanitizePromptText(p.typicalNightWakingDuration, 100)
        ? { typicalNightWakingDuration: sanitizePromptText(p.typicalNightWakingDuration, 100) }
        : {}),
      ...(typeof p.fallingAsleepMethod === 'string' && sanitizePromptText(p.fallingAsleepMethod, 200)
        ? { fallingAsleepMethod: sanitizePromptText(p.fallingAsleepMethod, 200) }
        : {}),
      ...(typeof p.nightResettleMethod === 'string' && sanitizePromptText(p.nightResettleMethod, 200)
        ? { nightResettleMethod: sanitizePromptText(p.nightResettleMethod, 200) }
        : {}),
      ...(typeof p.sleepEnvironment === 'string' && sanitizePromptText(p.sleepEnvironment, 300)
        ? { sleepEnvironment: sanitizePromptText(p.sleepEnvironment, 300) }
        : {}),
      preferredStyle: sanitizePromptText(p.preferredStyle, 200) || 'Balanced / Gentle approach',
      primaryChallenge: sanitizePromptText(p.primaryChallenge, 1000) || 'Ongoing sleep schedule consistency',
      ...(typeof p.latestPlanId === 'string' && p.latestPlanId.trim() ? { latestPlanId: p.latestPlanId.trim() } : {}),
      ...(typeof p.currentSleepScore === 'number' ? { currentSleepScore: Math.round(p.currentSleepScore) } : {}),
    },
  };
}

export function validateSleepLogInput(
  raw: unknown,
  options?: {
    strictKeys?: boolean;
    expectedProfileId?: string;
    expectedUserId?: string;
  }
):
  | { ok: true; data: SleepLogEntry }
  | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Invalid sleep log entry.' };
  }
  const body = raw as Record<string, unknown>;

  if (options?.strictKeys) {
    const unexpected = findUnexpectedKeys(body, SLEEP_LOG_ALLOWED_KEYS);
    if (unexpected.length > 0) {
      return { ok: false, error: `Unsupported sleep log field(s): ${unexpected.join(', ')}.` };
    }
  }

  if (body.id !== undefined && body.id !== '') {
    if (!isValidIdString(body.id)) {
      return { ok: false, error: 'Invalid sleep log record identifier.' };
    }
  }
  if (body.userId !== undefined && body.userId !== '') {
    if (!isValidIdString(body.userId)) {
      return { ok: false, error: 'Invalid user identifier in sleep log.' };
    }
    if (options?.expectedUserId && String(body.userId).trim() !== options.expectedUserId) {
      return { ok: false, error: 'Sleep log contains a conflicting userId.' };
    }
  }
  if (body.profileId !== undefined && body.profileId !== '') {
    if (!isValidIdString(body.profileId)) {
      return { ok: false, error: 'Invalid profileId in sleep log.' };
    }
    if (options?.expectedProfileId && String(body.profileId).trim() !== options.expectedProfileId) {
      return { ok: false, error: 'Sleep log belongs to a different child profile.' };
    }
  }
  if (!isValidTimestampLike(body.createdAt) || !isValidTimestampLike(body.updatedAt)) {
    return { ok: false, error: 'Sleep log contains an invalid timestamp format.' };
  }

  const date = typeof body.date === 'string' ? body.date.trim() : '';
  if (!isValidCalendarDate(date)) {
    return { ok: false, error: 'Log date must be a valid calendar date in YYYY-MM-DD format.' };
  }

  if (body.wakeTime !== undefined && typeof body.wakeTime !== 'string') {
    return { ok: false, error: 'Wake time must be a string.' };
  }
  const wakeTime = typeof body.wakeTime === 'string' ? body.wakeTime.trim() : '';
  if (wakeTime && !HHMM_REGEX.test(wakeTime)) {
    return { ok: false, error: 'Wake time must be a valid HH:MM time or left blank.' };
  }

  if (body.bedtime !== undefined && typeof body.bedtime !== 'string') {
    return { ok: false, error: 'Bedtime must be a string.' };
  }
  const bedtime = typeof body.bedtime === 'string' ? body.bedtime.trim() : '';
  if (bedtime && !HHMM_REGEX.test(bedtime)) {
    return { ok: false, error: 'Bedtime must be a valid HH:MM time or left blank.' };
  }

  if (body.fellAsleepTime !== undefined && typeof body.fellAsleepTime !== 'string') {
    return { ok: false, error: 'Fell-asleep time must be a string.' };
  }
  const fellAsleepTime = typeof body.fellAsleepTime === 'string' ? body.fellAsleepTime.trim() : '';
  if (fellAsleepTime && !HHMM_REGEX.test(fellAsleepTime)) {
    return { ok: false, error: 'Fell-asleep time must be a valid HH:MM time or left blank.' };
  }

  if (body.napSkipped !== undefined && typeof body.napSkipped !== 'boolean') {
    return { ok: false, error: 'napSkipped must be a boolean.' };
  }
  const napSkipped = body.napSkipped === true;

  if (body.napStart !== undefined && typeof body.napStart !== 'string') {
    return { ok: false, error: 'Nap start time must be a string.' };
  }
  if (body.napEnd !== undefined && typeof body.napEnd !== 'string') {
    return { ok: false, error: 'Nap end time must be a string.' };
  }
  const napStart = napSkipped ? '' : (typeof body.napStart === 'string' ? body.napStart.trim() : '');
  const napEnd = napSkipped ? '' : (typeof body.napEnd === 'string' ? body.napEnd.trim() : '');

  if ((napStart && !HHMM_REGEX.test(napStart)) || (napEnd && !HHMM_REGEX.test(napEnd))) {
    return { ok: false, error: 'Nap start and end times must be valid HH:MM times.' };
  }
  if ((napStart && !napEnd) || (!napStart && napEnd)) {
    return { ok: false, error: 'Provide both nap start and nap end times, mark nap as skipped, or leave both blank.' };
  }
  if (napStart && napEnd && computeNapMinutes(napStart, napEnd) === null) {
    return { ok: false, error: 'Nap end time must be after nap start time (within 6 hours).' };
  }

  let napDurationMinutes: number | undefined;
  if (!napSkipped) {
    const computedNap = computeNapMinutes(napStart, napEnd);
    if (computedNap !== null) {
      napDurationMinutes = computedNap;
    } else if (body.napDurationMinutes !== undefined && body.napDurationMinutes !== '') {
      const nDur = Number(body.napDurationMinutes);
      if (!Number.isFinite(nDur) || nDur < 0 || nDur > 360) {
        return { ok: false, error: 'Nap duration must be between 0 and 360 minutes.' };
      }
      napDurationMinutes = Math.round(nDur);
    }
  } else {
    napDurationMinutes = 0;
  }

  let napCount: number | undefined;
  if (napSkipped) {
    napCount = 0;
  } else if (body.napCount !== undefined && body.napCount !== '') {
    const nc = Number(body.napCount);
    if (!Number.isFinite(nc) || nc < 0 || nc > 5) {
      return { ok: false, error: 'Nap count must be between 0 and 5.' };
    }
    napCount = Math.round(nc);
  } else if (napStart && napEnd) {
    napCount = 1;
  }

  let nightWakingsCount: number | undefined;
  if (body.nightWakingsCount !== undefined && body.nightWakingsCount !== '') {
    const nwc = typeof body.nightWakingsCount === 'number'
      ? body.nightWakingsCount
      : Number(body.nightWakingsCount);
    if (!Number.isFinite(nwc) || nwc < 0 || nwc > 15) {
      return { ok: false, error: 'Night wakings must be between 0 and 15.' };
    }
    nightWakingsCount = Math.round(nwc);
  }

  let nightWakingDurationMinutes: number | undefined;
  if (body.nightWakingDurationMinutes !== undefined && body.nightWakingDurationMinutes !== '') {
    const nwd = Number(body.nightWakingDurationMinutes);
    if (!Number.isFinite(nwd) || nwd < 0 || nwd > 600) {
      return { ok: false, error: 'Night waking duration must be between 0 and 600 minutes.' };
    }
    nightWakingDurationMinutes = Math.round(nwd);
  }

  if (
    body.neededParentAssistance !== undefined &&
    body.neededParentAssistance !== '' &&
    body.neededParentAssistance !== 'yes' &&
    body.neededParentAssistance !== 'no' &&
    body.neededParentAssistance !== 'unsure'
  ) {
    return { ok: false, error: 'Invalid neededParentAssistance value.' };
  }
  const neededParentAssistance =
    body.neededParentAssistance === 'yes' ||
    body.neededParentAssistance === 'no' ||
    body.neededParentAssistance === 'unsure'
      ? body.neededParentAssistance
      : undefined;

  if (
    body.parentFeeling !== undefined &&
    body.parentFeeling !== '' &&
    body.parentFeeling !== 'calm' &&
    body.parentFeeling !== 'hopeful' &&
    body.parentFeeling !== 'tired' &&
    body.parentFeeling !== 'stressed' &&
    body.parentFeeling !== 'overwhelmed'
  ) {
    return { ok: false, error: 'Invalid parentFeeling value.' };
  }
  const parentFeeling =
    body.parentFeeling === 'calm' ||
    body.parentFeeling === 'hopeful' ||
    body.parentFeeling === 'tired' ||
    body.parentFeeling === 'stressed' ||
    body.parentFeeling === 'overwhelmed'
      ? body.parentFeeling
      : undefined;

  if (
    body.followedRoutine !== undefined &&
    body.followedRoutine !== '' &&
    body.followedRoutine !== 'yes' &&
    body.followedRoutine !== 'mostly' &&
    body.followedRoutine !== 'no'
  ) {
    return { ok: false, error: 'Invalid followedRoutine value.' };
  }
  const followedRoutine =
    body.followedRoutine === 'yes' ||
    body.followedRoutine === 'mostly' ||
    body.followedRoutine === 'no'
      ? body.followedRoutine
      : undefined;

  for (const boolField of ['resistedBedtime', 'wokeCrying', 'requiredComfort', 'isEstimated'] as const) {
    if (body[boolField] !== undefined && typeof body[boolField] !== 'boolean') {
      return { ok: false, error: `${boolField} must be a boolean.` };
    }
  }

  const textBounds: Array<[string, number]> = [
    ['fallingAsleepBehavior', 250],
    ['notableChanges', 350],
    ['resettledWith', 350],
    ['parentNotes', 600],
  ];
  for (const [field, maxLen] of textBounds) {
    if (body[field] !== undefined) {
      if (typeof body[field] !== 'string') {
        return { ok: false, error: `${field} must be a string.` };
      }
      if ((body[field] as string).length > maxLen) {
        return { ok: false, error: `${field} exceeds maximum length.` };
      }
    }
  }

  const fallingAsleepBehavior = sanitizePromptText(body.fallingAsleepBehavior, 200);
  const notableChanges = sanitizePromptText(body.notableChanges, 300);
  const resettledWith = sanitizePromptText(body.resettledWith, 300);
  const parentNotes = sanitizePromptText(body.parentNotes, 500);

  const hasAtLeastOneObservation = Boolean(
    wakeTime ||
      bedtime ||
      fellAsleepTime ||
      (napStart && napEnd) ||
      napSkipped ||
      napDurationMinutes !== undefined ||
      nightWakingsCount !== undefined ||
      parentNotes ||
      notableChanges ||
      fallingAsleepBehavior
  );

  if (!hasAtLeastOneObservation) {
    return {
      ok: false,
      error: 'Enter at least one sleep time, nap status, night waking count, or observation before saving.',
    };
  }

  return {
    ok: true,
    data: {
      ...(typeof body.id === 'string' && body.id.trim() ? { id: body.id.trim() } : {}),
      ...(typeof body.userId === 'string' && body.userId.trim() ? { userId: body.userId.trim() } : {}),
      ...(typeof body.profileId === 'string' && body.profileId.trim() ? { profileId: body.profileId.trim() } : {}),
      date,
      ...(wakeTime ? { wakeTime } : {}),
      ...(bedtime ? { bedtime } : {}),
      ...(fellAsleepTime ? { fellAsleepTime } : {}),
      ...(nightWakingsCount !== undefined ? { nightWakingsCount } : {}),
      ...(nightWakingDurationMinutes !== undefined ? { nightWakingDurationMinutes } : {}),
      ...(neededParentAssistance ? { neededParentAssistance } : {}),
      ...(napCount !== undefined ? { napCount } : {}),
      ...(napStart ? { napStart } : {}),
      ...(napEnd ? { napEnd } : {}),
      ...(napDurationMinutes !== undefined ? { napDurationMinutes } : {}),
      ...(napSkipped ? { napSkipped: true } : { napSkipped: false }),
      ...(fallingAsleepBehavior ? { fallingAsleepBehavior } : {}),
      ...(typeof body.resistedBedtime === 'boolean' ? { resistedBedtime: body.resistedBedtime } : {}),
      ...(typeof body.wokeCrying === 'boolean' ? { wokeCrying: body.wokeCrying } : {}),
      ...(typeof body.requiredComfort === 'boolean' ? { requiredComfort: body.requiredComfort } : {}),
      ...(notableChanges ? { notableChanges } : {}),
      ...(resettledWith ? { resettledWith } : {}),
      ...(parentNotes ? { parentNotes } : {}),
      ...(parentFeeling ? { parentFeeling } : {}),
      ...(followedRoutine ? { followedRoutine } : {}),
      ...(typeof body.isEstimated === 'boolean' ? { isEstimated: body.isEstimated } : {}),
    },
  };
}

export function validateAdaptiveCheckInPayload(
  raw: unknown,
  authenticatedUid?: string,
  options?: { requireProfileId?: boolean }
):
  | { ok: true; data: AdaptiveCheckInInputs }
  | { ok: false; status?: 400 | 403; error: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, status: 400, error: 'Invalid check-in request payload.' };
  }

  const body = raw as Record<string, unknown>;
  const topUnexpected = findUnexpectedKeys(body, CHECK_IN_TOP_LEVEL_KEYS);
  if (topUnexpected.length > 0) {
    return {
      ok: false,
      status: 400,
      error: `Unsupported field(s) in check-in payload: ${topUnexpected.join(', ')}.`,
    };
  }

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

  if (!Array.isArray(body.logs) || body.logs.length === 0) {
    return { ok: false, status: 400, error: 'Log at least 1 recent sleep day before generating an adaptive adjustment.' };
  }
  if (body.logs.length > 14) {
    return { ok: false, status: 400, error: 'Adaptive check-in accepts up to 14 recent sleep logs at a time.' };
  }

  const validatedLogs: SleepLogEntry[] = [];
  const seenLogIds = new Set<string>();
  const seenLogProfileIds = new Set<string>();

  for (let i = 0; i < body.logs.length; i++) {
    const check = validateSleepLogInput(body.logs[i], {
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
        return { ok: false, status: 400, error: `Duplicate sleep log identifier detected (${check.data.id}).` };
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

  if (body.parentFocus !== undefined) {
    if (typeof body.parentFocus !== 'string') {
      return { ok: false, status: 400, error: 'parentFocus must be a string.' };
    }
    if (body.parentFocus.length > 600) {
      return { ok: false, status: 400, error: 'parentFocus exceeds maximum length of 600 characters.' };
    }
  }
  const parentFocus = sanitizePromptText(body.parentFocus, 500) || 'Optimising schedule consistency and reducing night wakings';

  let latestReview: AdaptiveCheckInReviewContext | null = null;
  if (body.latestReview !== undefined && body.latestReview !== null) {
    if (typeof body.latestReview !== 'object' || Array.isArray(body.latestReview)) {
      return { ok: false, status: 400, error: 'latestReview must be an object.' };
    }
    const lr = body.latestReview as Record<string, unknown>;
    const lrUnexpected = findUnexpectedKeys(lr, CHECK_IN_LATEST_REVIEW_KEYS);
    if (lrUnexpected.length > 0) {
      return { ok: false, status: 400, error: `Unsupported field(s) in latestReview: ${lrUnexpected.join(', ')}.` };
    }
    if (lr.coachMode !== undefined && (typeof lr.coachMode !== 'string' || !ALLOWED_COACH_ACTION_SET.has(lr.coachMode))) {
      return { ok: false, status: 400, error: 'latestReview.coachMode is invalid.' };
    }
    if (lr.childContextSummary !== undefined && typeof lr.childContextSummary !== 'string') {
      return { ok: false, status: 400, error: 'latestReview.childContextSummary must be a string.' };
    }
    if (lr.nextReviewSuggested !== undefined && typeof lr.nextReviewSuggested !== 'string') {
      return { ok: false, status: 400, error: 'latestReview.nextReviewSuggested must be a string.' };
    }
    if (lr.improvements !== undefined && (!Array.isArray(lr.improvements) || lr.improvements.length > 6 || lr.improvements.some((x) => typeof x !== 'string'))) {
      return { ok: false, status: 400, error: 'latestReview.improvements must be an array of up to 6 strings.' };
    }
    if (
      lr.areasNeedingAttention !== undefined &&
      (!Array.isArray(lr.areasNeedingAttention) ||
        lr.areasNeedingAttention.length > 6 ||
        lr.areasNeedingAttention.some((x) => typeof x !== 'string'))
    ) {
      return { ok: false, status: 400, error: 'latestReview.areasNeedingAttention must be an array of up to 6 strings.' };
    }
    const summary = sanitizePromptText(lr.childContextSummary, 600);
    if (summary) {
      latestReview = {
        coachMode: sanitizePromptText(lr.coachMode, 32) || undefined,
        childContextSummary: summary,
        improvements: Array.isArray(lr.improvements)
          ? lr.improvements.slice(0, 4).map((x) => sanitizePromptText(x, 200)).filter(Boolean)
          : undefined,
        areasNeedingAttention: Array.isArray(lr.areasNeedingAttention)
          ? lr.areasNeedingAttention.slice(0, 4).map((x) => sanitizePromptText(x, 200)).filter(Boolean)
          : undefined,
        nextReviewSuggested: sanitizePromptText(lr.nextReviewSuggested, 200) || undefined,
      };
    }
  }

  const activeRecommendations: AdaptiveCheckInRecommendationContext[] = [];
  if (body.activeRecommendations !== undefined) {
    if (!Array.isArray(body.activeRecommendations)) {
      return { ok: false, status: 400, error: 'activeRecommendations must be an array.' };
    }
    if (body.activeRecommendations.length > 5) {
      return { ok: false, status: 400, error: 'activeRecommendations accepts up to 5 recommendations.' };
    }
    const seenRecIds = new Set<string>();
    for (const item of body.activeRecommendations) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) {
        return { ok: false, status: 400, error: 'Each activeRecommendation must be an object.' };
      }
      const r = item as Record<string, unknown>;
      const recUnexpected = findUnexpectedKeys(r, CHECK_IN_ACTIVE_REC_KEYS);
      if (recUnexpected.length > 0) {
        return { ok: false, status: 400, error: `Unsupported field(s) in activeRecommendations: ${recUnexpected.join(', ')}.` };
      }
      if (r.id !== undefined) {
        if (!isValidIdString(r.id)) {
          return { ok: false, status: 400, error: 'Invalid recommendation id in activeRecommendations.' };
        }
        if (seenRecIds.has(String(r.id))) {
          return { ok: false, status: 400, error: `Duplicate recommendation id in activeRecommendations (${r.id}).` };
        }
        seenRecIds.add(String(r.id));
      }
      if (r.userId !== undefined) {
        if (!isValidIdString(r.userId)) {
          return { ok: false, status: 400, error: 'activeRecommendations contains an invalid userId.' };
        }
        if (authenticatedUid && String(r.userId) !== authenticatedUid) {
          return { ok: false, status: 403, error: 'activeRecommendations contains a conflicting userId.' };
        }
      }
      if (r.profileId !== undefined) {
        if (!isValidIdString(r.profileId) || (profileId && String(r.profileId) !== profileId)) {
          return { ok: false, status: 400, error: 'activeRecommendations contains a mismatched profileId.' };
        }
      }
      if (typeof r.status !== 'string' || !ALLOWED_CHECKIN_REC_STATUSES.has(r.status)) {
        return { ok: false, status: 400, error: 'activeRecommendations contains an invalid recommendation status.' };
      }
      if (r.parentFeedback !== undefined && (typeof r.parentFeedback !== 'string' || !ALLOWED_CHECKIN_FEEDBACK.has(r.parentFeedback))) {
        return { ok: false, status: 400, error: 'activeRecommendations contains an invalid parentFeedback value.' };
      }
      if (r.aiAction !== undefined && (typeof r.aiAction !== 'string' || !ALLOWED_COACH_ACTION_SET.has(r.aiAction))) {
        return { ok: false, status: 400, error: 'activeRecommendations contains an invalid aiAction value.' };
      }
      const title = sanitizePromptText(r.title, 120);
      const description = sanitizePromptText(r.description, 320);
      if (!title || !description) {
        return { ok: false, status: 400, error: 'Each activeRecommendation requires a non-empty title and description.' };
      }
      activeRecommendations.push({
        title,
        description,
        status: r.status,
        parentFeedback: typeof r.parentFeedback === 'string' ? r.parentFeedback : undefined,
        aiAction: typeof r.aiAction === 'string' ? r.aiAction : undefined,
      });
    }
  }

  return {
    ok: true,
    data: {
      profile: {
        ...cleanProfile,
        motherName: cleanProfile.motherName || 'Parent',
      },
      logs: validatedLogs,
      parentFocus,
      ...(latestReview ? { latestReview } : {}),
      ...(activeRecommendations.length > 0 ? { activeRecommendations } : {}),
    },
  };
}
