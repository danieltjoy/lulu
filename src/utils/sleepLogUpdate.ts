import { SleepLogEntry, validateSleepLogInput } from './sleepProfileAnalytics.ts';
import { isValidCalendarDate, isValidIdString } from './sleepValidation.ts';

export const SLEEP_LOG_STRING_FIELDS = [
  'wakeTime',
  'bedtime',
  'fellAsleepTime',
  'napStart',
  'napEnd',
  'fallingAsleepBehavior',
  'notableChanges',
  'resettledWith',
  'parentNotes',
] as const;

export const SLEEP_LOG_NUMBER_FIELDS = [
  'nightWakingsCount',
  'nightWakingDurationMinutes',
  'napCount',
  'napDurationMinutes',
] as const;

export const SLEEP_LOG_ENUM_FIELDS = [
  'neededParentAssistance',
  'parentFeeling',
  'followedRoutine',
] as const;

export const SLEEP_LOG_BOOLEAN_FIELDS = [
  'napSkipped',
  'resistedBedtime',
  'wokeCrying',
  'requiredComfort',
  'isEstimated',
] as const;

export type SleepLogStringField = (typeof SLEEP_LOG_STRING_FIELDS)[number];
export type SleepLogNumberField = (typeof SLEEP_LOG_NUMBER_FIELDS)[number];
export type SleepLogEnumField = (typeof SLEEP_LOG_ENUM_FIELDS)[number];
export type SleepLogBooleanField = (typeof SLEEP_LOG_BOOLEAN_FIELDS)[number];
export type SleepLogClearableField =
  | SleepLogStringField
  | SleepLogNumberField
  | SleepLogEnumField
  | SleepLogBooleanField;

export interface BuildSleepLogUpdateOptions {
  clearFields?: readonly SleepLogClearableField[];
  clearStaleNapZeroFields?: boolean;
  strictKeys?: boolean;
}

export type SleepLogWriteMode = 'in_place' | 'migrate_date_key';

export interface SleepLogUpdatePlan {
  mode: SleepLogWriteMode;
  sourceLogId: string;
  targetLogId: string;
  validatedEntry: SleepLogEntry;
  /** Fields to write in updateDoc (excluding serverTimestamp updatedAt). */
  setFields: Record<string, unknown>;
  /** Optional fields explicitly cleared (mapped to Firestore deleteField()). */
  fieldsToDelete: SleepLogClearableField[];
  /** Complete Firestore document fields (excluding serverTimestamp createdAt/updatedAt) for atomic date-key migration. */
  migratedDocument: Record<string, unknown>;
}

export type BuildSleepLogUpdatePlanResult =
  | { ok: true; plan: SleepLogUpdatePlan }
  | { ok: false; error: string };

const hasOwn = (obj: Record<string, unknown>, key: string): boolean =>
  Object.prototype.hasOwnProperty.call(obj, key);

/**
 * Deterministic date-keyed IDs use exact YYYY-MM-DD calendar dates.
 * Legacy auto-generated Firestore IDs do not match YYYY-MM-DD and preserve identity in place.
 */
export function isDateKeyedSleepLogId(logId: string): boolean {
  return isValidCalendarDate(logId);
}

/**
 * Pure update planner for F-04 sleep log editing:
 * - Distinguishes omitted fields (undefined / absent -> preserved from existing)
 *   from explicitly cleared fields (null, '', or listed in options.clearFields -> deleted via deleteField()).
 * - Never stores Firestore null values (incompatible with isValidSleepLog rules).
 * - Rejects edits that leave an invalid or observationless sleep record.
 * - Selects 'migrate_date_key' when a deterministic YYYY-MM-DD document ID's date changes,
 *   and 'in_place' when keeping the same date or editing a legacy auto-ID document.
 */
export function buildSleepLogUpdatePlan(params: {
  userId: string;
  profileId: string;
  logId: string;
  existing: Partial<SleepLogEntry>;
  rawInput: unknown;
  options?: BuildSleepLogUpdateOptions;
}): BuildSleepLogUpdatePlanResult {
  const { userId, profileId, logId, existing, rawInput, options } = params;

  if (!isValidIdString(userId) || !isValidIdString(profileId) || !isValidIdString(logId)) {
    return { ok: false, error: 'Invalid sleep log identifier.' };
  }
  if (!existing || typeof existing !== 'object') {
    return { ok: false, error: 'Existing sleep record could not be loaded.' };
  }
  if (existing.userId && existing.userId !== userId) {
    return { ok: false, error: 'Sleep record ownership conflict detected.' };
  }
  if (existing.profileId && existing.profileId !== profileId) {
    return { ok: false, error: 'Sleep record belongs to a different child profile.' };
  }
  if (!rawInput || typeof rawInput !== 'object' || Array.isArray(rawInput)) {
    return { ok: false, error: 'Invalid sleep log entry.' };
  }

  const body = rawInput as Record<string, unknown>;
  const explicitClearSet = new Set<SleepLogClearableField>(options?.clearFields ?? []);

  // Validate only explicitly provided non-cleared fields in rawInput first so invalid types
  // (e.g. non-boolean or bad string) are never masked by existing stored values.
  const mergedCandidate: Record<string, unknown> = {
    userId,
    profileId,
    date:
      hasOwn(body, 'date') && body.date !== undefined
        ? body.date
        : existing.date,
  };

  const clearedFields = new Set<SleepLogClearableField>();
  const explicitlyProvidedFields = new Set<SleepLogClearableField>();

  const processStringField = (field: SleepLogStringField) => {
    const rawVal = body[field];
    const isOmitted = !hasOwn(body, field) || rawVal === undefined;
    if (explicitClearSet.has(field) || rawVal === null) {
      clearedFields.add(field);
      return;
    }
    if (isOmitted) {
      if (typeof existing[field] === 'string' && existing[field]!.trim() !== '') {
        mergedCandidate[field] = existing[field];
      }
      return;
    }
    if (typeof rawVal !== 'string') {
      mergedCandidate[field] = rawVal;
      explicitlyProvidedFields.add(field);
      return;
    }
    if (rawVal.trim() === '') {
      clearedFields.add(field);
      return;
    }
    mergedCandidate[field] = rawVal;
    explicitlyProvidedFields.add(field);
  };

  const processNumberField = (field: SleepLogNumberField) => {
    const rawVal = body[field];
    const isOmitted = !hasOwn(body, field) || rawVal === undefined;
    if (explicitClearSet.has(field) || rawVal === null || rawVal === '') {
      clearedFields.add(field);
      return;
    }
    if (isOmitted) {
      if (typeof existing[field] === 'number' && Number.isFinite(existing[field])) {
        mergedCandidate[field] = existing[field];
      }
      return;
    }
    mergedCandidate[field] = rawVal;
    explicitlyProvidedFields.add(field);
  };

  const processEnumField = (field: SleepLogEnumField) => {
    const rawVal = body[field];
    const isOmitted = !hasOwn(body, field) || rawVal === undefined;
    if (explicitClearSet.has(field) || rawVal === null || rawVal === '') {
      clearedFields.add(field);
      return;
    }
    if (isOmitted) {
      if (existing[field]) {
        mergedCandidate[field] = existing[field];
      }
      return;
    }
    mergedCandidate[field] = rawVal;
    explicitlyProvidedFields.add(field);
  };

  const processBooleanField = (field: SleepLogBooleanField) => {
    const rawVal = body[field];
    const isOmitted = !hasOwn(body, field) || rawVal === undefined;
    if (explicitClearSet.has(field) || rawVal === null || rawVal === '') {
      clearedFields.add(field);
      return;
    }
    if (isOmitted) {
      if (typeof existing[field] === 'boolean') {
        mergedCandidate[field] = existing[field];
      }
      return;
    }
    mergedCandidate[field] = rawVal;
    explicitlyProvidedFields.add(field);
  };

  for (const f of SLEEP_LOG_STRING_FIELDS) processStringField(f);
  for (const f of SLEEP_LOG_NUMBER_FIELDS) processNumberField(f);
  for (const f of SLEEP_LOG_ENUM_FIELDS) processEnumField(f);
  for (const f of SLEEP_LOG_BOOLEAN_FIELDS) processBooleanField(f);

  const check = validateSleepLogInput(mergedCandidate, {
    strictKeys: options?.strictKeys,
    expectedUserId: userId,
    expectedProfileId: profileId,
  });

  if (!check.ok) {
    return {
      ok: false,
      error: 'error' in check ? check.error : 'Invalid sleep log entry.',
    };
  }

  const validated = check.data;

  // Handle nap-skip transitions & stale zero cleanup
  if (validated.napSkipped) {
    // When napSkipped is true, napStart/napEnd are cleared cleanly
    if (hasOwn(existing, 'napStart') || clearedFields.has('napStart')) clearedFields.add('napStart');
    if (hasOwn(existing, 'napEnd') || clearedFields.has('napEnd')) clearedFields.add('napEnd');
    delete validated.napStart;
    delete validated.napEnd;
  } else {
    const shouldClearZeroNapCount =
      clearedFields.has('napCount') ||
      (options?.clearStaleNapZeroFields &&
        !explicitlyProvidedFields.has('napCount') &&
        !validated.napStart &&
        !validated.napEnd &&
        (validated.napCount === undefined || validated.napCount === 0));
    const shouldClearZeroNapDuration =
      clearedFields.has('napDurationMinutes') ||
      (options?.clearStaleNapZeroFields &&
        !explicitlyProvidedFields.has('napDurationMinutes') &&
        !validated.napStart &&
        !validated.napEnd &&
        (validated.napDurationMinutes === undefined || validated.napDurationMinutes === 0));

    if (shouldClearZeroNapCount) {
      clearedFields.add('napCount');
      delete validated.napCount;
    }
    if (shouldClearZeroNapDuration) {
      clearedFields.add('napDurationMinutes');
      delete validated.napDurationMinutes;
    }
  }

  // If napSkipped itself was explicitly cleared via null/clearFields, delete it rather than storing false.
  const napSkippedExplicitlyCleared = clearedFields.has('napSkipped');
  const napSkippedOmittedAndPreviouslyUnset =
    !explicitlyProvidedFields.has('napSkipped') && existing.napSkipped === undefined;

  const isMigrating = isDateKeyedSleepLogId(logId) && validated.date !== logId;
  const targetLogId = isMigrating ? validated.date : logId;

  // Build full document for migration case (no nulls, respects omitted existing fields and deletions)
  const migratedDocument: Record<string, unknown> = {
    userId,
    profileId,
    date: validated.date,
  };

  for (const field of SLEEP_LOG_STRING_FIELDS) {
    if (!clearedFields.has(field) && typeof validated[field] === 'string' && validated[field] !== '') {
      migratedDocument[field] = validated[field];
    }
  }
  for (const field of SLEEP_LOG_NUMBER_FIELDS) {
    if (!clearedFields.has(field) && typeof validated[field] === 'number') {
      migratedDocument[field] = validated[field];
    }
  }
  for (const field of SLEEP_LOG_ENUM_FIELDS) {
    if (!clearedFields.has(field) && validated[field]) {
      migratedDocument[field] = validated[field];
    }
  }
  for (const field of SLEEP_LOG_BOOLEAN_FIELDS) {
    if (field === 'napSkipped') {
      if (!napSkippedExplicitlyCleared && !napSkippedOmittedAndPreviouslyUnset) {
        migratedDocument.napSkipped = Boolean(validated.napSkipped);
      }
      continue;
    }
    if (!clearedFields.has(field) && typeof validated[field] === 'boolean') {
      migratedDocument[field] = validated[field];
    }
  }

  // Build targeted updateSetFields + fieldsToDelete for in-place updateDoc
  const setFields: Record<string, unknown> = {
    date: validated.date,
  };

  for (const field of SLEEP_LOG_STRING_FIELDS) {
    if (clearedFields.has(field)) continue;
    if (explicitlyProvidedFields.has(field) && validated[field]) {
      setFields[field] = validated[field];
    }
  }
  for (const field of SLEEP_LOG_NUMBER_FIELDS) {
    if (clearedFields.has(field)) continue;
    if (typeof validated[field] === 'number') {
      const changedOrDerived =
        explicitlyProvidedFields.has(field) ||
        validated[field] !== existing[field];
      if (changedOrDerived) {
        setFields[field] = validated[field];
      }
    }
  }
  for (const field of SLEEP_LOG_ENUM_FIELDS) {
    if (clearedFields.has(field)) continue;
    if (explicitlyProvidedFields.has(field) && validated[field]) {
      setFields[field] = validated[field];
    }
  }
  for (const field of SLEEP_LOG_BOOLEAN_FIELDS) {
    if (clearedFields.has(field)) continue;
    if (field === 'napSkipped') {
      if (explicitlyProvidedFields.has('napSkipped') && typeof validated.napSkipped === 'boolean') {
        setFields.napSkipped = validated.napSkipped;
      }
      continue;
    }
    if (explicitlyProvidedFields.has(field) && typeof validated[field] === 'boolean') {
      setFields[field] = validated[field];
    }
  }

  // Re-check strict key constraints if caller supplied unknown keys in strict mode
  const fieldsToDelete = Array.from(clearedFields);

  return {
    ok: true,
    plan: {
      mode: isMigrating ? 'migrate_date_key' : 'in_place',
      sourceLogId: logId,
      targetLogId,
      validatedEntry: validated,
      setFields,
      fieldsToDelete,
      migratedDocument,
    },
  };
}
