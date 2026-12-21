import { containsUnsafeSleepAdvice } from './adaptiveSafety.ts';
import { parseSleepReport } from './sleepValidation.ts';

export const SHARE_TOKEN_BYTES = 32;
export const SHARE_TOKEN_REGEX = /^[A-Za-z0-9_-]{43,128}$/;
export const SHARE_TOKEN_HASH_REGEX = /^[a-f0-9]{64}$/;
export const MAX_SHARED_CONTENT_LENGTH = 20000;
export const MIN_SHARE_EXPIRY_DAYS = 1;
export const DEFAULT_SHARE_EXPIRY_DAYS = 30;
export const MAX_SHARE_EXPIRY_DAYS = 90;
export const MAX_SHARE_PAIR_DELETE_BATCH_SIZE = 5;
export const MAX_STANDARD_DELETE_BATCH_SIZE = 400;

export interface ShareDeletePair<T> {
  tokenHash: string;
  publicRef: T;
  registryRef: T;
}

/**
 * Plans ordered Firestore writeBatch groups for safe profile cascade deletion:
 * 1. Share pairs FIRST, capped at 5 pairs (10 docs) per batch so every batch stays
 *    strictly within Firestore's 20-lookup security-rule limit and never splits a
 *    `sharedPlans`/`sharedPlanRegistry` pair across batches.
 * 2. Linked records (plans, assessments, logs, recommendations, reviews) in batches <= 400.
 * 3. The parent `childProfile` doc strictly LAST so `isProfileOwner(profileId)` holds
 *    throughout every prior `sleepLogs` deletion batch.
 */
export function planCascadeDeleteBatches<T>(params: {
  sharePairs: ShareDeletePair<T>[];
  linkedRecordRefs: T[];
  profileRef: T;
  maxSharePairsPerBatch?: number;
  maxStandardOpsPerBatch?: number;
}): { shareBatches: T[][]; recordBatches: T[][]; profileBatch: T[] } {
  const shareChunk = Math.max(
    1,
    Math.min(MAX_SHARE_PAIR_DELETE_BATCH_SIZE, Math.floor(params.maxSharePairsPerBatch ?? MAX_SHARE_PAIR_DELETE_BATCH_SIZE))
  );
  const stdChunk = Math.max(
    1,
    Math.min(450, Math.floor(params.maxStandardOpsPerBatch ?? MAX_STANDARD_DELETE_BATCH_SIZE))
  );

  const shareBatches: T[][] = [];
  for (let i = 0; i < params.sharePairs.length; i += shareChunk) {
    const slice = params.sharePairs.slice(i, i + shareChunk);
    const ops: T[] = [];
    for (const pair of slice) {
      ops.push(pair.publicRef, pair.registryRef);
    }
    if (ops.length > 0) shareBatches.push(ops);
  }

  const recordBatches: T[][] = [];
  for (let i = 0; i < params.linkedRecordRefs.length; i += stdChunk) {
    recordBatches.push(params.linkedRecordRefs.slice(i, i + stdChunk));
  }

  return {
    shareBatches,
    recordBatches,
    profileBatch: [params.profileRef],
  };
}

const GENERIC_CHILD_WORDS = new Set([
  'baby',
  'child',
  'kid',
  'little',
  'one',
  'toddler',
  'infant',
  'son',
  'daughter',
  'parent',
  'mom',
  'dad',
  'mother',
  'father',
  'your',
]);

export type ShareAccessReason =
  | 'invalid_token'
  | 'missing'
  | 'revoked'
  | 'expired'
  | 'invalid_expiry'
  | 'premium_blocked'
  | 'unsafe_content';

export interface TimestampLike {
  toDate?: () => Date;
  seconds?: number;
  _seconds?: number;
}

export interface SharedPlanSnapshotResult {
  ok: true;
  sharedContent: string;
  childLabel: string;
  sleepScore: number | null;
  containsPremiumContent: false;
  mode: 'baseline' | 'adaptive_checkin';
  planVersion: number;
}

export interface SharedPlanSnapshotError {
  ok: false;
  error: string;
}

export interface SharedPlanPublicRecord {
  tokenHash: string;
  sharedContent: string;
  childLabel?: string;
  sleepScore?: number | null;
  mode?: 'baseline' | 'adaptive_checkin';
  planVersion?: number;
  containsPremiumContent: false;
  revoked: boolean;
  expiresAt: TimestampLike | Date | string | number;
  createdAt?: TimestampLike | Date | string | number;
  updatedAt?: TimestampLike | Date | string | number;
  revokedAt?: TimestampLike | Date | string | number;
}

export interface PlanShareRegistryRecord {
  id: string;
  userId: string;
  planId: string;
  profileId?: string;
  tokenHash: string;
  shareLabel?: string;
  revoked: boolean;
  expiresAt: TimestampLike | Date | string | number;
  createdAt?: TimestampLike | Date | string | number;
  updatedAt?: TimestampLike | Date | string | number;
  revokedAt?: TimestampLike | Date | string | number;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  const base64 =
    typeof btoa === 'function'
      ? btoa(binary)
      : Buffer.from(bytes).toString('base64');
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function bytesToHex(bytes: Uint8Array): string {
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Generates a cryptographically secure random share token (256 bits of entropy)
 * encoded as URL-safe base64url (43 characters).
 */
export function generateShareToken(): string {
  const cryptoObj = globalThis.crypto;
  if (!cryptoObj || typeof cryptoObj.getRandomValues !== 'function') {
    throw new Error('Secure random number generation is unavailable in this environment.');
  }
  const bytes = new Uint8Array(SHARE_TOKEN_BYTES);
  cryptoObj.getRandomValues(bytes);
  return bytesToBase64Url(bytes);
}

export function isValidShareTokenFormat(value: unknown): value is string {
  return typeof value === 'string' && SHARE_TOKEN_REGEX.test(value.trim());
}

export function isValidShareTokenHashFormat(value: unknown): value is string {
  return typeof value === 'string' && SHARE_TOKEN_HASH_REGEX.test(value.trim());
}

/**
 * Computes the SHA-256 hex digest of a raw share token.
 * Only the digest is persisted in Firestore; the raw token is returned once to the owner.
 */
export async function hashShareToken(rawToken: string): Promise<string> {
  if (!isValidShareTokenFormat(rawToken)) {
    throw new Error('Invalid share token format.');
  }
  const subtle = globalThis.crypto?.subtle;
  if (!subtle || typeof subtle.digest !== 'function') {
    throw new Error('SHA-256 hashing is unavailable in this environment.');
  }
  const encoded = new TextEncoder().encode(rawToken.trim());
  const digest = await subtle.digest('SHA-256', encoded);
  return bytesToHex(new Uint8Array(digest));
}

/**
 * Builds a shareable URL placing the raw secret token in the URL fragment (`#share=...`)
 * so browsers do not send the token in HTTP server request logs or `Referer` headers.
 */
export function buildShareablePlanUrl(origin: string, rawToken: string, planId?: string): string {
  if (!isValidShareTokenFormat(rawToken)) {
    throw new Error('Invalid share token format.');
  }
  const cleanOrigin = origin.replace(/\/+$/g, '');
  if (planId && /^[a-zA-Z0-9_-]{1,128}$/.test(planId)) {
    return `${cleanOrigin}/plan/${encodeURIComponent(planId)}#share=${encodeURIComponent(rawToken)}`;
  }
  return `${cleanOrigin}/share#share=${encodeURIComponent(rawToken)}`;
}

/**
 * Extracts a share token from URL fragment (`#share=...`), query string (`?share=...`),
 * or route param (`/share/:token`), validating its format before returning.
 */
export function extractShareTokenFromLocation(
  search: string,
  hash: string,
  routeParamToken?: string
): string | null {
  const candidates: string[] = [];

  if (hash) {
    const cleanHash = hash.replace(/^#/, '');
    const hashParams = new URLSearchParams(cleanHash);
    const fromHash = hashParams.get('share');
    if (fromHash) candidates.push(fromHash);
  }
  if (search) {
    const searchParams = new URLSearchParams(search);
    const fromQuery = searchParams.get('share');
    if (fromQuery) candidates.push(fromQuery);
  }
  if (routeParamToken) {
    candidates.push(routeParamToken);
  }

  for (const candidate of candidates) {
    const trimmed = candidate.trim();
    if (isValidShareTokenFormat(trimmed)) {
      return trimmed;
    }
  }
  return null;
}

export function hasAnyShareTokenAttempt(
  search: string,
  hash: string,
  routeParamToken?: string
): boolean {
  if (routeParamToken && routeParamToken.trim().length > 0) return true;
  if (hash && new URLSearchParams(hash.replace(/^#/, '')).has('share')) return true;
  if (search && new URLSearchParams(search).has('share')) return true;
  return false;
}

export function computeShareExpiryDate(days: number, nowMs = Date.now()): Date {
  const safeDays = Number.isFinite(days)
    ? Math.min(MAX_SHARE_EXPIRY_DAYS, Math.max(MIN_SHARE_EXPIRY_DAYS, Math.round(days)))
    : DEFAULT_SHARE_EXPIRY_DAYS;
  return new Date(nowMs + safeDays * 24 * 60 * 60 * 1000);
}

export function resolveTimestampMs(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) {
    const ms = value.getTime();
    return Number.isFinite(ms) ? ms : null;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === 'string') {
    const ms = Date.parse(value);
    return Number.isFinite(ms) ? ms : null;
  }
  if (typeof value === 'object') {
    const obj = value as TimestampLike;
    if (typeof obj.toDate === 'function') {
      const dt = obj.toDate();
      if (dt instanceof Date && Number.isFinite(dt.getTime())) {
        return dt.getTime();
      }
      return null;
    }
    const sec = typeof obj.seconds === 'number' ? obj.seconds : obj._seconds;
    if (typeof sec === 'number' && Number.isFinite(sec)) {
      return sec * 1000;
    }
  }
  return null;
}

export function evaluateShareAccessState(
  record: { revoked?: unknown; expiresAt?: unknown } | null | undefined,
  nowMs = Date.now()
): { allowed: true } | { allowed: false; reason: ShareAccessReason } {
  if (!record || typeof record !== 'object') {
    return { allowed: false, reason: 'missing' };
  }
  if (record.revoked === true) {
    return { allowed: false, reason: 'revoked' };
  }
  const expiresMs = resolveTimestampMs(record.expiresAt);
  if (expiresMs === null) {
    return { allowed: false, reason: 'invalid_expiry' };
  }
  if (expiresMs <= nowMs) {
    return { allowed: false, reason: 'expired' };
  }
  return { allowed: true };
}

/**
 * Redacts direct child and parent identifiers, emails, and phone/WhatsApp numbers
 * from text prepared for a public read-only share snapshot while keeping times/scores intact.
 */
export function redactSharedPlanPii(
  rawText: string,
  pii?: { toddlerName?: string; motherName?: string }
): string {
  if (!rawText || typeof rawText !== 'string') return '';
  let text = rawText;

  // Strip email addresses
  text = text.replace(
    /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
    '[redacted email]'
  );

  // Strip international/long phone or WhatsApp numbers (10+ digits with optional separators),
  // avoiding clock times (07:00), ISO dates (2026-12-20), and ratios (75/100).
  text = text.replace(
    /(?<!\d)(?:\+\d{1,3}[\s.-]?)?(?:\(\d{2,4}\)[\s.-]?)?(?:\d[\s.-]?){9,14}\d(?!\d)/g,
    (match) => {
      if (/^\d{4}-\d{2}-\d{2}$/.test(match.trim())) return match;
      return '[redacted phone]';
    }
  );

  // Redact child name (first name tokens & full string) unless overly generic
  const rawToddler = (pii?.toddlerName || '').trim();
  const childTokens = new Set<string>();
  if (rawToddler.length >= 2 && !GENERIC_CHILD_WORDS.has(rawToddler.toLowerCase())) {
    childTokens.add(rawToddler);
  }
  for (const part of rawToddler.split(/[\s-]+/)) {
    if (part.length >= 2 && !GENERIC_CHILD_WORDS.has(part.toLowerCase())) {
      childTokens.add(part);
    }
  }
  // Longest tokens first so full names replace before first-name tokens.
  // Unicode-aware boundaries ensure accented names (e.g. José, Zoë) are redacted.
  for (const token of Array.from(childTokens).sort((a, b) => b.length - a.length)) {
    const escaped = escapeRegExp(token);
    text = text.replace(new RegExp(`(?<![\\p{L}\\p{N}_])${escaped}['’]s(?![\\p{L}\\p{N}_])`, 'giu'), "your child's");
    text = text.replace(new RegExp(`(?<![\\p{L}\\p{N}_])${escaped}(?![\\p{L}\\p{N}_])`, 'giu'), 'your child');
  }

  // Redact parent name
  const rawMother = (pii?.motherName || '').trim();
  const motherTokens = new Set<string>();
  if (rawMother.length >= 2 && !GENERIC_CHILD_WORDS.has(rawMother.toLowerCase())) {
    motherTokens.add(rawMother);
  }
  for (const part of rawMother.split(/[\s-]+/)) {
    if (part.length >= 2 && !GENERIC_CHILD_WORDS.has(part.toLowerCase())) {
      motherTokens.add(part);
    }
  }
  for (const token of Array.from(motherTokens).sort((a, b) => b.length - a.length)) {
    const escaped = escapeRegExp(token);
    text = text.replace(new RegExp(`(?<![\\p{L}\\p{N}_])${escaped}['’]s(?![\\p{L}\\p{N}_])`, 'giu'), "parent's");
    text = text.replace(new RegExp(`(?<![\\p{L}\\p{N}_])${escaped}(?![\\p{L}\\p{N}_])`, 'giu'), 'Parent');
  }

  return text;
}

/**
 * Strips any premium content section, unlock teasers, verification claims, and PII
 * to produce a safe read-only snapshot suitable for `sharedPlans/{tokenHash}`.
 */
export function buildSafeSharedPlanSnapshot(params: {
  rawContent: string;
  toddlerName?: string;
  motherName?: string;
  mode?: 'baseline' | 'adaptive_checkin';
  planVersion?: number;
}): SharedPlanSnapshotResult | SharedPlanSnapshotError {
  const raw = typeof params.rawContent === 'string' ? params.rawContent : '';
  if (!raw.trim()) {
    return { ok: false, error: 'Cannot share an empty sleep plan.' };
  }

  const parsed = parseSleepReport(raw, false);

  // Never expose premium content in a public share link — take ONLY the free summary section.
  let safeBody = parsed.hasPremiumSplit ? parsed.freeSection : raw;

  // Defense-in-depth hard cut on any remaining PREMIUM_CONTENT_START marker
  const markerIdx = safeBody.search(/PREMIUM_CONTENT_START/i);
  if (markerIdx !== -1) {
    safeBody = safeBody.slice(0, markerIdx);
  }

  // Strip unlock teasers / email verification claims that do not apply to read-only viewers
  safeBody = safeBody
    .replace(/(?:\*\*|#+)?\s*🔓\s*Unlock[\s\S]*$/i, '')
    .replace(/^\s*\*?Your email has been verified\.[\s\S]*?\*?\s*$/gim, '')
    .replace(/^\s*\*?Email verified\.[\s\S]*?\*?\s*$/gim, '')
    .replace(/https?:\/\/wa\.me\/\S+/gi, '')
    .trim();

  if (!safeBody) {
    return { ok: false, error: 'No non-premium summary content is available to share.' };
  }

  let redacted = redactSharedPlanPii(safeBody, {
    toddlerName: params.toddlerName,
    motherName: params.motherName,
  }).trim();

  // Final defense-in-depth check: zero premium markers allowed
  if (/PREMIUM_CONTENT_START/i.test(redacted)) {
    return { ok: false, error: 'Share snapshot rejected because a premium delimiter remained.' };
  }

  // Refuse to share plans that fail pediatric safety checks
  if (containsUnsafeSleepAdvice(redacted)) {
    return {
      ok: false,
      error: 'This sleep plan did not pass our updated pediatric safety check and cannot be shared.',
    };
  }

  if (redacted.length > MAX_SHARED_CONTENT_LENGTH) {
    const sliced = redacted.slice(0, MAX_SHARED_CONTENT_LENGTH - 32);
    const lastBreak = Math.max(sliced.lastIndexOf('\n\n'), sliced.lastIndexOf('\n'));
    redacted = `${(lastBreak > 200 ? sliced.slice(0, lastBreak) : sliced).trim()}\n\n*(Summary truncated)*`;
  }

  if (!redacted) {
    return { ok: false, error: 'No shareable content remained after redaction.' };
  }

  const resolvedMode: 'baseline' | 'adaptive_checkin' =
    params.mode === 'adaptive_checkin' ? 'adaptive_checkin' : 'baseline';
  const resolvedVersion =
    typeof params.planVersion === 'number' && Number.isFinite(params.planVersion)
      ? Math.max(1, Math.min(1000, Math.round(params.planVersion)))
      : 1;

  return {
    ok: true,
    sharedContent: redacted,
    childLabel:
      resolvedMode === 'adaptive_checkin'
        ? 'Adaptive Sleep Summary'
        : 'Toddler Sleep Summary',
    sleepScore: parsed.sleepScore,
    containsPremiumContent: false,
    mode: resolvedMode,
    planVersion: resolvedVersion,
  };
}
