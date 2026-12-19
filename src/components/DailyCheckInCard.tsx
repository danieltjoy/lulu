import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, AlertCircle, Loader2, ClipboardCheck, ArrowRight } from 'lucide-react';
import { ChildProfileRecord, getTodayDateString } from '../utils/sleepProfileAnalytics';
import { upsertDailyCheckInLog } from '../services/adaptiveReviewService';

interface DailyCheckInCardProps {
  userId: string;
  profile: ChildProfileRecord;
  onSaved: () => Promise<void> | void;
  onOpenProgressReview?: () => void;
}

const BEDTIME_PRESETS = [
  'Smooth & calm',
  'Needed extra comfort',
  'Mild protest / stalling',
  'Hard resistance / tears',
];

export default function DailyCheckInCard({
  userId,
  profile,
  onSaved,
  onOpenProgressReview,
}: DailyCheckInCardProps) {
  const [date, setDate] = useState(() => getTodayDateString(profile.timezone));
  const dateManuallyChangedRef = useRef(false);
  const prevProfileIdRef = useRef(profile.id);

  useEffect(() => {
    if (prevProfileIdRef.current !== profile.id) {
      prevProfileIdRef.current = profile.id;
      dateManuallyChangedRef.current = false;
      setDate(getTodayDateString(profile.timezone));
      return;
    }
    if (!dateManuallyChangedRef.current) {
      setDate(getTodayDateString(profile.timezone));
    }
  }, [profile.id, profile.timezone]);
  const [bedtimeOutcome, setBedtimeOutcome] = useState('');
  const [nightWakingsCount, setNightWakingsCount] = useState('');
  const [resettledWith, setResettledWith] = useState('');
  const [napSummary, setNapSummary] = useState<'great' | 'short' | 'skipped' | 'varied' | ''>('');
  const [followedRoutine, setFollowedRoutine] = useState<'yes' | 'mostly' | 'no' | ''>('');
  const [notableChanges, setNotableChanges] = useState('');
  const [parentFeeling, setParentFeeling] = useState<
    'calm' | 'hopeful' | 'tired' | 'stressed' | 'overwhelmed' | ''
  >('');
  const [parentNotes, setParentNotes] = useState('');

  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile.id) return;

    setStatusMsg(null);
    const hasInput = Boolean(
      bedtimeOutcome.trim() ||
        nightWakingsCount !== '' ||
        resettledWith.trim() ||
        napSummary ||
        followedRoutine ||
        notableChanges.trim() ||
        parentFeeling ||
        parentNotes.trim()
    );
    if (!hasInput) {
      setStatusMsg({
        type: 'err',
        text: 'Answer at least one check-in question before saving (any other questions can be skipped).',
      });
      return;
    }

    setSaving(true);
    try {
      const lowerBedtime = bedtimeOutcome.toLowerCase();
      const resistedBedtime =
        lowerBedtime.includes('resist') ||
        lowerBedtime.includes('stalling') ||
        lowerBedtime.includes('protest') ||
        lowerBedtime.includes('tears') ||
        lowerBedtime.includes('cry');

      await upsertDailyCheckInLog(userId, profile.id, {
        date,
        bedtimeOutcome: bedtimeOutcome.trim() || undefined,
        resistedBedtime: bedtimeOutcome.trim() ? resistedBedtime : undefined,
        nightWakingsCount: nightWakingsCount === '' ? undefined : Number(nightWakingsCount),
        resettledWith: resettledWith.trim() || undefined,
        napSummary,
        followedRoutine,
        notableChanges: notableChanges.trim() || undefined,
        parentFeeling,
        parentNotes: parentNotes.trim() || undefined,
      });

      await onSaved();

      setBedtimeOutcome('');
      setNightWakingsCount('');
      setResettledWith('');
      setNapSummary('');
      setFollowedRoutine('');
      setNotableChanges('');
      setParentFeeling('');
      setParentNotes('');
      setStatusMsg({
        type: 'ok',
        text: `Check-in saved for ${date}. Your sleep trends and adaptive context are now updated.`,
      });
    } catch (err: any) {
      setStatusMsg({
        type: 'err',
        text: err?.message || 'Unable to save daily check-in right now.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="bg-neutral-card rounded-2xl border border-sage-tint p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-sage-tint/70 pb-4">
        <div>
          <h3 className="text-lg font-semibold text-navy-deep flex items-center gap-2">
            <ClipboardCheck className="w-4 h-4 text-sage-base" />
            Quick Daily Sleep Check-In
          </h3>
          <p className="text-xs text-neutral-muted mt-0.5">
            Takes under 60 seconds for {profile.toddlerName}. Skip anything you didn&apos;t observe — saving updates history without generating a new plan until you ask.
          </p>
        </div>
        <div className="shrink-0">
          <label htmlFor="checkin-date" className="sr-only">
            Check-in date
          </label>
          <input
            id="checkin-date"
            type="date"
            value={date}
            onChange={(e) => {
              dateManuallyChangedRef.current = true;
              setDate(e.target.value);
            }}
            className="px-3 py-1.5 text-xs border rounded-lg bg-neutral-bg border-sage-light text-neutral-text tabular-nums"
          />
        </div>
      </div>

      {statusMsg && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
            statusMsg.type === 'ok'
              ? 'bg-sage-tint/40 border-sage-base/40 text-navy-deep'
              : 'bg-cream-base border-amber-base/40 text-navy-deep'
          }`}
        >
          <div className="flex items-center gap-2">
            {statusMsg.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 text-sage-base shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-amber-base shrink-0" />
            )}
            <span>{statusMsg.text}</span>
          </div>
          {statusMsg.type === 'ok' && onOpenProgressReview && (
            <button
              type="button"
              onClick={onOpenProgressReview}
              className="inline-flex items-center gap-1.5 font-semibold text-navy-deep hover:underline whitespace-nowrap shrink-0"
            >
              Review Sleep Progress
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* 1. How did bedtime go? */}
          <div className="space-y-1.5">
            <label htmlFor="checkin-bedtime" className="text-xs font-medium text-navy-deep">
              1. How did bedtime go?
            </label>
            <div className="flex flex-wrap gap-1.5 mb-1.5">
              {BEDTIME_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setBedtimeOutcome(preset === bedtimeOutcome ? '' : preset)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors ${
                    bedtimeOutcome === preset
                      ? 'bg-navy-deep text-neutral-bg border-navy-deep'
                      : 'bg-neutral-bg border-sage-tint text-navy-medium hover:bg-sage-tint/40'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
            <input
              id="checkin-bedtime"
              type="text"
              maxLength={200}
              value={bedtimeOutcome}
              onChange={(e) => setBedtimeOutcome(e.target.value)}
              placeholder="Or describe briefly (optional)"
              className="w-full px-3 py-2 text-xs border rounded-lg bg-neutral-bg border-sage-light text-neutral-text"
            />
          </div>

          {/* 2. Night wakings + 3. Resettling */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="checkin-wakings" className="text-xs font-medium text-navy-deep">
                2. Night wakings (count)
              </label>
              <input
                id="checkin-wakings"
                type="number"
                min={0}
                max={15}
                value={nightWakingsCount}
                onChange={(e) => setNightWakingsCount(e.target.value)}
                placeholder="Skip if unsure"
                className="w-full px-3 py-2 text-xs border rounded-lg bg-neutral-bg border-sage-light text-neutral-text tabular-nums"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="checkin-resettle" className="text-xs font-medium text-navy-deep">
                3. How did {profile.toddlerName} resettle?
              </label>
              <input
                id="checkin-resettle"
                type="text"
                maxLength={200}
                value={resettledWith}
                onChange={(e) => setResettledWith(e.target.value)}
                placeholder="e.g. Verbal check, rocking, own"
                className="w-full px-3 py-2 text-xs border rounded-lg bg-neutral-bg border-sage-light text-neutral-text"
              />
            </div>
          </div>

          {/* 4. Naps */}
          <div className="space-y-1.5">
            <label htmlFor="checkin-naps" className="text-xs font-medium text-navy-deep">
              4. How did naps go today?
            </label>
            <select
              id="checkin-naps"
              value={napSummary}
              onChange={(e) => setNapSummary(e.target.value as any)}
              className="w-full px-3 py-2 text-xs border rounded-lg bg-neutral-bg border-sage-light text-neutral-text"
            >
              <option value="">Skip / Not applicable</option>
              <option value="great">Settled well / good nap duration</option>
              <option value="short">Short nap or hard to settle</option>
              <option value="varied">Varied / off usual timing</option>
              <option value="skipped">Nap skipped completely</option>
            </select>
          </div>

          {/* 5. Followed routine */}
          <div className="space-y-1.5">
            <label htmlFor="checkin-routine" className="text-xs font-medium text-navy-deep">
              5. Did you follow the suggested routine?
            </label>
            <select
              id="checkin-routine"
              value={followedRoutine}
              onChange={(e) => setFollowedRoutine(e.target.value as any)}
              className="w-full px-3 py-2 text-xs border rounded-lg bg-neutral-bg border-sage-light text-neutral-text"
            >
              <option value="">Skip</option>
              <option value="yes">Yes — followed closely</option>
              <option value="mostly">Mostly followed</option>
              <option value="no">No — could not follow today</option>
            </select>
          </div>

          {/* 6. Anything different today */}
          <div className="space-y-1.5">
            <label htmlFor="checkin-changes" className="text-xs font-medium text-navy-deep">
              6. Anything different today?
            </label>
            <input
              id="checkin-changes"
              type="text"
              maxLength={300}
              value={notableChanges}
              onChange={(e) => setNotableChanges(e.target.value)}
              placeholder="e.g. Teething, travel, mild cold, missed nap at daycare"
              className="w-full px-3 py-2 text-xs border rounded-lg bg-neutral-bg border-sage-light text-neutral-text"
            />
          </div>

          {/* 7. Parent confidence */}
          <div className="space-y-1.5">
            <label htmlFor="checkin-feeling" className="text-xs font-medium text-navy-deep">
              7. How confident do you feel about the plan?
            </label>
            <select
              id="checkin-feeling"
              value={parentFeeling}
              onChange={(e) => setParentFeeling(e.target.value as any)}
              className="w-full px-3 py-2 text-xs border rounded-lg bg-neutral-bg border-sage-light text-neutral-text"
            >
              <option value="">Skip</option>
              <option value="calm">Calm &amp; steady</option>
              <option value="hopeful">Hopeful — seeing small shifts</option>
              <option value="tired">Tired but continuing</option>
              <option value="stressed">Stressed / unsure</option>
              <option value="overwhelmed">Overwhelmed — need gentler pacing</option>
            </select>
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="checkin-notes" className="text-xs font-medium text-navy-deep">
            Additional brief note (optional)
          </label>
          <input
            id="checkin-notes"
            type="text"
            maxLength={300}
            value={parentNotes}
            onChange={(e) => setParentNotes(e.target.value)}
            placeholder="Any observation you want your sleep coach to consider next time..."
            className="w-full px-3 py-2 text-xs border rounded-lg bg-neutral-bg border-sage-light text-neutral-text"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <span className="text-[11px] text-neutral-muted">
            Updates today&apos;s sleep record and recalculates trend metrics immediately.
          </span>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-navy-deep hover:bg-navy-medium text-neutral-bg text-xs sm:text-sm font-medium transition-colors disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            Save Daily Check-In
          </button>
        </div>
      </form>
    </section>
  );
}
