import type { SleepLogEntry } from './sleepProfileAnalytics.ts';

declare global {
  interface Window {
    __LULLABY_FIRESTORE_FLAGS__?: {
      orderedQueries?: boolean;
    };
  }
}

export interface OrderedQuerySpec {
  id: string;
  collectionPath: string;
  whereFields: string[];
  orderByField: string;
  orderDirection: 'desc' | 'asc';
  defaultLimit: number | null;
  requiresCompositeIndex: boolean;
  compositeIndexFields?: string[];
  supportsCursorPagination: boolean;
}

export const ORDERED_QUERY_SPECS: readonly OrderedQuerySpec[] = [
  {
    id: 'sleepLogs',
    collectionPath: 'childProfiles/{profileId}/sleepLogs',
    whereFields: ['userId'],
    orderByField: 'date',
    orderDirection: 'desc',
    defaultLimit: 90,
    requiresCompositeIndex: true,
    compositeIndexFields: ['userId ASC', 'date DESC'],
    supportsCursorPagination: true,
  },
  {
    id: 'childProfiles',
    collectionPath: 'childProfiles',
    whereFields: ['userId'],
    orderByField: 'updatedAt',
    orderDirection: 'desc',
    // Intentionally unbounded per userId so archived profiles cannot hide older active
    // or legacy status-less profiles before active-first sorting.
    defaultLimit: null,
    requiresCompositeIndex: true,
    compositeIndexFields: ['userId ASC', 'updatedAt DESC'],
    supportsCursorPagination: false,
  },
  {
    id: 'assessments',
    collectionPath: 'assessments',
    whereFields: ['userId'],
    orderByField: 'createdAt',
    orderDirection: 'desc',
    defaultLimit: 50,
    requiresCompositeIndex: true,
    compositeIndexFields: ['userId ASC', 'createdAt DESC'],
    supportsCursorPagination: false,
  },
  {
    id: 'plans',
    collectionPath: 'plans',
    whereFields: ['userId'],
    orderByField: 'createdAt',
    orderDirection: 'desc',
    defaultLimit: 50,
    requiresCompositeIndex: true,
    compositeIndexFields: ['userId ASC', 'createdAt DESC'],
    supportsCursorPagination: false,
  },
  {
    id: 'recommendationHistory',
    collectionPath: 'recommendationHistory',
    whereFields: ['userId', 'profileId'],
    orderByField: 'updatedAt',
    orderDirection: 'desc',
    defaultLimit: 50,
    requiresCompositeIndex: true,
    compositeIndexFields: ['userId ASC', 'profileId ASC', 'updatedAt DESC'],
    supportsCursorPagination: false,
  },
  {
    id: 'sleepReviews',
    collectionPath: 'sleepReviews',
    whereFields: ['userId', 'profileId'],
    orderByField: 'createdAt',
    orderDirection: 'desc',
    defaultLimit: 20,
    requiresCompositeIndex: true,
    compositeIndexFields: ['userId ASC', 'profileId ASC', 'createdAt DESC'],
    supportsCursorPagination: false,
  },
  {
    id: 'leads',
    collectionPath: 'leads',
    whereFields: [],
    orderByField: 'createdAt',
    orderDirection: 'desc',
    defaultLimit: 500,
    requiresCompositeIndex: false,
    supportsCursorPagination: false,
  },
] as const;

export interface OrderedQueryFlagInput {
  override?: boolean;
  runtimeFlag?: boolean;
  viteEnv?: Record<string, unknown>;
  processEnv?: Record<string, string | undefined>;
}

/**
 * Controlled rollout gate for server-side Firestore orderBy() queries.
 * Defaults strictly to `false` so existing unordered where+limit queries continue
 * running safely until composite indexes in firestore.indexes.json are confirmed READY.
 */
export function isOrderedFirestoreQueriesEnabled(input?: OrderedQueryFlagInput): boolean {
  if (typeof input?.override === 'boolean') {
    return input.override;
  }

  const runtimeFlag =
    typeof input?.runtimeFlag === 'boolean'
      ? input.runtimeFlag
      : typeof window !== 'undefined'
        ? window.__LULLABY_FIRESTORE_FLAGS__?.orderedQueries
        : undefined;
  if (typeof runtimeFlag === 'boolean') {
    return runtimeFlag;
  }

  const viteEnvObj =
    input?.viteEnv ??
    (typeof import.meta !== 'undefined' && typeof import.meta.env === 'object'
      ? (import.meta.env as unknown as Record<string, unknown>)
      : undefined);

  const viteVal = viteEnvObj?.VITE_ENABLE_FIRESTORE_ORDERED_QUERIES;
  if (typeof viteVal === 'boolean') return viteVal;
  if (typeof viteVal === 'string') {
    const normalized = viteVal.trim().toLowerCase();
    if (normalized === 'true') return true;
    if (normalized === 'false') return false;
  }

  const procEnv =
    input?.processEnv ?? (typeof process !== 'undefined' ? process.env : undefined);
  const procVal =
    procEnv?.VITE_ENABLE_FIRESTORE_ORDERED_QUERIES ??
    procEnv?.ENABLE_FIRESTORE_ORDERED_QUERIES;
  if (typeof procVal === 'string' && procVal.trim().toLowerCase() === 'true') {
    return true;
  }

  return false;
}

export function isFirestoreIndexError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const errObj = error as { code?: unknown; message?: unknown };
  const code = typeof errObj.code === 'string' ? errObj.code.toLowerCase() : '';
  const msg = typeof errObj.message === 'string' ? errObj.message.toLowerCase() : '';
  return (
    code === 'failed-precondition' ||
    code.endsWith('/failed-precondition') ||
    msg.includes('requires an index') ||
    msg.includes('failed-precondition') ||
    msg.includes('index is currently building')
  );
}

/**
 * Executes `runOrdered` only when `useOrdered` is true.
 * If Firestore reports an unbuilt/missing index (failed-precondition),
 * falls back seamlessly to `runLegacy` so user flows never break during index rollout.
 */
export async function executeQueryWithIndexFallback<T>(
  runOrdered: () => Promise<T>,
  runLegacy: () => Promise<T>,
  useOrdered = isOrderedFirestoreQueriesEnabled()
): Promise<T> {
  if (!useOrdered) {
    return runLegacy();
  }
  try {
    return await runOrdered();
  } catch (error) {
    if (isFirestoreIndexError(error)) {
      return runLegacy();
    }
    throw error;
  }
}

export function computePaginatedFetchLimit(pageSize: number, useOrdered: boolean): number {
  const safeSize = Math.max(1, Math.min(500, Math.round(pageSize)));
  return useOrdered ? safeSize + 1 : safeSize;
}

export function slicePaginatedItems<T>(
  docs: readonly T[],
  pageSize: number,
  cursorPaginationActive: boolean
): { items: T[]; hasMore: boolean } {
  const safeSize = Math.max(1, Math.min(500, Math.round(pageSize)));
  if (!cursorPaginationActive) {
    return {
      items: docs.slice(0, safeSize),
      hasMore: false,
    };
  }
  const hasMore = docs.length > safeSize;
  return {
    items: hasMore ? docs.slice(0, safeSize) : [...docs],
    hasMore,
  };
}

function getTimestampSortMs(value: unknown): number {
  if (!value) return 0;
  if (typeof (value as any)?.toDate === 'function') {
    const ms = (value as any).toDate().getTime();
    return Number.isFinite(ms) ? ms : 0;
  }
  if (value instanceof Date) {
    const ms = value.getTime();
    return Number.isFinite(ms) ? ms : 0;
  }
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const ms = Date.parse(value);
    return Number.isFinite(ms) ? ms : 0;
  }
  return 0;
}

export function sortSleepLogsDescending(logs: readonly SleepLogEntry[]): SleepLogEntry[] {
  return [...logs].sort((a, b) => {
    const dateCmp = String(b.date || '').localeCompare(String(a.date || ''));
    if (dateCmp !== 0) return dateCmp;
    const updCmp = getTimestampSortMs(b.updatedAt) - getTimestampSortMs(a.updatedAt);
    if (updCmp !== 0) return updCmp;
    const crCmp = getTimestampSortMs(b.createdAt) - getTimestampSortMs(a.createdAt);
    if (crCmp !== 0) return crCmp;
    return String(b.id || '').localeCompare(String(a.id || ''));
  });
}

/**
 * Merges newly fetched (or paginated) sleep log pages with existing loaded logs:
 * - Preserves optional child/user ownership isolation when `scope` is provided.
 * - Deduplicates by document `id` (incoming overrides stale entry on match).
 * - Preserves deterministic newest-date-first ordering, including legacy auto-ID records.
 */
export function mergePaginatedSleepLogs(
  existingLogs: readonly SleepLogEntry[],
  incomingLogs: readonly SleepLogEntry[],
  scope?: { userId?: string; profileId?: string }
): SleepLogEntry[] {
  const byKey = new Map<string, SleepLogEntry>();

  const matchesScope = (entry: SleepLogEntry): boolean => {
    if (!scope) return true;
    if (scope.userId && entry.userId && entry.userId !== scope.userId) return false;
    if (scope.profileId && entry.profileId && entry.profileId !== scope.profileId) return false;
    return true;
  };

  for (const log of existingLogs) {
    if (!matchesScope(log)) continue;
    const key = log.id ? `id:${log.id}` : `date:${log.date}`;
    byKey.set(key, log);
  }
  for (const log of incomingLogs) {
    if (!matchesScope(log)) continue;
    const key = log.id ? `id:${log.id}` : `date:${log.date}`;
    byKey.set(key, log);
  }

  return sortSleepLogsDescending(Array.from(byKey.values()));
}

/**
 * Normalizes legacy child profile status (missing -> 'active'), enforces optional userId
 * ownership filtering, and sorts active profiles first then by updatedAt DESC.
 */
export function sortChildProfilesForUser<
  T extends { id?: string; userId?: string; status?: 'active' | 'archived'; updatedAt?: unknown },
>(profiles: readonly T[], expectedUserId?: string): Array<T & { status: 'active' | 'archived' }> {
  const normalized = profiles
    .filter((p) => !expectedUserId || p.userId === expectedUserId)
    .map((p) => ({
      ...p,
      status: (p.status === 'archived' ? 'archived' : 'active') as 'active' | 'archived',
    }));

  normalized.sort((a, b) => {
    if (a.status !== b.status) {
      return a.status === 'archived' ? 1 : -1;
    }
    return getTimestampSortMs(b.updatedAt) - getTimestampSortMs(a.updatedAt);
  });

  return normalized;
}
