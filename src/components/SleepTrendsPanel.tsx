import React, { useMemo, useState } from 'react';
import { BarChart3, Lightbulb, Info, Calendar } from 'lucide-react';
import {
  aggregateSleepTrends,
  ChildProfileRecord,
  computeOvernightMinutes,
  filterSleepLogsByRange,
  generateSleepInsights,
  getEffectiveNapMinutes,
  getTodayDateString,
  SleepLogEntry,
  SleepRangeFilter,
} from '../utils/sleepProfileAnalytics';

interface SleepTrendsPanelProps {
  profile: ChildProfileRecord;
  logs: SleepLogEntry[];
}

function formatDurationMinutes(mins: number | null): string {
  if (mins === null) return '—';
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

export default function SleepTrendsPanel({ profile, logs }: SleepTrendsPanelProps) {
  const [rangeFilter, setRangeFilter] = useState<SleepRangeFilter>('14d');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');

  const todayInProfileTz = getTodayDateString(profile.timezone);
  const filteredLogs = useMemo(
    () => filterSleepLogsByRange(logs, rangeFilter, customStart, customEnd, todayInProfileTz),
    [logs, rangeFilter, customStart, customEnd, todayInProfileTz]
  );

  const trends = useMemo(
    () =>
      aggregateSleepTrends(filteredLogs, {
        baselineWakeTime: profile.baselineWakeTime,
        baselineBedtime: profile.baselineBedtime,
        ageMonths: profile.ageMonths,
      }),
    [filteredLogs, profile.baselineWakeTime, profile.baselineBedtime, profile.ageMonths]
  );

  const insightsResult = useMemo(
    () =>
      generateSleepInsights(trends, filteredLogs, {
        toddlerName: profile.toddlerName,
        ageMonths: profile.ageMonths,
      }),
    [trends, filteredLogs, profile.toddlerName, profile.ageMonths]
  );

  // Chart data: show up to last 14 logged records in selected range (oldest -> newest)
  const chartRows = useMemo(() => {
    return filteredLogs.slice(-14).map((entry) => {
      const overnightMin = computeOvernightMinutes(entry.bedtime, entry.wakeTime, entry.fellAsleepTime);
      const napMin = getEffectiveNapMinutes(entry);
      const totalMin =
        overnightMin !== null
          ? overnightMin + (napMin && napMin > 0 ? napMin : 0)
          : napMin && napMin > 0
            ? napMin
            : null;
      return {
        date: entry.date,
        label: entry.date.slice(5), // MM-DD
        overnightMin: overnightMin ?? 0,
        napMin: napMin && napMin > 0 ? napMin : 0,
        totalHours: totalMin !== null ? Number((totalMin / 60).toFixed(1)) : null,
        wakings: typeof entry.nightWakingsCount === 'number' ? entry.nightWakingsCount : null,
        bedtime: entry.bedtime || '—',
        isEstimated: Boolean(entry.isEstimated),
      };
    });
  }, [filteredLogs]);

  const maxWakingsScale = Math.max(
    4,
    ...chartRows.map((r) => (r.wakings !== null ? r.wakings : 0))
  );

  return (
    <div className="space-y-6">
      {/* Range Filter Bar */}
      <div className="bg-neutral-card rounded-2xl border border-sage-tint p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-navy-deep flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-sage-base" />
              Sleep Patterns &amp; Trends
            </h3>
            <p className="text-xs text-neutral-muted mt-0.5">
              Showing {filteredLogs.length} recorded day(s) for {profile.toddlerName}
              {profile.timezone ? ` · ${profile.timezone}` : ''}. Unlogged dates are not estimated.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Date range filter">
            {(
              [
                { id: '7d', label: 'Last 7 days' },
                { id: '14d', label: 'Last 14 days' },
                { id: '30d', label: 'Last 30 days' },
                { id: 'custom', label: 'Custom' },
              ] as const
            ).map((btn) => (
              <button
                key={btn.id}
                type="button"
                onClick={() => setRangeFilter(btn.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                  rangeFilter === btn.id
                    ? 'bg-navy-deep text-neutral-bg border-navy-deep'
                    : 'bg-neutral-bg text-navy-medium border-sage-tint hover:bg-sage-tint'
                }`}
              >
                {btn.label}
              </button>
            ))}
          </div>
        </div>

        {rangeFilter === 'custom' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div className="space-y-1">
              <label htmlFor="trend-start" className="text-xs font-medium text-navy-medium">
                Start Date
              </label>
              <input
                id="trend-start"
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="w-full px-3 py-1.5 text-xs border rounded-lg bg-neutral-bg border-sage-light text-neutral-text tabular-nums"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="trend-end" className="text-xs font-medium text-navy-medium">
                End Date
              </label>
              <input
                id="trend-end"
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="w-full px-3 py-1.5 text-xs border rounded-lg bg-neutral-bg border-sage-light text-neutral-text tabular-nums"
              />
            </div>
          </div>
        )}

        {/* 4 Summary Metrics */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-2 border-t border-sage-tint/60">
          <div className="space-y-1">
            <div className="text-xs text-neutral-muted">Avg Total Sleep</div>
            <div className="text-xl font-bold text-navy-deep tabular-nums">
              {formatDurationMinutes(trends.avgTotalSleepMinutes)}
            </div>
            <div className="text-xs text-neutral-muted">
              Typical: {trends.recommendedSleepRangeHours[0]}–{trends.recommendedSleepRangeHours[1]}h
            </div>
          </div>

          <div className="space-y-1">
            <div className="text-xs text-neutral-muted">Avg Bedtime / Wake</div>
            <div className="text-xl font-bold text-navy-deep tabular-nums">
              {trends.avgBedtime ?? '—'}
            </div>
            <div className="text-xs text-neutral-muted tabular-nums">
              Wake avg: {trends.avgWakeTime ?? '—'}
            </div>
          </div>

          <div className="space-y-1">
            <div className="text-xs text-neutral-muted">Avg Night Wakings</div>
            <div className="text-xl font-bold text-navy-deep tabular-nums">
              {trends.logsAnalyzed > 0 ? `${trends.avgNightWakings}/night` : '—'}
            </div>
            <div className="text-xs text-neutral-muted tabular-nums">
              {trends.wakingsDeltaRecentVsEarly !== null
                ? `Recent delta: ${trends.wakingsDeltaRecentVsEarly > 0 ? '+' : ''}${trends.wakingsDeltaRecentVsEarly}`
                : 'Need 2+ logs for trend'}
            </div>
          </div>

          <div className="space-y-1">
            <div className="text-xs text-neutral-muted">Daytime Naps</div>
            <div className="text-xl font-bold text-navy-deep tabular-nums">
              {trends.logsAnalyzed > 0 ? `${trends.napDaysCount}/${trends.logsAnalyzed} days` : '—'}
            </div>
            <div className="text-xs text-neutral-muted tabular-nums">
              {trends.avgNapMinutes !== null
                ? `Avg ${formatDurationMinutes(trends.avgNapMinutes)}`
                : 'No nap durations logged'}
            </div>
          </div>
        </div>

        {/* Simple Visual Bar Charts */}
        {chartRows.length === 0 ? (
          <div className="p-6 rounded-xl bg-neutral-bg border border-dashed border-sage-tint text-center text-xs text-neutral-muted flex flex-col items-center gap-2">
            <Calendar className="w-5 h-5 text-sage-base" />
            <span>No sleep logs fall inside this date range yet. Record daily sleep or widen your date range.</span>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-2">
            {/* Chart 1: 24h Sleep Hours (Overnight + Nap) */}
            <div className="p-4 rounded-xl bg-neutral-bg border border-sage-tint/70 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-navy-deep">Daily Total Sleep (hrs)</span>
                <span className="text-neutral-muted flex items-center gap-3">
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2.5 h-2.5 rounded-sm bg-navy-medium inline-block" /> Night
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2.5 h-2.5 rounded-sm bg-sage-base inline-block" /> Nap
                  </span>
                </span>
              </div>
              <div className="h-32 flex items-end gap-2 pt-2">
                {chartRows.map((row) => {
                  const nightPct = Math.min(100, Math.round((row.overnightMin / (15 * 60)) * 100));
                  const napPct = Math.min(100 - nightPct, Math.round((row.napMin / (15 * 60)) * 100));
                  return (
                    <div
                      key={row.date}
                      className="flex-1 min-w-0 flex flex-col items-center gap-1 h-full justify-end"
                      title={`${row.date}: ${row.totalHours !== null ? `${row.totalHours}h total` : 'Partial log'} (Bed ${row.bedtime})`}
                    >
                      <span className="text-[10px] text-neutral-muted tabular-nums">
                        {row.totalHours !== null ? `${row.totalHours}h` : '—'}
                      </span>
                      <div className="w-full max-w-[26px] flex flex-col-reverse justify-start rounded-t overflow-hidden bg-sage-tint/40 h-20">
                        {nightPct > 0 && (
                          <div
                            className="w-full bg-navy-medium transition-all"
                            style={{ height: `${nightPct}%` }}
                          />
                        )}
                        {napPct > 0 && (
                          <div
                            className="w-full bg-sage-base transition-all"
                            style={{ height: `${napPct}%` }}
                          />
                        )}
                      </div>
                      <span className="text-[10px] text-neutral-muted tabular-nums truncate w-full text-center">
                        {row.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Chart 2: Night Wakings */}
            <div className="p-4 rounded-xl bg-neutral-bg border border-sage-tint/70 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-navy-deep">Night Wakings per Night</span>
                <span className="text-neutral-muted">Logged days only</span>
              </div>
              <div className="h-32 flex items-end gap-2 pt-2">
                {chartRows.map((row) => {
                  const pct =
                    row.wakings !== null
                      ? Math.max(8, Math.round((row.wakings / maxWakingsScale) * 100))
                      : 0;
                  return (
                    <div
                      key={row.date}
                      className="flex-1 min-w-0 flex flex-col items-center gap-1 h-full justify-end"
                      title={`${row.date}: ${row.wakings !== null ? `${row.wakings} waking(s)` : 'Not recorded'}`}
                    >
                      <span className="text-[10px] font-medium text-navy-deep tabular-nums">
                        {row.wakings !== null ? row.wakings : '—'}
                      </span>
                      <div className="w-full max-w-[26px] flex items-end rounded-t bg-sage-tint/40 h-20 overflow-hidden">
                        {row.wakings !== null && (
                          <div
                            className={`w-full transition-all ${
                              row.wakings >= 3 ? 'bg-amber-base' : 'bg-lavender-base'
                            }`}
                            style={{ height: `${row.wakings === 0 ? 6 : pct}%` }}
                          />
                        )}
                      </div>
                      <span className="text-[10px] text-neutral-muted tabular-nums truncate w-full text-center">
                        {row.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Sleep Insights Card */}
      <div className="bg-neutral-card rounded-2xl border border-sage-tint p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base font-semibold text-navy-deep flex items-center gap-2">
            <Lightbulb className="w-4 h-4 text-sage-base" />
            Sleep Insights
          </h3>
          <span className="text-[11px] text-neutral-muted">Non-diagnostic pattern notes</span>
        </div>

        {!insightsResult.hasSufficientData ? (
          <div className="p-4 rounded-xl bg-neutral-bg border border-sage-tint/70 text-xs text-neutral-muted flex items-start gap-2.5">
            <Info className="w-4 h-4 text-sage-base shrink-0 mt-0.5" />
            <span>{insightsResult.message}</span>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-xs text-neutral-muted">{insightsResult.message}</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {insightsResult.insights.map((item) => (
                <div
                  key={item.id}
                  className="p-3.5 rounded-xl bg-neutral-bg border border-sage-tint/70 space-y-1"
                >
                  <div className="text-xs font-semibold text-navy-deep">{item.title}</div>
                  <p className="text-xs text-neutral-muted leading-relaxed">{item.observation}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
