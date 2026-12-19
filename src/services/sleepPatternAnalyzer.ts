import {
  ChildProfileRecord,
  SleepLogEntry,
  SleepTrendSummary,
  aggregateSleepTrends,
  computeOvernightMinutes,
  deduplicateSleepLogsByDate,
  filterSleepLogsByRange,
  formatClockMinutes,
  getEffectiveNapMinutes,
  getRecommendedSleepRangeHours,
  getTodayDateString,
  hasMeasurableSleepData,
  parseClockMinutes,
  shiftDateString,
  unwrapBedtimeMinutes,
} from '../utils/sleepProfileAnalytics.ts';
import { isValidCalendarDate } from '../utils/sleepValidation.ts';

export { deduplicateSleepLogsByDate };

export type AnalysisPeriodKey =
  | 'last_7_days'
  | 'previous_7_days'
  | 'last_14_days'
  | 'last_30_days';

export type BedtimeConsistencyLevel =
  | 'consistent'
  | 'moderate'
  | 'variable'
  | 'insufficient_data';

export interface PeriodComparisonMetrics {
  bedtimeChangeMinutes: number | null;
  wakeTimeChangeMinutes: number | null;
  napDurationChangeMinutes: number | null;
  totalSleepChangeMinutes: number | null;
  nightWakingChange: number | null;
}

export interface PeriodSleepMetrics {
  period: AnalysisPeriodKey;
  windowStart: string;
  windowEnd: string;
  recordsAnalysed: number;
  sufficientData: boolean;
  insufficientReason: string | null;
  completeBedtimeCount: number;
  completeWakeTimeCount: number;
  completeNightDurationCount: number;
  napRecordedCount: number;
  napSkippedCount: number;
  napMissingCount: number;
  nightWakingCountRecords: number;
  nightWakingDurationRecords: number;
  estimatedRecordsCount: number;
  averageBedtime: string | null;
  averageWakeTime: string | null;
  averageNapDurationMinutes: number | null;
  averageEstimatedTotalDailySleepMinutes: number | null;
  averageNightWakings: number | null;
  averageNightWakingDurationMinutes: number | null;
  bedtimeConsistency: BedtimeConsistencyLevel;
  bedtimeSpreadMinutes: number | null;
  routineAdherence: {
    yes: number;
    mostly: number;
    no: number;
    unreported: number;
  };
  qualitativeSummary: {
    resistedBedtimeCount: number;
    wokeCryingCount: number;
    requiredComfortCount: number;
    parentAssistanceYesCount: number;
  };
  comparisonWithPreviousPeriod: PeriodComparisonMetrics | null;
}

export interface SleepPatternAnalysisReport {
  timezone: string;
  anchorDate: string;
  ageMonths: number;
  recommendedSleepRangeHours: [number, number];
  totalLogsAvailable: number;
  last7Days: PeriodSleepMetrics;
  previous7Days: PeriodSleepMetrics;
  last14Days: PeriodSleepMetrics;
  last30Days: PeriodSleepMetrics;
  comparison7dVsBaseline: PeriodComparisonMetrics | null;
}

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function classifyBedtimeConsistency(spreadMinutes: number | null, count: number): BedtimeConsistencyLevel {
  if (spreadMinutes === null || count < 2) return 'insufficient_data';
  if (spreadMinutes <= 30) return 'consistent';
  if (spreadMinutes <= 60) return 'moderate';
  return 'variable';
}



function computePeriodSlice(
  period: AnalysisPeriodKey,
  windowStart: string,
  windowEnd: string,
  allLogs: SleepLogEntry[]
): PeriodSleepMetrics {
  const logs = allLogs
    .filter((l) => isValidCalendarDate(l.date) && l.date >= windowStart && l.date <= windowEnd)
    .sort((a, b) => a.date.localeCompare(b.date));

  const bedMinutes: number[] = [];
  const wakeMinutes: number[] = [];
  const napDurations: number[] = [];
  const dailyTotals: number[] = [];
  const wakingsCounts: number[] = [];
  const wakingDurations: number[] = [];
  const overnightMinutesList: number[] = [];

  let napRecordedCount = 0;
  let napSkippedCount = 0;
  let napMissingCount = 0;
  let estimatedRecordsCount = 0;

  const routineAdherence = {
    yes: 0,
    mostly: 0,
    no: 0,
    unreported: 0,
  };
  const qualitativeSummary = {
    resistedBedtimeCount: 0,
    wokeCryingCount: 0,
    requiredComfortCount: 0,
    parentAssistanceYesCount: 0,
  };

  for (const log of logs) {
    if (log.isEstimated) estimatedRecordsCount++;
    if (log.resistedBedtime) qualitativeSummary.resistedBedtimeCount++;
    if (log.wokeCrying) qualitativeSummary.wokeCryingCount++;
    if (log.requiredComfort) qualitativeSummary.requiredComfortCount++;
    if (log.neededParentAssistance === 'yes') qualitativeSummary.parentAssistanceYesCount++;

    if (log.followedRoutine === 'yes') routineAdherence.yes++;
    else if (log.followedRoutine === 'mostly') routineAdherence.mostly++;
    else if (log.followedRoutine === 'no') routineAdherence.no++;
    else routineAdherence.unreported++;

    const uBed = unwrapBedtimeMinutes(log.bedtime);
    if (uBed !== null) bedMinutes.push(uBed);

    const wMin = parseClockMinutes(log.wakeTime);
    if (wMin !== null) wakeMinutes.push(wMin);

    const overnight = computeOvernightMinutes(log.bedtime, log.wakeTime, log.fellAsleepTime);
    if (overnight !== null) overnightMinutesList.push(overnight);

    let napMinForDay: number | null = null;
    if (log.napSkipped === true) {
      napSkippedCount++;
      napMinForDay = 0;
    } else {
      const effNap = getEffectiveNapMinutes(log);
      if (effNap !== null && effNap > 0) {
        napRecordedCount++;
        napDurations.push(effNap);
        napMinForDay = effNap;
      } else if (
        (typeof log.napDurationMinutes === 'number' && log.napDurationMinutes === 0) ||
        (typeof log.napCount === 'number' && log.napCount === 0)
      ) {
        napSkippedCount++;
        napMinForDay = 0;
      } else {
        napMissingCount++;
      }
    }

    // Only include a day in estimated total daily sleep when overnight sleep is known
    // and nap is either explicitly recorded OR explicitly skipped (never fabricate missing nap values)
    if (overnight !== null && napMinForDay !== null) {
      dailyTotals.push(overnight + napMinForDay);
    }

    if (typeof log.nightWakingsCount === 'number' && Number.isFinite(log.nightWakingsCount)) {
      wakingsCounts.push(log.nightWakingsCount);
    }
    if (typeof log.nightWakingDurationMinutes === 'number' && Number.isFinite(log.nightWakingDurationMinutes)) {
      wakingDurations.push(log.nightWakingDurationMinutes);
    }
  }

  const avgBedUnwrapped =
    bedMinutes.length > 0 ? bedMinutes.reduce((a, b) => a + b, 0) / bedMinutes.length : null;
  const avgWakeNum =
    wakeMinutes.length > 0 ? wakeMinutes.reduce((a, b) => a + b, 0) / wakeMinutes.length : null;

  const bedtimeSpreadMinutes =
    bedMinutes.length >= 2 ? Math.round(Math.max(...bedMinutes) - Math.min(...bedMinutes)) : null;

  // Include days with complete overnight + known nap/skip; if partial days only have overnight and zero naps logged across all records, compute overnight baseline as partial estimate only when napSkipped/recorded exists
  const averageEstimatedTotalDailySleepMinutes =
    dailyTotals.length > 0
      ? Math.round(dailyTotals.reduce((a, b) => a + b, 0) / dailyTotals.length)
      : null;

  const averageNapDurationMinutes =
    napDurations.length > 0
      ? Math.round(napDurations.reduce((a, b) => a + b, 0) / napDurations.length)
      : null;

  const averageNightWakings =
    wakingsCounts.length > 0
      ? Number((wakingsCounts.reduce((a, b) => a + b, 0) / wakingsCounts.length).toFixed(2))
      : null;

  const averageNightWakingDurationMinutes =
    wakingDurations.length > 0
      ? Math.round(wakingDurations.reduce((a, b) => a + b, 0) / wakingDurations.length)
      : null;

  const measurableRecordsCount = logs.filter(hasMeasurableSleepData).length;
  const sufficientData = logs.length >= 2 && measurableRecordsCount >= 2;
  const insufficientReason =
    logs.length === 0
      ? `No sleep records exist between ${windowStart} and ${windowEnd}.`
      : logs.length === 1
        ? `Only 1 sleep record exists between ${windowStart} and ${windowEnd}; at least 2–3 records are needed to observe a reliable pattern.`
        : measurableRecordsCount < 2
          ? `${logs.length} sleep records exist between ${windowStart} and ${windowEnd}, but only ${measurableRecordsCount} contain measurable sleep metrics (bedtime, wake time, sleep onset, nap timing, or night wakings).`
          : null;

  return {
    period,
    windowStart,
    windowEnd,
    recordsAnalysed: logs.length,
    sufficientData,
    insufficientReason,
    completeBedtimeCount: bedMinutes.length,
    completeWakeTimeCount: wakeMinutes.length,
    completeNightDurationCount: overnightMinutesList.length,
    napRecordedCount,
    napSkippedCount,
    napMissingCount,
    nightWakingCountRecords: wakingsCounts.length,
    nightWakingDurationRecords: wakingDurations.length,
    estimatedRecordsCount,
    averageBedtime: avgBedUnwrapped !== null ? formatClockMinutes(avgBedUnwrapped) : null,
    averageWakeTime: avgWakeNum !== null ? formatClockMinutes(avgWakeNum) : null,
    averageNapDurationMinutes,
    averageEstimatedTotalDailySleepMinutes,
    averageNightWakings,
    averageNightWakingDurationMinutes,
    bedtimeConsistency: classifyBedtimeConsistency(bedtimeSpreadMinutes, bedMinutes.length),
    bedtimeSpreadMinutes,
    routineAdherence,
    qualitativeSummary,
    comparisonWithPreviousPeriod: null,
  };
}

function comparePeriods(
  recent: PeriodSleepMetrics,
  previous: PeriodSleepMetrics
): PeriodComparisonMetrics | null {
  if (recent.recordsAnalysed === 0 || previous.recordsAnalysed === 0) {
    return null;
  }

  const rBed = recent.averageBedtime ? unwrapBedtimeMinutes(recent.averageBedtime) : null;
  const pBed = previous.averageBedtime ? unwrapBedtimeMinutes(previous.averageBedtime) : null;
  const bedtimeChangeMinutes = rBed !== null && pBed !== null ? Math.round(rBed - pBed) : null;

  const rWake = recent.averageWakeTime ? parseClockMinutes(recent.averageWakeTime) : null;
  const pWake = previous.averageWakeTime ? parseClockMinutes(previous.averageWakeTime) : null;
  const wakeTimeChangeMinutes = rWake !== null && pWake !== null ? Math.round(rWake - pWake) : null;

  const napDurationChangeMinutes =
    recent.averageNapDurationMinutes !== null && previous.averageNapDurationMinutes !== null
      ? recent.averageNapDurationMinutes - previous.averageNapDurationMinutes
      : null;

  const totalSleepChangeMinutes =
    recent.averageEstimatedTotalDailySleepMinutes !== null &&
    previous.averageEstimatedTotalDailySleepMinutes !== null
      ? recent.averageEstimatedTotalDailySleepMinutes -
        previous.averageEstimatedTotalDailySleepMinutes
      : null;

  const nightWakingChange =
    recent.averageNightWakings !== null && previous.averageNightWakings !== null
      ? Number((recent.averageNightWakings - previous.averageNightWakings).toFixed(2))
      : null;

  return {
    bedtimeChangeMinutes,
    wakeTimeChangeMinutes,
    napDurationChangeMinutes,
    totalSleepChangeMinutes,
    nightWakingChange,
  };
}

/**
 * Deterministic backend pattern analyser (`SleepPatternAnalyzer`).
 * Performs all numeric averages, bedtime consistency, midnight wraparound,
 * and period-over-period deltas cleanly before Gemini is called.
 */
export function analyzeSleepPatterns(
  logs: SleepLogEntry[],
  profile: Pick<
    ChildProfileRecord,
    | 'ageMonths'
    | 'timezone'
    | 'baselineBedtime'
    | 'baselineWakeTime'
    | 'typicalNapDurationMinutes'
    | 'approxTotalDailySleepHours'
  >,
  anchorDateOverride?: string
): SleepPatternAnalysisReport {
  const timezone = profile.timezone?.trim() || 'UTC';
  const validLogs = deduplicateSleepLogsByDate(logs);

  const todayStr = getTodayDateString(timezone);
  const anchorDate =
    anchorDateOverride && isValidCalendarDate(anchorDateOverride)
      ? anchorDateOverride.trim()
      : todayStr;

  const last7Start = shiftDateString(anchorDate, -6);
  const prev7End = shiftDateString(last7Start, -1);
  const prev7Start = shiftDateString(prev7End, -6);
  const last14Start = shiftDateString(anchorDate, -13);
  const last30Start = shiftDateString(anchorDate, -29);

  const last7Days = computePeriodSlice('last_7_days', last7Start, anchorDate, validLogs);
  const previous7Days = computePeriodSlice('previous_7_days', prev7Start, prev7End, validLogs);
  const last14Days = computePeriodSlice('last_14_days', last14Start, anchorDate, validLogs);
  const last30Days = computePeriodSlice('last_30_days', last30Start, anchorDate, validLogs);

  last7Days.comparisonWithPreviousPeriod = comparePeriods(last7Days, previous7Days);

  let comparison7dVsBaseline: PeriodComparisonMetrics | null = null;
  if (last7Days.recordsAnalysed > 0) {
    const rBed = last7Days.averageBedtime ? unwrapBedtimeMinutes(last7Days.averageBedtime) : null;
    const bBed = profile.baselineBedtime ? unwrapBedtimeMinutes(profile.baselineBedtime) : null;
    const rWake = last7Days.averageWakeTime ? parseClockMinutes(last7Days.averageWakeTime) : null;
    const bWake = profile.baselineWakeTime ? parseClockMinutes(profile.baselineWakeTime) : null;
    const napDurationChangeMinutes =
      last7Days.averageNapDurationMinutes !== null &&
      typeof profile.typicalNapDurationMinutes === 'number' &&
      profile.typicalNapDurationMinutes > 0
        ? last7Days.averageNapDurationMinutes - profile.typicalNapDurationMinutes
        : null;
    const totalSleepChangeMinutes =
      last7Days.averageEstimatedTotalDailySleepMinutes !== null &&
      typeof profile.approxTotalDailySleepHours === 'number' &&
      profile.approxTotalDailySleepHours > 0
        ? last7Days.averageEstimatedTotalDailySleepMinutes -
          Math.round(profile.approxTotalDailySleepHours * 60)
        : null;
    comparison7dVsBaseline = {
      bedtimeChangeMinutes: rBed !== null && bBed !== null ? Math.round(rBed - bBed) : null,
      wakeTimeChangeMinutes: rWake !== null && bWake !== null ? Math.round(rWake - bWake) : null,
      napDurationChangeMinutes,
      totalSleepChangeMinutes,
      nightWakingChange: null,
    };
  }

  const ageMonths = Math.min(120, Math.max(1, Math.round(profile.ageMonths || 24)));

  return {
    timezone,
    anchorDate,
    ageMonths,
    recommendedSleepRangeHours: getRecommendedSleepRangeHours(ageMonths),
    totalLogsAvailable: validLogs.length,
    last7Days,
    previous7Days,
    last14Days,
    last30Days,
    comparison7dVsBaseline,
  };
}

/**
 * Computes aligned Adaptive Check-In pattern metrics and aggregate trends over
 * the exact same inclusive 14-day calendar window (`[anchorDate - 13 .. anchorDate]`).
 * Entry-count logs remain separate for qualitative/safety context.
 */
export function computeAdaptiveCheckInMetrics(
  logs: SleepLogEntry[],
  profile: Pick<
    ChildProfileRecord,
    | 'ageMonths'
    | 'timezone'
    | 'baselineBedtime'
    | 'baselineWakeTime'
    | 'typicalNapDurationMinutes'
    | 'approxTotalDailySleepHours'
  >,
  anchorDateOverride?: string
): {
  patterns: SleepPatternAnalysisReport;
  trends: SleepTrendSummary;
  window14Logs: SleepLogEntry[];
} {
  const patterns = analyzeSleepPatterns(logs, profile, anchorDateOverride);
  const window14Logs = filterSleepLogsByRange(logs, '14d', undefined, undefined, patterns.anchorDate);
  const trends = aggregateSleepTrends(window14Logs, {
    baselineWakeTime: profile.baselineWakeTime,
    baselineBedtime: profile.baselineBedtime,
    ageMonths: profile.ageMonths,
  });
  return { patterns, trends, window14Logs };
}
