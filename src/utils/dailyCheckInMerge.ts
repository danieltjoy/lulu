import type { SleepLogEntry } from './sleepProfileAnalytics.ts';

export interface DailyCheckInInput {
  date: string;
  bedtimeOutcome?: string;
  resistedBedtime?: boolean;
  nightWakingsCount?: number;
  resettledWith?: string;
  neededParentAssistance?: 'yes' | 'no' | 'unsure';
  napSummary?: 'great' | 'short' | 'skipped' | 'varied' | '';
  followedRoutine?: 'yes' | 'mostly' | 'no' | '';
  notableChanges?: string;
  parentFeeling?: 'calm' | 'hopeful' | 'tired' | 'stressed' | 'overwhelmed' | '';
  parentNotes?: string;
}

export interface CheckInCandidateDoc {
  id: string;
  data: Partial<SleepLogEntry>;
}

export type ResolveCheckInTargetResult =
  | { status: 'create' }
  | { status: 'update'; targetLogId: string; existing: Partial<SleepLogEntry> }
  | { status: 'error'; error: string };

/**
 * Resolves existing sleep log candidate(s) for a child + date:
 * - Rejects any cross-user or cross-child record mismatch (defense-in-depth).
 * - Rejects cleanly if multiple records already share the same child + date,
 *   never silently picking or overwriting an arbitrary duplicate.
 * - Preserves existing deterministic or legacy auto-generated document IDs on unique match.
 */
export function resolveCheckInTargetLog(
  candidates: readonly CheckInCandidateDoc[],
  scope: { userId: string; profileId: string; date: string }
): ResolveCheckInTargetResult {
  if (candidates.length === 0) {
    return { status: 'create' };
  }

  for (const item of candidates) {
    if (item.data.userId && item.data.userId !== scope.userId) {
      return {
        status: 'error',
        error: 'Sleep record ownership conflict detected. Cannot update another account record.',
      };
    }
    if (item.data.profileId && item.data.profileId !== scope.profileId) {
      return {
        status: 'error',
        error: 'Sleep record belongs to a different child profile and cannot be updated.',
      };
    }
  }

  if (candidates.length > 1) {
    return {
      status: 'error',
      error: `Multiple sleep records exist for ${scope.date}. Open Sleep History to resolve duplicate entries before saving a check-in.`,
    };
  }

  const unique = candidates[0];
  return {
    status: 'update',
    targetLogId: unique.id,
    existing: unique.data,
  };
}

const clampText = (val: unknown, max: number) => String(val ?? '').trim().slice(0, max);

/**
 * Merges parent check-in notes idempotently:
 * - Preserves existing manual notes without duplicating identical lines.
 * - Replaces any prior structured `Bedtime: ...` / `Naps: ...` check-in summary tags
 *   in place instead of appending duplicates across repeated submissions.
 * - Removes any stale `Naps: ...` summary tag if the parent marks naps as skipped.
 */
export function mergeCheckInParentNotes(
  existingNotes: string | undefined,
  input: {
    bedtimeOutcome?: string;
    napSummary?: DailyCheckInInput['napSummary'];
    parentNotes?: string;
  }
): string {
  const existingSegments = String(existingNotes || '')
    .split(/\s*\|\s*/)
    .map((s) => s.trim())
    .filter(Boolean);

  let bedtimeToken = '';
  let napsToken = '';
  const manualNotes: string[] = [];
  const seenManual = new Set<string>();

  for (const seg of existingSegments) {
    if (/^Bedtime:\s*/i.test(seg)) {
      bedtimeToken = seg;
      continue;
    }
    if (/^Naps:\s*/i.test(seg)) {
      napsToken = seg;
      continue;
    }
    const key = seg.toLowerCase();
    if (!seenManual.has(key)) {
      seenManual.add(key);
      manualNotes.push(seg);
    }
  }

  const nextBedtime = input.bedtimeOutcome?.trim();
  if (nextBedtime) {
    bedtimeToken = `Bedtime: ${clampText(nextBedtime, 200)}`;
  }

  if (input.napSummary === 'skipped') {
    napsToken = '';
  } else if (
    input.napSummary === 'great' ||
    input.napSummary === 'short' ||
    input.napSummary === 'varied'
  ) {
    napsToken = `Naps: ${input.napSummary}`;
  }

  const nextManualNote = input.parentNotes?.trim();
  if (nextManualNote) {
    const cleanNote = clampText(nextManualNote, 300);
    const key = cleanNote.toLowerCase();
    if (!seenManual.has(key)) {
      seenManual.add(key);
      manualNotes.push(cleanNote);
    }
  }

  return [...manualNotes, bedtimeToken, napsToken]
    .filter(Boolean)
    .join(' | ')
    .slice(0, 500);
}

/**
 * Pure merge helper for Daily Check-In -> SleepLogEntry payload:
 * - Preserves existing clock times and independent fields.
 * - Clears `napSkipped` cleanly when parent switches from 'skipped' to 'great'|'short'|'varied',
 *   and drops stale zeroed napCount/napDurationMinutes left by prior skipped-nap saves.
 */
export function buildMergedDailyCheckInPayload(
  existingInput: Partial<SleepLogEntry> | null | undefined,
  input: DailyCheckInInput
): {
  payload: Record<string, unknown>;
  clearStaleNapZeroFields: boolean;
} {
  const existing = existingInput || {};
  const napSummary = input.napSummary ?? '';
  const isClearingSkippedNap =
    napSummary === 'great' || napSummary === 'short' || napSummary === 'varied';

  const hasPositiveExistingNapDuration =
    typeof existing.napDurationMinutes === 'number' && existing.napDurationMinutes > 0;
  const hasPositiveExistingNapCount =
    typeof existing.napCount === 'number' && existing.napCount > 0;

  let napFields: Record<string, unknown> = {};
  let clearStaleNapZeroFields = false;

  if (napSummary === 'skipped') {
    napFields = { napSkipped: true };
  } else if (isClearingSkippedNap) {
    napFields = {
      napSkipped: false,
      ...(existing.napStart ? { napStart: existing.napStart } : {}),
      ...(existing.napEnd ? { napEnd: existing.napEnd } : {}),
      ...(hasPositiveExistingNapDuration
        ? { napDurationMinutes: existing.napDurationMinutes }
        : {}),
      ...(hasPositiveExistingNapCount ? { napCount: existing.napCount } : {}),
    };
    if (!hasPositiveExistingNapDuration || !hasPositiveExistingNapCount) {
      clearStaleNapZeroFields = true;
    }
  } else {
    // Question left blank: preserve existing nap data unchanged
    napFields = {
      napSkipped: Boolean(existing.napSkipped),
      ...(existing.napStart ? { napStart: existing.napStart } : {}),
      ...(existing.napEnd ? { napEnd: existing.napEnd } : {}),
      ...(typeof existing.napDurationMinutes === 'number'
        ? { napDurationMinutes: existing.napDurationMinutes }
        : {}),
      ...(typeof existing.napCount === 'number' ? { napCount: existing.napCount } : {}),
    };
  }

  const mergedNotes = mergeCheckInParentNotes(existing.parentNotes, {
    bedtimeOutcome: input.bedtimeOutcome,
    napSummary: input.napSummary,
    parentNotes: input.parentNotes,
  });

  const payload: Record<string, unknown> = {
    date: input.date,
    ...(existing.wakeTime ? { wakeTime: existing.wakeTime } : {}),
    ...(existing.bedtime ? { bedtime: existing.bedtime } : {}),
    ...(existing.fellAsleepTime ? { fellAsleepTime: existing.fellAsleepTime } : {}),
    ...napFields,
    ...(typeof input.nightWakingsCount === 'number'
      ? { nightWakingsCount: input.nightWakingsCount }
      : typeof existing.nightWakingsCount === 'number'
        ? { nightWakingsCount: existing.nightWakingsCount }
        : {}),
    ...(input.neededParentAssistance
      ? { neededParentAssistance: input.neededParentAssistance }
      : existing.neededParentAssistance
        ? { neededParentAssistance: existing.neededParentAssistance }
        : {}),
    ...(input.resettledWith?.trim()
      ? { resettledWith: clampText(input.resettledWith, 300) }
      : existing.resettledWith
        ? { resettledWith: existing.resettledWith }
        : {}),
    ...(typeof input.resistedBedtime === 'boolean'
      ? { resistedBedtime: input.resistedBedtime }
      : typeof existing.resistedBedtime === 'boolean'
        ? { resistedBedtime: existing.resistedBedtime }
        : {}),
    ...(input.followedRoutine
      ? { followedRoutine: input.followedRoutine }
      : existing.followedRoutine
        ? { followedRoutine: existing.followedRoutine }
        : {}),
    ...(input.notableChanges?.trim()
      ? { notableChanges: clampText(input.notableChanges, 300) }
      : existing.notableChanges
        ? { notableChanges: existing.notableChanges }
        : {}),
    ...(input.parentFeeling
      ? { parentFeeling: input.parentFeeling }
      : existing.parentFeeling
        ? { parentFeeling: existing.parentFeeling }
        : {}),
    ...(input.bedtimeOutcome?.trim()
      ? { fallingAsleepBehavior: clampText(input.bedtimeOutcome, 200) }
      : existing.fallingAsleepBehavior
        ? { fallingAsleepBehavior: existing.fallingAsleepBehavior }
        : {}),
    ...(mergedNotes ? { parentNotes: mergedNotes } : {}),
    isEstimated: existing.isEstimated ?? true,
  };

  return { payload, clearStaleNapZeroFields };
}
