import React, { useState } from 'react';
import {
  CheckCircle2,
  PauseCircle,
  Loader2,
  AlertCircle,
  ListChecks,
  MessageSquare,
} from 'lucide-react';
import {
  ParentRecommendationFeedback,
  RecommendationRecord,
  RecommendationStatus,
} from '../utils/adaptiveSafety';
import { getTodayDateString } from '../utils/sleepProfileAnalytics';
import { updateRecommendationTracking } from '../services/adaptiveReviewService';

interface RecommendationsPanelProps {
  toddlerName: string;
  timezone?: string;
  recommendations: RecommendationRecord[];
  onUpdated: (updated: RecommendationRecord) => void;
  onRequestReview?: () => void;
}

const STATUS_LABELS: Record<RecommendationStatus, string> = {
  suggested: 'Suggested',
  accepted: 'Accepted',
  in_progress: 'In Progress',
  followed: 'Followed',
  partially_followed: 'Partially Followed',
  not_followed: 'Not Followed',
  paused: 'Paused',
  completed: 'Completed',
  superseded: 'Superseded',
};

const FEEDBACK_OPTIONS: Array<{ value: ParentRecommendationFeedback; label: string }> = [
  { value: 'working', label: 'This is working' },
  { value: 'partly_working', label: 'This is partly working' },
  { value: 'not_working', label: 'This is not working' },
  { value: 'not_tried', label: 'I have not tried this yet' },
  { value: 'need_help', label: 'I need help implementing this' },
];

export default function RecommendationsPanel({
  toddlerName,
  timezone,
  recommendations,
  onUpdated,
  onRequestReview,
}: RecommendationsPanelProps) {
  const [savingId, setSavingId] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [draftFeedback, setDraftFeedback] = useState<Record<string, ParentRecommendationFeedback>>({});
  const [draftComment, setDraftComment] = useState<Record<string, string>>({});

  const activeRecs = recommendations.filter(
    (r) => r.status !== 'completed' && r.status !== 'superseded'
  );
  const archivedRecs = recommendations.filter(
    (r) => r.status === 'completed' || r.status === 'superseded'
  );

  const handleQuickStatus = async (
    rec: RecommendationRecord,
    status: RecommendationStatus,
    feedbackOverride?: ParentRecommendationFeedback
  ) => {
    if (!rec.id) return;
    setSavingId(rec.id);
    setErrMsg(null);
    const todayStr = getTodayDateString(timezone);
    try {
      await updateRecommendationTracking(
        rec.id,
        {
          status,
          ...(feedbackOverride ? { parentFeedback: feedbackOverride } : {}),
          reviewDate: todayStr,
        },
        { expectedProfileId: rec.profileId }
      );
      onUpdated({
        ...rec,
        status,
        ...(feedbackOverride ? { parentFeedback: feedbackOverride } : {}),
        reviewDate: todayStr,
      });
    } catch {
      setErrMsg('Unable to update recommendation status right now.');
    } finally {
      setSavingId(null);
    }
  };

  const handleSaveFeedback = async (rec: RecommendationRecord) => {
    if (!rec.id) return;
    setSavingId(rec.id);
    setErrMsg(null);
    const selectedFeedback = draftFeedback[rec.id] || rec.parentFeedback || 'partly_working';
    const comment = draftComment[rec.id] ?? rec.parentComment ?? '';
    const todayStr = getTodayDateString(timezone);
    try {
      await updateRecommendationTracking(
        rec.id,
        {
          parentFeedback: selectedFeedback,
          parentComment: comment,
          reviewDate: todayStr,
        },
        { expectedProfileId: rec.profileId }
      );
      onUpdated({
        ...rec,
        parentFeedback: selectedFeedback,
        parentComment: comment,
        reviewDate: todayStr,
      });
    } catch {
      setErrMsg('Unable to save your feedback right now.');
    } finally {
      setSavingId(null);
    }
  };

  if (recommendations.length === 0) {
    return (
      <section className="bg-neutral-card rounded-2xl border border-sage-tint p-8 text-center space-y-3">
        <ListChecks className="w-8 h-8 text-sage-base mx-auto" />
        <h3 className="text-base font-semibold text-navy-deep">
          No tracked recommendations for {toddlerName} yet
        </h3>
        <p className="text-xs sm:text-sm text-neutral-muted max-w-lg mx-auto">
          Run a Sleep Progress Review once you have logged a few nights. Each recommendation will appear here so you can mark what worked, pause what didn&apos;t, and feed real outcomes into future coaching.
        </p>
        {onRequestReview && (
          <button
            type="button"
            onClick={onRequestReview}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-navy-deep text-neutral-bg text-xs sm:text-sm font-medium hover:bg-navy-medium"
          >
            Go to Sleep Progress Review
          </button>
        )}
      </section>
    );
  }

  return (
    <section className="space-y-6">
      {errMsg && (
        <div className="p-3 rounded-xl bg-cream-base border border-amber-base/40 text-xs text-navy-deep flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-amber-base shrink-0" />
          <span>{errMsg}</span>
        </div>
      )}

      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-lg font-semibold text-navy-deep">
              Active Coaching Recommendations ({activeRecs.length})
            </h3>
            <p className="text-xs text-neutral-muted">
              Opening a plan never marks advice as followed. Update status and share feedback below so future AI reviews adapt accurately.
            </p>
          </div>
        </div>

        <div className="space-y-4">
          {activeRecs.map((rec) => {
            const busy = savingId === rec.id;
            const currentFeedback = (rec.id && draftFeedback[rec.id]) || rec.parentFeedback || '';
            const currentComment =
              rec.id && draftComment[rec.id] !== undefined ? draftComment[rec.id] : rec.parentComment || '';

            return (
              <div
                key={rec.id}
                className="bg-neutral-card rounded-2xl border border-sage-tint p-5 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                  <div className="space-y-1">
                    <h4 className="text-base font-semibold text-navy-deep">{rec.title}</h4>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-muted">
                      <span className="font-medium text-navy-medium">
                        Status: {STATUS_LABELS[rec.status] || rec.status}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="capitalize">Priority: {rec.priority || 'normal'}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">Try for ~{rec.suggestedDurationDays || 4} days</span>
                      {rec.aiAction && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="capitalize">Coach guidance: {rec.aiAction}</span>
                        </>
                      )}
                    </div>
                  </div>
                  {rec.reviewDate && (
                    <span className="text-xs text-neutral-muted tabular-nums whitespace-nowrap">
                      Updated {rec.reviewDate}
                    </span>
                  )}
                </div>

                <p className="text-sm text-neutral-text leading-relaxed">{rec.description}</p>

                <div className="text-xs text-neutral-muted space-y-1 pt-2 border-t border-sage-tint/60">
                  {rec.adaptationType && (
                    <div>
                      <strong className="text-navy-medium">Adjustment type:</strong>{' '}
                      <span className="capitalize">{rec.adaptationType}</span>
                    </div>
                  )}
                  <div>
                    <strong className="text-navy-medium">Why suggested:</strong> {rec.reason}
                  </div>
                  {(rec.relatedObservations || rec.relatedHistoricalData) && (
                    <div>
                      <strong className="text-navy-medium">Supporting history:</strong>{' '}
                      {[rec.relatedObservations, rec.relatedHistoricalData].filter(Boolean).join(' · ')}
                    </div>
                  )}
                  {rec.expectedObservation && (
                    <div>
                      <strong className="text-navy-medium">What to watch for:</strong>{' '}
                      {rec.expectedObservation}
                    </div>
                  )}
                </div>

                {/* Status Action Buttons */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {(
                    [
                      { status: 'accepted', label: 'Accept' },
                      { status: 'in_progress', label: 'In Progress' },
                      { status: 'followed', label: 'Followed' },
                      { status: 'partially_followed', label: 'Partially Followed' },
                      { status: 'not_followed', label: 'Not Followed' },
                      { status: 'paused', label: 'Pause' },
                      { status: 'completed', label: 'Completed' },
                    ] as Array<{
                      status: RecommendationStatus;
                      label: string;
                    }>
                  ).map((btn) => {
                    const isCurrent = rec.status === btn.status;
                    return (
                      <button
                        key={btn.status}
                        type="button"
                        disabled={busy}
                        onClick={() => handleQuickStatus(rec, btn.status)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                          isCurrent
                            ? 'bg-navy-deep text-neutral-bg border-navy-deep'
                            : 'bg-neutral-bg text-navy-medium border-sage-tint hover:bg-sage-tint/50'
                        } disabled:opacity-50`}
                      >
                        {btn.label}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      handleQuickStatus(
                        rec,
                        rec.status === 'suggested' || rec.status === 'accepted' || rec.status === 'in_progress'
                          ? 'followed'
                          : rec.status,
                        'not_working'
                      )
                    }
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                      rec.parentFeedback === 'not_working'
                        ? 'bg-amber-base/15 text-navy-deep border-amber-base'
                        : 'bg-neutral-bg text-navy-medium border-sage-tint hover:bg-sage-tint/50'
                    } disabled:opacity-50`}
                  >
                    Not Working
                  </button>
                  {busy && <Loader2 className="w-4 h-4 animate-spin text-sage-base ml-1" />}
                </div>

                {/* Parent Feedback & Optional Comment */}
                <div className="pt-3 border-t border-sage-tint/60 flex flex-col lg:flex-row lg:items-center gap-2.5">
                  <div className="flex items-center gap-2 shrink-0">
                    <MessageSquare className="w-3.5 h-3.5 text-sage-base" />
                    <select
                      aria-label={`Feedback for ${rec.title}`}
                      value={currentFeedback}
                      onChange={(e) =>
                        rec.id &&
                        setDraftFeedback((prev) => ({
                          ...prev,
                          [rec.id!]: e.target.value as ParentRecommendationFeedback,
                        }))
                      }
                      className="px-2.5 py-1.5 text-xs border rounded-lg bg-neutral-bg border-sage-light text-neutral-text"
                    >
                      <option value="">Select outcome feedback...</option>
                      {FEEDBACK_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <input
                    type="text"
                    maxLength={300}
                    value={currentComment}
                    onChange={(e) =>
                      rec.id &&
                      setDraftComment((prev) => ({
                        ...prev,
                        [rec.id!]: e.target.value,
                      }))
                    }
                    placeholder="Optional short comment on how it went..."
                    aria-label={`Comment for ${rec.title}`}
                    className="flex-1 px-3 py-1.5 text-xs border rounded-lg bg-neutral-bg border-sage-light text-neutral-text"
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleSaveFeedback(rec)}
                    className="px-3.5 py-1.5 rounded-lg bg-sage-tint hover:bg-sage-light/60 text-navy-deep text-xs font-medium transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
                  >
                    Save Feedback
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {archivedRecs.length > 0 && (
        <div className="space-y-3 pt-4 border-t border-sage-tint">
          <h4 className="text-sm font-semibold text-navy-medium">
            Completed &amp; Superseded Recommendations ({archivedRecs.length})
          </h4>
          <div className="divide-y divide-sage-tint/60 bg-neutral-card rounded-2xl border border-sage-tint overflow-hidden">
            {archivedRecs.map((rec) => (
              <div key={rec.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div className="space-y-0.5">
                  <div className="font-semibold text-navy-deep flex items-center gap-1.5">
                    {rec.status === 'completed' ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-sage-base" />
                    ) : (
                      <PauseCircle className="w-3.5 h-3.5 text-neutral-muted" />
                    )}
                    <span>{rec.title}</span>
                  </div>
                  <p className="text-neutral-muted">{rec.description}</p>
                  {rec.parentComment && (
                    <p className="text-navy-medium">Note: &ldquo;{rec.parentComment}&rdquo;</p>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0 text-neutral-muted">
                  <span>{STATUS_LABELS[rec.status] || rec.status}</span>
                  {rec.reviewDate && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{rec.reviewDate}</span>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
