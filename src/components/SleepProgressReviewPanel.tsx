import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Sparkles,
  ShieldAlert,
  RotateCcw,
  ArrowRight,
  Clock,
} from 'lucide-react';
import { auth } from '../firebase';
import {
  AssessmentRecord,
  ChildProfileRecord,
  formatTimestampDate,
  getTodayDateString,
  SleepLogEntry,
} from '../utils/sleepProfileAnalytics';
import {
  AdaptiveSleepReviewOutput,
  containsUnsafeSleepAdvice,
  ParentRecommendationFeedback,
  RecommendationAdaptationType,
  RecommendationRecord,
  RecommendationStatus,
  SleepReviewRecord,
} from '../utils/adaptiveSafety';
import {
  buildHistoricalSafetyDigest,
  collectHistoricalSafetyExtraEntries,
} from '../utils/medicalSafetyGate';
import { isValidCalendarDate } from '../utils/sleepValidation';
import { analyzeSleepPatterns, PeriodSleepMetrics } from '../services/sleepPatternAnalyzer';
import { requestAdaptiveSleepReview } from '../services/geminiService';
import {
  saveSleepReviewAndRecommendations,
  updateRecommendationTracking,
} from '../services/adaptiveReviewService';

interface SleepProgressReviewPanelProps {
  userId: string;
  profile: ChildProfileRecord;
  logs: SleepLogEntry[];
  loadingLogs?: boolean;
  hasMoreLogs?: boolean;
  assessments: AssessmentRecord[];
  plans: any[];
  recommendations: RecommendationRecord[];
  reviews: SleepReviewRecord[];
  onReviewSaved: (
    savedReview: SleepReviewRecord,
    createdRecs: RecommendationRecord[]
  ) => void;
  onRecommendationUpdated: (updated: RecommendationRecord) => void;
  onOpenDailyCheckIn?: () => void;
}

function formatMinutesClock(mins: number | null): string {
  if (mins === null) return '—';
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h}h ${m}m`;
}

function formatDeltaMinutes(delta: number | null, suffix = 'm'): string {
  if (delta === null) return '—';
  if (delta === 0) return `0${suffix}`;
  return `${delta > 0 ? '+' : ''}${delta}${suffix}`;
}

const ADAPTATION_LABELS: Record<RecommendationAdaptationType, string> = {
  new: 'New focus step',
  continue: 'Continues current advice',
  adjust: 'Gentle adjustment to earlier advice',
  pause: 'Pauses earlier step',
  replace: 'Replaces earlier step',
};

export default function SleepProgressReviewPanel({
  userId,
  profile,
  logs,
  loadingLogs = false,
  hasMoreLogs,
  assessments,
  plans,
  recommendations,
  reviews,
  onReviewSaved,
  onRecommendationUpdated,
  onOpenDailyCheckIn,
}: SleepProgressReviewPanelProps) {
  const [analysisWindow, setAnalysisWindow] = useState<
    'last_7_days' | 'last_14_days' | 'last_30_days'
  >('last_7_days');
  const [parentConcerns, setParentConcerns] = useState('');
  const [loading, setLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeReview, setActiveReview] = useState<
    (AdaptiveSleepReviewOutput & { id?: string }) | null
  >(() => (reviews.length > 0 ? reviews[0] : null));
  const [updatingRecId, setUpdatingRecId] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const inFlightRef = useRef(false);
  const latestProfileIdRef = useRef(profile.id);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    latestProfileIdRef.current = profile.id;
    abortRef.current?.abort();
    abortRef.current = null;
    inFlightRef.current = false;
    setLoading(false);
    setStatusMessage(null);
    setParentConcerns('');
    setActiveReview(reviews.length > 0 ? reviews[0] : null);
    setErrorMsg(null);
  }, [profile.id]);

  useEffect(() => {
    setActiveReview((prev) => {
      if (reviews.length === 0) return null;
      if (prev?.id && reviews.some((r) => r.id === prev.id)) return prev;
      return reviews[0];
    });
  }, [reviews]);

  const scopedLogs = useMemo(
    () => logs.filter((l) => !l.profileId || l.profileId === profile.id),
    [logs, profile.id]
  );

  const deterministicReport = useMemo(
    () =>
      analyzeSleepPatterns(scopedLogs, {
        ageMonths: profile.ageMonths,
        timezone: profile.timezone,
        baselineBedtime: profile.baselineBedtime,
        baselineWakeTime: profile.baselineWakeTime,
      }),
    [scopedLogs, profile.ageMonths, profile.timezone, profile.baselineBedtime, profile.baselineWakeTime]
  );

  const selectedPeriodSlice: PeriodSleepMetrics = useMemo(() => {
    if (analysisWindow === 'last_30_days') return deterministicReport.last30Days;
    if (analysisWindow === 'last_14_days') return deterministicReport.last14Days;
    return deterministicReport.last7Days;
  }, [analysisWindow, deterministicReport]);

  const initialAssessment = useMemo(() => {
    const childAssms = assessments.filter((a) => a.profileId === profile.id);
    if (childAssms.length === 0) return null;
    return (
      childAssms.find((a) => a.source === 'initial_assessment') ||
      childAssms[childAssms.length - 1]
    );
  }, [assessments, profile.id]);

  const latestAssessment = useMemo(() => {
    const childAssms = assessments.filter((a) => a.profileId === profile.id);
    return childAssms[0] || null;
  }, [assessments, profile.id]);

  const childPlansSummary = useMemo(
    () =>
      plans
        .filter((p) => p.profileId === profile.id)
        .slice(0, 3)
        .map((p) => {
          const rawContent = String(p.content || '');
          const markerIdx = rawContent.indexOf('PREMIUM_CONTENT_START');
          const actionablePart =
            markerIdx !== -1
              ? rawContent.slice(markerIdx + 'PREMIUM_CONTENT_START'.length).replace(/^=+\s*/g, '').trim()
              : rawContent;
          const createdAtLabel = formatTimestampDate(p.createdAt, profile.timezone) || undefined;
          return {
            id: p.id,
            profileId: p.profileId,
            mode: p.mode || 'baseline',
            planVersion: p.planVersion || 1,
            ...(createdAtLabel ? { createdAtLabel } : {}),
            excerpt: (actionablePart || rawContent).slice(0, 800),
          };
        }),
    [plans, profile.id, profile.timezone]
  );

  const handleRunReview = async () => {
    if (!profile.id || inFlightRef.current || loadingLogs) return;
    const targetProfileId = profile.id;
    const targetProfile = profile;
    inFlightRef.current = true;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setErrorMsg(null);
    setStatusMessage('Preparing child sleep history and pattern metrics...');

    try {
      const currentUser = auth.currentUser;
      if (!currentUser) {
        throw new Error('Please sign in again to request a sleep progress review.');
      }
      const idToken = await currentUser.getIdToken();

      const extraEntries = collectHistoricalSafetyExtraEntries({
        assessments: [
          ...(initialAssessment
            ? [{
                id: initialAssessment.id,
                source: initialAssessment.source,
                isInitial: true,
                observedDate: formatTimestampDate(initialAssessment.createdAt, targetProfile.timezone) || undefined,
                problem: initialAssessment.problem,
                resettleMethod: initialAssessment.resettleMethod,
                emotionalState: initialAssessment.emotionalState,
              }]
            : []),
          ...(latestAssessment && (!initialAssessment || latestAssessment.id !== initialAssessment.id)
            ? [{
                id: latestAssessment.id,
                source: latestAssessment.source,
                isInitial: latestAssessment.source === 'initial_assessment',
                observedDate: formatTimestampDate(latestAssessment.createdAt, targetProfile.timezone) || undefined,
                problem: latestAssessment.problem,
                resettleMethod: latestAssessment.resettleMethod,
                emotionalState: latestAssessment.emotionalState,
              }]
            : []),
        ],
        reviews: reviews.map((rev) => ({
          id: rev.id,
          observedDate: formatTimestampDate(rev.createdAt, targetProfile.timezone) || undefined,
          childContextSummary: rev.childContextSummary,
          nextReviewSuggested: rev.nextReviewSuggested,
          parentConcerns: rev.parentConcerns,
          areasNeedingAttention: rev.progressSummary?.areasNeedingAttention,
        })),
        recommendations: recommendations.map((rec) => {
          const trimmedReviewDate = typeof rec.reviewDate === 'string' ? rec.reviewDate.trim() : '';
          const validReviewDate = trimmedReviewDate && isValidCalendarDate(trimmedReviewDate) ? trimmedReviewDate : undefined;
          const fallbackTsDate =
            formatTimestampDate(rec.updatedAt, targetProfile.timezone) ||
            formatTimestampDate(rec.createdAt, targetProfile.timezone) ||
            undefined;
          return {
            id: rec.id,
            observedDate: validReviewDate || fallbackTsDate || (trimmedReviewDate || undefined),
            title: rec.title,
            description: rec.description,
            reason: rec.reason,
            parentComment: rec.parentComment,
          };
        }),
      });

      const { digest: historicalSafetyDigest, coverage: safetyCoverage } =
        buildHistoricalSafetyDigest(scopedLogs, {
          hasMoreUnfetchedLogs: hasMoreLogs ?? 'unknown',
          extraEntries: extraEntries.length > 0 ? extraEntries : undefined,
        });
      const prevReviewDate = reviews[0]
        ? formatTimestampDate(reviews[0].createdAt, targetProfile.timezone) || undefined
        : undefined;

      const payload = {
        profile: {
          ...targetProfile,
          ageMonths: Math.min(48, Math.max(12, targetProfile.ageMonths || 24)),
        },
        initialAssessment,
        latestAssessment,
        logs: scopedLogs.slice(0, 60),
        recommendations: recommendations.slice(0, 12),
        previousPlans: childPlansSummary,
        previousReviewSummary: reviews[0]
          ? {
              ...(reviews[0].id ? { id: reviews[0].id } : {}),
              ...(prevReviewDate ? { observedDate: prevReviewDate } : {}),
              childContextSummary: reviews[0].childContextSummary,
              coachMode: reviews[0].coachMode,
              nextReviewSuggested: reviews[0].nextReviewSuggested,
              ...(reviews[0].progressSummary?.areasNeedingAttention?.length
                ? { areasNeedingAttention: reviews[0].progressSummary.areasNeedingAttention.slice(0, 10) }
                : {}),
            }
          : null,
        parentConcerns: parentConcerns.trim() || targetProfile.primaryChallenge || '',
        analysisWindow,
        ...(historicalSafetyDigest.length > 0 ? { historicalSafetyDigest } : {}),
        safetyCoverage,
      };

      const { review, patternSummary } = await requestAdaptiveSleepReview(
        idToken,
        payload,
        (status) => {
          if (!controller.signal.aborted && mountedRef.current && latestProfileIdRef.current === targetProfileId) {
            setStatusMessage(status);
          }
        },
        controller.signal
      );

      if (controller.signal.aborted || !mountedRef.current || latestProfileIdRef.current !== targetProfileId) {
        return;
      }

      const existingRecommendationIds = recommendations
        .map((r) => r.id)
        .filter((id): id is string => Boolean(id));
      const existingRecommendationStatuses: Record<string, RecommendationStatus> = {};
      for (const rec of recommendations) {
        if (rec.id && rec.status) {
          existingRecommendationStatuses[rec.id] = rec.status;
        }
      }

      setStatusMessage('Saving review snapshot & recommendations...');
      const { reviewId, createdRecommendationIds } = await saveSleepReviewAndRecommendations(
        userId,
        targetProfileId,
        review,
        patternSummary,
        {
          parentConcerns: parentConcerns.trim() || undefined,
          sourcePlanId: targetProfile.latestPlanId,
          profileTimezone: targetProfile.timezone,
          existingRecommendationIds,
          existingRecommendationStatuses,
        }
      );

      if (controller.signal.aborted || !mountedRef.current || latestProfileIdRef.current !== targetProfileId) {
        return;
      }

      const nowDate = { toDate: () => new Date() };
      const todayStr = getTodayDateString(targetProfile.timezone);
      const savedReviewRecord: SleepReviewRecord = {
        ...review,
        id: reviewId,
        userId,
        profileId: targetProfileId,
        sourceRecordCount: review.dataQuality.recordsAnalysed,
        parentConcerns: parentConcerns.trim() || undefined,
        patternSummary,
        createdAt: nowDate,
      };

      const validNewRecs =
        review.coachMode === 'escalate'
          ? []
          : review.newRecommendations.filter(
              (r) => String(r.title || '').trim() && String(r.description || '').trim()
            );
      const createdRecRecords: RecommendationRecord[] = validNewRecs
        .map((rec: any, idx: number) => ({
          id: createdRecommendationIds[idx],
          userId,
          profileId: targetProfileId,
          sourceReviewId: reviewId,
          ...(targetProfile.latestPlanId ? { sourcePlanId: targetProfile.latestPlanId } : {}),
          title: rec.title,
          description: rec.description,
          reason: rec.reason,
          priority: rec.priority,
          suggestedDurationDays: rec.suggestedDurationDays,
          relatedObservations: rec.relatedObservation,
          adaptationType: rec.adaptationType || 'new',
          ...(rec.relatedHistoricalData ? { relatedHistoricalData: rec.relatedHistoricalData } : {}),
          ...(rec.expectedObservation ? { expectedObservation: rec.expectedObservation } : {}),
          status: 'suggested' as RecommendationStatus,
          aiAction: (review.coachMode === 'escalate' ? 'escalate' : 'continue') as any,
          reviewDate: todayStr,
          createdAt: nowDate,
          updatedAt: nowDate,
        }))
        .filter((rec) => Boolean(rec.id));

      setActiveReview(savedReviewRecord);
      onReviewSaved(savedReviewRecord, createdRecRecords);
    } catch (err: any) {
      if (err?.name === 'AbortError' || controller.signal.aborted) return;
      if (mountedRef.current && latestProfileIdRef.current === targetProfileId) {
        setErrorMsg(
          err?.message || 'Unable to complete the Sleep Progress Review right now. Please try again.'
        );
      }
    } finally {
      if (abortRef.current === controller) {
        inFlightRef.current = false;
        if (mountedRef.current && latestProfileIdRef.current === targetProfileId) {
          setLoading(false);
          setStatusMessage(null);
        }
      }
    }
  };

  const handleQuickRecAction = async (
    rec: RecommendationRecord,
    status: RecommendationStatus,
    feedback?: ParentRecommendationFeedback
  ) => {
    if (!rec.id) return;
    setUpdatingRecId(rec.id);
    const todayStr = getTodayDateString(profile.timezone);
    try {
      await updateRecommendationTracking(
        rec.id,
        {
          status,
          ...(feedback ? { parentFeedback: feedback } : {}),
          reviewDate: todayStr,
        },
        { expectedProfileId: rec.profileId }
      );
      onRecommendationUpdated({
        ...rec,
        status,
        ...(feedback ? { parentFeedback: feedback } : {}),
        reviewDate: todayStr,
      });
    } catch {
      setErrorMsg('Unable to update recommendation status right now.');
    } finally {
      setUpdatingRecId(null);
    }
  };

  const activeReviewRecommendations = useMemo(() => {
    if (!activeReview?.id) return recommendations.slice(0, 4);
    const matched = recommendations.filter((r) => r.sourceReviewId === activeReview.id);
    return matched;
  }, [activeReview, recommendations]);

  const savedReviewHasUnsafeContent = useMemo(() => {
    if (!activeReview) return false;
    return Boolean(containsUnsafeSleepAdvice(JSON.stringify(activeReview)));
  }, [activeReview]);

  return (
    <section className="space-y-6">
      {/* Control Card */}
      <div className="bg-neutral-card rounded-2xl border border-sage-tint p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-sage-tint/70 pb-4">
          <div>
            <h2 className="text-xl font-bold font-playfair text-navy-deep">
              Sleep Progress Review for {profile.toddlerName}
            </h2>
            <p className="text-xs sm:text-sm text-neutral-muted mt-1">
              Synthesises {profile.toddlerName}&apos;s profile, initial baseline, {scopedLogs.length} sleep record(s), daily check-ins, and recommendation feedback before suggesting small, next-step adjustments.
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-neutral-bg rounded-xl border border-sage-tint shrink-0">
            {(
              [
                { id: 'last_7_days', label: 'Last 7d' },
                { id: 'last_14_days', label: 'Last 14d' },
                { id: 'last_30_days', label: 'Last 30d' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setAnalysisWindow(opt.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  analysisWindow === opt.id
                    ? 'bg-navy-deep text-neutral-bg'
                    : 'text-navy-medium hover:bg-sage-tint/50'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Deterministic Metrics Snapshot Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          <div className="p-3.5 rounded-xl bg-neutral-bg border border-sage-tint/70">
            <div className="text-[11px] text-neutral-muted">Records Analysed</div>
            <div className="text-base font-semibold text-navy-deep tabular-nums mt-0.5">
              {selectedPeriodSlice.recordsAnalysed} day(s)
            </div>
            <div className="text-[11px] text-neutral-muted mt-0.5">
              Prev 7d: {deterministicReport.previous7Days.recordsAnalysed} day(s)
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-neutral-bg border border-sage-tint/70">
            <div className="text-[11px] text-neutral-muted">Avg Bedtime</div>
            <div className="text-base font-semibold text-navy-deep tabular-nums mt-0.5">
              {selectedPeriodSlice.averageBedtime || '—'}
            </div>
            <div className="text-[11px] text-neutral-muted mt-0.5 capitalize">
              Consistency: {selectedPeriodSlice.bedtimeConsistency.replace('_', ' ')}
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-neutral-bg border border-sage-tint/70">
            <div className="text-[11px] text-neutral-muted">Avg Morning Wake</div>
            <div className="text-base font-semibold text-navy-deep tabular-nums mt-0.5">
              {selectedPeriodSlice.averageWakeTime || '—'}
            </div>
            <div className="text-[11px] text-neutral-muted mt-0.5 tabular-nums">
              vs Prev 7d:{' '}
              {formatDeltaMinutes(
                deterministicReport.last7Days.comparisonWithPreviousPeriod?.wakeTimeChangeMinutes ?? null
              )}
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-neutral-bg border border-sage-tint/70">
            <div className="text-[11px] text-neutral-muted">Avg Night Wakings</div>
            <div className="text-base font-semibold text-navy-deep tabular-nums mt-0.5">
              {selectedPeriodSlice.averageNightWakings !== null
                ? `${selectedPeriodSlice.averageNightWakings}/night`
                : '—'}
            </div>
            <div className="text-[11px] text-neutral-muted mt-0.5 tabular-nums">
              vs Prev 7d:{' '}
              {formatDeltaMinutes(
                deterministicReport.last7Days.comparisonWithPreviousPeriod?.nightWakingChange ?? null,
                ''
              )}
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-neutral-bg border border-sage-tint/70">
            <div className="text-[11px] text-neutral-muted">Avg Total Sleep / Naps</div>
            <div className="text-base font-semibold text-navy-deep tabular-nums mt-0.5">
              {formatMinutesClock(selectedPeriodSlice.averageEstimatedTotalDailySleepMinutes)}
            </div>
            <div className="text-[11px] text-neutral-muted mt-0.5 tabular-nums">
              Nap avg: {formatMinutesClock(selectedPeriodSlice.averageNapDurationMinutes)}
            </div>
          </div>
        </div>

        {/* Review Launch Input */}
        <div className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            maxLength={500}
            value={parentConcerns}
            onChange={(e) => setParentConcerns(e.target.value)}
            placeholder="Optional: tell us what changed this week or what feels hardest right now..."
            aria-label="Current parent concerns for Sleep Progress Review"
            className="flex-1 px-3.5 py-2.5 text-sm border rounded-xl bg-neutral-bg border-sage-light text-neutral-text"
          />
          <button
            type="button"
            disabled={loading || loadingLogs}
            onClick={handleRunReview}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-navy-deep hover:bg-navy-medium text-neutral-bg text-sm font-medium transition-colors disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            {loading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Sparkles className="w-4 h-4" />
            )}
            {loading ? 'Analysing Progress...' : "Review My Child's Sleep Progress"}
          </button>
        </div>

        {loading && statusMessage && (
          <div className="text-xs text-navy-medium flex items-center gap-2">
            <Clock className="w-3.5 h-3.5 text-sage-base animate-pulse" />
            <span>{statusMessage}</span>
          </div>
        )}

        {errorMsg && (
          <div className="p-3.5 rounded-xl bg-cream-base border border-amber-base/40 text-xs text-navy-deep flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-amber-base shrink-0" />
              <span>{errorMsg}</span>
            </div>
            <button
              type="button"
              disabled={loading || loadingLogs}
              onClick={handleRunReview}
              className="inline-flex items-center gap-1 font-semibold text-navy-deep hover:underline disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Retry
            </button>
          </div>
        )}
      </div>

      {/* Saved Review Switcher */}
      {reviews.length > 1 && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <span className="text-xs font-medium text-neutral-muted whitespace-nowrap">
            Past Reviews:
          </span>
          {reviews.slice(0, 6).map((rev, idx) => {
            const isSelected = activeReview?.id === rev.id;
            const dateText =
              formatTimestampDate(rev.createdAt, profile.timezone) ||
              `Review #${reviews.length - idx}`;
            return (
              <button
                key={rev.id || idx}
                type="button"
                onClick={() => setActiveReview(rev)}
                className={`px-3 py-1 rounded-lg text-xs font-medium border whitespace-nowrap shrink-0 ${
                  isSelected
                    ? 'bg-navy-deep text-neutral-bg border-navy-deep'
                    : 'bg-neutral-card text-navy-medium border-sage-tint hover:bg-sage-tint/40'
                }`}
              >
                {dateText} · {rev.coachMode}
              </button>
            );
          })}
        </div>
      )}

      {/* Structured Review Sections */}
      {!activeReview ? (
        <div className="bg-neutral-card rounded-2xl border border-sage-tint p-8 text-center space-y-3">
          <Sparkles className="w-8 h-8 text-sage-base mx-auto" />
          <h3 className="text-base font-semibold text-navy-deep">
            Ready to review {profile.toddlerName}&apos;s sleep progress
          </h3>
          <p className="text-xs sm:text-sm text-neutral-muted max-w-xl mx-auto">
            Click <strong>Review My Child&apos;s Sleep Progress</strong> above to generate a history-aware coaching review comparing recent patterns against previous recommendations and daily check-ins.
          </p>
          {scopedLogs.length === 0 && onOpenDailyCheckIn && (
            <button
              type="button"
              onClick={onOpenDailyCheckIn}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-navy-deep hover:underline"
            >
              Add a quick daily check-in first <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      ) : savedReviewHasUnsafeContent ? (
        <div className="p-5 rounded-2xl border border-amber-base bg-cream-base text-navy-deep space-y-2">
          <div className="flex items-center gap-2 font-semibold text-sm">
            <ShieldAlert className="w-5 h-5 text-amber-base shrink-0" />
            <span>Important Pediatric Safety Notice</span>
          </div>
          <p className="text-xs sm:text-sm">
            This previously saved review did not pass our updated pediatric safety check and its guidance has been withheld. Please generate a fresh Sleep Progress Review above and consult your pediatrician before using any medication, supplement, or feeding change.
          </p>
        </div>
      ) : (
        <div className="space-y-6">

          {/* Safety Escalation / Caution Flags */}
          {activeReview.safetyFlags.length > 0 && (
            <div className="p-5 rounded-2xl border border-amber-base bg-cream-base text-navy-deep space-y-2">
              <div className="flex items-center gap-2 font-semibold text-sm">
                <ShieldAlert className="w-5 h-5 text-amber-base shrink-0" />
                <span>Important Pediatric Safety Guidance</span>
              </div>
              <ul className="space-y-1.5 text-xs sm:text-sm pl-7 list-disc">
                {activeReview.safetyFlags.map((flag, i) => (
                  <li key={i}>{flag.message}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Summary Banner */}
          <div className="bg-neutral-card rounded-2xl border border-sage-tint p-6 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-muted">
              <span className="font-semibold text-navy-deep uppercase tracking-wide">
                Coach Mode: {activeReview.coachMode}
              </span>
              <span className="tabular-nums">
                Window: {activeReview.analysisPeriod.replace(/_/g, ' ')} ·{' '}
                {activeReview.dataQuality.recordsAnalysed} record(s) analysed
              </span>
            </div>
            <p className="text-sm text-neutral-text leading-relaxed">
              {activeReview.childContextSummary}
            </p>
            {activeReview.dataQuality.limitations.length > 0 && (
              <div className="text-xs text-neutral-muted pt-2 border-t border-sage-tint/60">
                <strong className="text-navy-medium">Data notes:</strong>{' '}
                {activeReview.dataQuality.limitations.join(' · ')}
              </div>
            )}
          </div>

          {/* A. What Has Changed & C. What Still Needs Attention */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-neutral-card rounded-2xl border border-sage-tint p-6 space-y-3">
              <h3 className="text-base font-semibold text-navy-deep">A. What Has Changed?</h3>
              {activeReview.progressSummary.improvements.length === 0 ? (
                <p className="text-xs text-neutral-muted">
                  No measurable improvements confirmed yet in the recorded window.
                </p>
              ) : (
                <ul className="space-y-2 text-xs sm:text-sm text-neutral-text">
                  {activeReview.progressSummary.improvements.map((item, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <CheckCircle2 className="w-4 h-4 text-sage-base shrink-0 mt-0.5" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              )}
              {activeReview.progressSummary.unchangedAreas.length > 0 && (
                <div className="pt-3 border-t border-sage-tint/60 space-y-1.5">
                  <div className="text-xs font-semibold text-navy-medium">Unchanged areas</div>
                  <ul className="space-y-1 text-xs text-neutral-muted list-disc pl-4">
                    {activeReview.progressSummary.unchangedAreas.map((item, i) => (
                      <li key={i}>{item}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            <div className="bg-neutral-card rounded-2xl border border-sage-tint p-6 space-y-3">
              <h3 className="text-base font-semibold text-navy-deep">
                C. What Still Needs Attention?
              </h3>
              {activeReview.progressSummary.areasNeedingAttention.length === 0 ? (
                <p className="text-xs text-neutral-muted">
                  No major unresolved barriers flagged in this review.
                </p>
              ) : (
                <ul className="space-y-2 text-xs sm:text-sm text-neutral-text list-disc pl-4">
                  {activeReview.progressSummary.areasNeedingAttention.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {/* B. What Is Working (Previous Recommendations Review) */}
          <div className="bg-neutral-card rounded-2xl border border-sage-tint p-6 space-y-4">
            <h3 className="text-base font-semibold text-navy-deep">
              B. What Is Working (Previous Recommendations)
            </h3>
            {activeReview.previousRecommendationsReview.length === 0 ? (
              <p className="text-xs text-neutral-muted">
                {activeReview.coachMode === 'escalate'
                  ? 'Routine behavioural coaching recommendations are paused while medical guidance is prioritised.'
                  : 'No previous tracked recommendations were recorded before this review. New recommendations below will appear here in your next check-in.'}
              </p>
            ) : (
              <div className="divide-y divide-sage-tint/60">
                {activeReview.previousRecommendationsReview.map((item, i) => (
                  <div key={i} className="py-3 first:pt-0 last:pb-0 space-y-1 text-xs sm:text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-navy-deep">{item.recommendation}</span>
                      <span className="text-xs text-navy-medium font-medium capitalize">
                        Status: {item.implementationStatus.replace(/_/g, ' ')} · Suggested:{' '}
                        {item.suggestedAction}
                      </span>
                    </div>
                    <p className="text-neutral-muted text-xs">{item.reportedOutcome}</p>
                    <p className="text-neutral-text text-xs">{item.rationale}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* D. What Should We Try Next? */}
          {activeReview.coachMode !== 'escalate' && activeReview.newRecommendations.length > 0 && (
            <div className="bg-neutral-card rounded-2xl border border-sage-tint p-6 space-y-4">
              <div>
                <h3 className="text-base font-semibold text-navy-deep">
                  D. What Should We Try Next?
                </h3>
                <p className="text-xs text-neutral-muted mt-0.5">
                  Choose which recommendations to accept, mark as in progress, or pause as you try them over the coming days.
                </p>
              </div>

              <div className="space-y-4">
                {(activeReviewRecommendations.length > 0
                  ? activeReviewRecommendations
                  : activeReview.newRecommendations.map((nr, idx) => ({
                      id: undefined,
                      title: nr.title,
                      description: nr.description,
                      reason: nr.reason,
                      priority: nr.priority,
                      suggestedDurationDays: nr.suggestedDurationDays,
                      relatedObservations: nr.relatedObservation,
                      status: 'suggested' as RecommendationStatus,
                      userId,
                      profileId: profile.id || '',
                      idx,
                    }))
                ).map((rec: any, idx: number) => (
                  <div
                    key={rec.id || idx}
                    className="p-4 rounded-xl bg-neutral-bg border border-sage-tint/80 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="space-y-0.5">
                        <span className="font-semibold text-sm text-navy-deep">{rec.title}</span>
                        <div className="text-[11px] font-medium text-sage-base">
                          {ADAPTATION_LABELS[(rec.adaptationType as RecommendationAdaptationType) || 'new'] || 'Focused step'}
                        </div>
                      </div>
                      <span className="text-xs text-neutral-muted tabular-nums capitalize">
                        {rec.priority} priority · review in ~{rec.suggestedDurationDays} days ·{' '}
                        {String(rec.status || 'suggested').replace(/_/g, ' ')}
                      </span>
                    </div>
                    <p className="text-xs sm:text-sm text-neutral-text leading-relaxed">
                      <strong className="text-navy-medium">What to do:</strong> {rec.description}
                    </p>
                    <div className="space-y-1 text-xs text-neutral-muted">
                      <p>
                        <strong className="text-navy-medium">Why suggested:</strong> {rec.reason}
                      </p>
                      {(rec.relatedObservations || rec.relatedObservation) && (
                        <p>
                          <strong className="text-navy-medium">What supports this:</strong>{' '}
                          {rec.relatedObservations || rec.relatedObservation}
                          {rec.relatedHistoricalData ? ` · ${rec.relatedHistoricalData}` : ''}
                        </p>
                      )}
                      {rec.expectedObservation && (
                        <p>
                          <strong className="text-navy-medium">What to watch for:</strong>{' '}
                          {rec.expectedObservation}
                        </p>
                      )}
                    </div>
                    {rec.id && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {(
                          [
                            { status: 'accepted', label: 'Accept' },
                            { status: 'in_progress', label: 'In Progress' },
                            { status: 'followed', label: 'Followed' },
                            { status: 'partially_followed', label: 'Partially Followed' },
                            { status: 'not_followed', label: 'Not Followed' },
                            { status: 'paused', label: 'Pause' },
                          ] as const
                        ).map((btn) => (
                          <button
                            key={btn.status}
                            type="button"
                            disabled={updatingRecId === rec.id}
                            onClick={() => handleQuickRecAction(rec, btn.status)}
                            className={`px-3 py-1 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                              rec.status === btn.status
                                ? 'bg-navy-deep text-neutral-bg border-navy-deep'
                                : 'bg-neutral-card text-navy-medium border-sage-tint hover:bg-sage-tint/50'
                            }`}
                          >
                            {btn.label}
                          </button>
                        ))}
                        <button
                          type="button"
                          disabled={updatingRecId === rec.id}
                          onClick={() =>
                            handleQuickRecAction(
                              rec,
                              rec.status === 'suggested' || rec.status === 'accepted' || rec.status === 'in_progress'
                                ? 'followed'
                                : rec.status,
                              'not_working'
                            )
                          }
                          className={`px-3 py-1 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                            rec.parentFeedback === 'not_working'
                              ? 'bg-amber-base/15 text-navy-deep border-amber-base'
                              : 'bg-neutral-card text-navy-medium border-sage-tint hover:bg-sage-tint/50'
                          }`}
                        >
                          Not Working
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {activeReview.parentActionPlan.length > 0 && (
                <div className="pt-3 border-t border-sage-tint/70 space-y-2">
                  <div className="text-xs font-semibold text-navy-deep">
                    Next Few Days Action Outline
                  </div>
                  <div className="space-y-1.5 text-xs text-neutral-text">
                    {activeReview.parentActionPlan.map((step, i) => (
                      <div key={i} className="flex items-start gap-2">
                        <span className="font-semibold text-navy-medium tabular-nums shrink-0">
                          Day {step.day}:
                        </span>
                        <span>{step.action}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* E. What Should Parents Record Next? */}
          <div className="bg-neutral-card rounded-2xl border border-sage-tint p-6 space-y-3">
            <h3 className="text-base font-semibold text-navy-deep">
              E. What Should Parents Record Next?
            </h3>
            <ul className="space-y-1.5 text-xs sm:text-sm text-neutral-text list-disc pl-4">
              {activeReview.whatToRecordNext.map((item, i) => (
                <li key={i}>{item}</li>
              ))}
            </ul>
            {activeReview.followUpQuestions.length > 0 && (
              <div className="pt-3 border-t border-sage-tint/60 space-y-1">
                <div className="text-xs font-semibold text-navy-medium">
                  Helpful reflection questions for your next check-in
                </div>
                <ul className="space-y-1 text-xs text-neutral-muted list-disc pl-4">
                  {activeReview.followUpQuestions.map((q, i) => (
                    <li key={i}>{q}</li>
                  ))}
                </ul>
              </div>
            )}
            <div className="pt-2 text-xs text-navy-medium font-medium">
              Next suggested review: {activeReview.nextReviewSuggested}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
