import {
  Timestamp,
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  where,
  writeBatch,
  type DocumentReference,
} from 'firebase/firestore';
import { db } from '../firebase';
import { handleFirestoreError, OperationType } from '../utils/firebaseError';
import {
  DEFAULT_SHARE_EXPIRY_DAYS,
  PlanShareRegistryRecord,
  ShareAccessReason,
  ShareDeletePair,
  SharedPlanPublicRecord,
  buildSafeSharedPlanSnapshot,
  buildShareablePlanUrl,
  computeShareExpiryDate,
  evaluateShareAccessState,
  generateShareToken,
  hashShareToken,
  isValidShareTokenFormat,
  isValidShareTokenHashFormat,
  resolveTimestampMs,
} from '../utils/planSharing';
import { containsUnsafeSleepAdvice } from '../utils/adaptiveSafety';

export interface CreateShareLinkParams {
  userId: string;
  plan: {
    id: string;
    content: string;
    toddlerName?: string;
    profileId?: string;
    mode?: 'baseline' | 'adaptive_checkin';
    planVersion?: number;
  };
  motherName?: string;
  expiryDays?: number;
  shareLabel?: string;
}

export interface CreateShareLinkResult {
  tokenHash: string;
  shareUrl: string;
  expiresAt: Date;
  childLabel: string;
}

export type FetchSharedPlanResult =
  | {
      ok: true;
      data: {
        sharedContent: string;
        childLabel: string;
        sleepScore: number | null;
        mode: 'baseline' | 'adaptive_checkin';
        planVersion: number;
        expiresAtMs: number;
      };
    }
  | {
      ok: false;
      reason: ShareAccessReason;
      message: string;
    };

/**
 * Creates a cryptographically random read-only share link for a saved plan.
 * - Stores ONLY the SHA-256 hash of the token (raw token returned once to the owner).
 * - Strips premium content and redacts personal child/parent identifiers before saving.
 * - Atomically writes both `sharedPlans/{tokenHash}` (public, zero PII/IDs)
 *   and `sharedPlanRegistry/{tokenHash}` (private owner-only mapping).
 */
export async function createPlanShareLink(
  params: CreateShareLinkParams
): Promise<CreateShareLinkResult> {
  const { userId, plan } = params;
  if (!userId || !plan?.id || !plan?.content) {
    throw new Error('A saved sleep plan and verified account are required to create a share link.');
  }

  const snapshot = buildSafeSharedPlanSnapshot({
    rawContent: plan.content,
    toddlerName: plan.toddlerName,
    motherName: params.motherName,
    mode: plan.mode,
    planVersion: plan.planVersion,
  });
  if (!snapshot.ok) {
    throw new Error('error' in snapshot ? snapshot.error : 'Unable to prepare shareable summary.');
  }

  const rawToken = generateShareToken();
  const tokenHash = await hashShareToken(rawToken);
  const expiresAtDate = computeShareExpiryDate(params.expiryDays ?? DEFAULT_SHARE_EXPIRY_DAYS);
  const expiresAtTs = Timestamp.fromDate(expiresAtDate);

  const publicRef = doc(db, 'sharedPlans', tokenHash);
  const registryRef = doc(db, 'sharedPlanRegistry', tokenHash);

  const publicPayload: Record<string, unknown> = {
    tokenHash,
    sharedContent: snapshot.sharedContent,
    childLabel: snapshot.childLabel,
    mode: snapshot.mode,
    planVersion: snapshot.planVersion,
    containsPremiumContent: false,
    revoked: false,
    expiresAt: expiresAtTs,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (snapshot.sleepScore !== null) {
    publicPayload.sleepScore = snapshot.sleepScore;
  }

  const registryPayload: Record<string, unknown> = {
    userId: userId.slice(0, 128),
    planId: plan.id.slice(0, 128),
    tokenHash,
    revoked: false,
    expiresAt: expiresAtTs,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (plan.profileId) {
    registryPayload.profileId = plan.profileId.slice(0, 128);
  }
  const cleanLabel = (params.shareLabel || '').trim().slice(0, 80);
  if (cleanLabel) {
    registryPayload.shareLabel = cleanLabel;
  }

  try {
    const batch = writeBatch(db);
    batch.set(publicRef, publicPayload);
    batch.set(registryRef, registryPayload);
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `sharedPlans/${tokenHash}`);
    throw error;
  }

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  return {
    tokenHash,
    // Omit private planId from newly issued share URLs so internal IDs are not leaked in paths or logs.
    shareUrl: buildShareablePlanUrl(origin, rawToken),
    expiresAt: expiresAtDate,
    childLabel: snapshot.childLabel,
  };
}

/**
 * Lists share records owned by the signed-in parent (optionally scoped to one planId).
 * Equality-only query so no composite index is required.
 */
export async function listPlanSharesForOwner(
  userId: string,
  planId?: string
): Promise<PlanShareRegistryRecord[]> {
  const path = 'sharedPlanRegistry';
  try {
    const colRef = collection(db, path);
    const q = planId
      ? query(colRef, where('userId', '==', userId), where('planId', '==', planId))
      : query(colRef, where('userId', '==', userId));
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<PlanShareRegistryRecord, 'id'>),
    }));
    items.sort((a, b) => {
      const tA = resolveTimestampMs(a.createdAt) ?? 0;
      const tB = resolveTimestampMs(b.createdAt) ?? 0;
      return tB - tA;
    });
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
    throw error;
  }
}

/**
 * Immediately revokes an active share link across both public and private registry docs.
 * Revocation is one-way in Firestore security rules.
 */
export async function revokePlanShareLink(tokenHash: string): Promise<void> {
  if (!isValidShareTokenHashFormat(tokenHash)) {
    throw new Error('Invalid share link identifier.');
  }
  const publicRef = doc(db, 'sharedPlans', tokenHash);
  const registryRef = doc(db, 'sharedPlanRegistry', tokenHash);
  try {
    const batch = writeBatch(db);
    batch.update(publicRef, {
      revoked: true,
      revokedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(registryRef, {
      revoked: true,
      revokedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `sharedPlans/${tokenHash}`);
    throw error;
  }
}

/**
 * Permanently deletes a share link record (both public snapshot and private registry doc).
 */
export async function deletePlanShareLink(tokenHash: string): Promise<void> {
  if (!isValidShareTokenHashFormat(tokenHash)) {
    throw new Error('Invalid share link identifier.');
  }
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'sharedPlans', tokenHash));
    batch.delete(doc(db, 'sharedPlanRegistry', tokenHash));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `sharedPlans/${tokenHash}`);
    throw error;
  }
}

/**
 * Collects paired `{ tokenHash, publicRef, registryRef }` entries for all share records
 * belonging to deleted plans so `deleteChildProfileCascade` can delete each pair atomically
 * in small rule-safe batches before deleting the parent plans or profile.
 */
export async function collectSharePairsForCascadeDelete(
  userId: string,
  planIds: string[]
): Promise<ShareDeletePair<DocumentReference>[]> {
  if (!userId || planIds.length === 0) return [];
  const targetSet = new Set(planIds.filter(Boolean));
  if (targetSet.size === 0) return [];
  const shares = await listPlanSharesForOwner(userId);
  const pairs: ShareDeletePair<DocumentReference>[] = [];
  for (const share of shares) {
    if (targetSet.has(share.planId) && isValidShareTokenHashFormat(share.tokenHash)) {
      pairs.push({
        tokenHash: share.tokenHash,
        publicRef: doc(db, 'sharedPlans', share.tokenHash),
        registryRef: doc(db, 'sharedPlanRegistry', share.tokenHash),
      });
    }
  }
  return pairs;
}

/**
 * Collects flattened DocumentReferences for all share records belonging to deleted plans.
 */
export async function collectShareRefsForCascadeDelete(
  userId: string,
  planIds: string[]
): Promise<DocumentReference[]> {
  const pairs = await collectSharePairsForCascadeDelete(userId, planIds);
  const refs: DocumentReference[] = [];
  for (const pair of pairs) {
    refs.push(pair.publicRef, pair.registryRef);
  }
  return refs;
}

/**
 * Fetches a read-only, non-premium, PII-redacted shared plan using a raw share token.
 * Never accesses the private `/plans/{planId}` collection.
 */
export async function fetchSharedPlanByToken(rawToken: string): Promise<FetchSharedPlanResult> {
  if (!isValidShareTokenFormat(rawToken)) {
    return {
      ok: false,
      reason: 'invalid_token',
      message: 'This share link is invalid, expired, or has been revoked.',
    };
  }

  let tokenHash: string;
  try {
    tokenHash = await hashShareToken(rawToken);
  } catch {
    return {
      ok: false,
      reason: 'invalid_token',
      message: 'This share link could not be verified in your browser.',
    };
  }

  try {
    const snap = await getDoc(doc(db, 'sharedPlans', tokenHash));
    if (!snap.exists()) {
      return {
        ok: false,
        reason: 'missing',
        message: 'This share link is invalid, expired, or has been revoked.',
      };
    }

    const data = snap.data() as SharedPlanPublicRecord;
    const access = evaluateShareAccessState(data);
    if (!access.allowed) {
      return {
        ok: false,
        reason: 'reason' in access ? access.reason : 'missing',
        message: 'This share link is invalid, expired, or has been revoked.',
      };
    }

    if (
      data.containsPremiumContent !== false ||
      typeof data.sharedContent !== 'string' ||
      /PREMIUM_CONTENT_START/i.test(data.sharedContent)
    ) {
      return {
        ok: false,
        reason: 'premium_blocked',
        message: 'This shared summary could not be displayed safely.',
      };
    }

    if (containsUnsafeSleepAdvice(data.sharedContent)) {
      return {
        ok: false,
        reason: 'unsafe_content',
        message:
          'This shared sleep summary did not pass our updated pediatric safety check and has been withheld.',
      };
    }

    const expiresAtMs = resolveTimestampMs(data.expiresAt) ?? Date.now();
    return {
      ok: true,
      data: {
        sharedContent: data.sharedContent,
        childLabel: data.childLabel || 'Toddler Sleep Summary',
        sleepScore: typeof data.sleepScore === 'number' ? data.sleepScore : null,
        mode: data.mode === 'adaptive_checkin' ? 'adaptive_checkin' : 'baseline',
        planVersion: typeof data.planVersion === 'number' ? data.planVersion : 1,
        expiresAtMs,
      },
    };
  } catch {
    // Intentionally return a unified non-enumerating message for both missing and denied shares.
    return {
      ok: false,
      reason: 'missing',
      message: 'This share link is invalid, expired, or has been revoked.',
    };
  }
}
