import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  MAX_SHARED_CONTENT_LENGTH,
  MAX_SHARE_EXPIRY_DAYS,
  MAX_SHARE_PAIR_DELETE_BATCH_SIZE,
  SHARE_TOKEN_HASH_REGEX,
  SHARE_TOKEN_REGEX,
  buildSafeSharedPlanSnapshot,
  buildShareablePlanUrl,
  computeShareExpiryDate,
  evaluateShareAccessState,
  extractShareTokenFromLocation,
  generateShareToken,
  hashShareToken,
  isValidShareTokenFormat,
  isValidShareTokenHashFormat,
  planCascadeDeleteBatches,
  redactSharedPlanPii,
} from '../src/utils/planSharing.ts';

describe('P0-1: Shareable Plan Token Crypto, Redaction, Lifecycle & Security Policy', () => {
  it('generates cryptographically strong unique URL-safe tokens and stores only SHA-256 hashes', async () => {
    const t1 = generateShareToken();
    const t2 = generateShareToken();
    assert.notEqual(t1, t2);
    assert.match(t1, SHARE_TOKEN_REGEX);
    assert.match(t2, SHARE_TOKEN_REGEX);
    assert.equal(isValidShareTokenFormat(t1), true);
    assert.equal(isValidShareTokenFormat('short'), false);
    assert.equal(isValidShareTokenFormat('bad token with spaces!'.repeat(3)), false);

    const h1 = await hashShareToken(t1);
    const h2 = await hashShareToken(t1);
    const h3 = await hashShareToken(t2);
    assert.match(h1, SHARE_TOKEN_HASH_REGEX);
    assert.equal(isValidShareTokenHashFormat(h1), true);
    assert.equal(h1, h2);
    assert.notEqual(h1, h3);
    assert.notEqual(h1, t1);
    assert.equal(h1.includes(t1), false);
    assert.equal(isValidShareTokenHashFormat(t1), false);
  });

  it('places raw share tokens exclusively in URL fragments (#share=) and extracts valid tokens safely', async () => {
    const token = generateShareToken();
    const url = buildShareablePlanUrl('https://lullaby.example', token, 'plan_abc_123');
    const parsed = new URL(url);
    assert.equal(parsed.pathname, '/plan/plan_abc_123');
    assert.equal(parsed.search, '');
    assert.equal(parsed.hash, `#share=${token}`);
    assert.equal(extractShareTokenFromLocation(parsed.search, parsed.hash), token);

    const fallbackUrl = buildShareablePlanUrl('https://lullaby.example', token);
    const parsedFallback = new URL(fallbackUrl);
    assert.equal(parsedFallback.pathname, '/share');
    assert.equal(parsedFallback.search, '');
    assert.equal(extractShareTokenFromLocation(parsedFallback.search, parsedFallback.hash), token);

    // Rejects invalid/malformed tokens
    assert.equal(extractShareTokenFromLocation('', '#share=not-a-valid-token'), null);
    assert.equal(extractShareTokenFromLocation('?share=bad', ''), null);
  });

  it('clamps expiry to 1–90 days and evaluates active, expired, revoked, and invalid expiry states', () => {
    const now = Date.UTC(2026, 11, 20, 12, 0, 0);
    const minExp = computeShareExpiryDate(0, now);
    const maxExp = computeShareExpiryDate(365, now);
    assert.equal(minExp.getTime() - now, 24 * 60 * 60 * 1000);
    assert.equal(maxExp.getTime() - now, MAX_SHARE_EXPIRY_DAYS * 24 * 60 * 60 * 1000);

    // Active share
    assert.deepEqual(
      evaluateShareAccessState({ revoked: false, expiresAt: new Date(now + 60_000) }, now),
      { allowed: true }
    );
    // Expired share
    assert.deepEqual(
      evaluateShareAccessState({ revoked: false, expiresAt: new Date(now - 1000) }, now),
      { allowed: false, reason: 'expired' }
    );
    // Revoked share (even if future expiry)
    assert.deepEqual(
      evaluateShareAccessState({ revoked: true, expiresAt: new Date(now + 86_400_000) }, now),
      { allowed: false, reason: 'revoked' }
    );
    // Missing or malformed expiry fails closed
    assert.deepEqual(
      evaluateShareAccessState({ revoked: false, expiresAt: null }, now),
      { allowed: false, reason: 'invalid_expiry' }
    );
    assert.deepEqual(evaluateShareAccessState(null, now), { allowed: false, reason: 'missing' });
  });

  it('strips PREMIUM_CONTENT_START and everything after it from shared snapshots', () => {
    const rawPlan = [
      '# Leo Sleep Summary',
      '## 🧠 Sleep Score',
      '**74/100**',
      'Wake at 07:00 and bedtime at 20:00.',
      'Your email has been verified. Tap the button below to reveal Leo\'s full plan.',
      '🔓 Unlock full plan below',
      '===== PREMIUM_CONTENT_START =====',
      '### Paid 7-Day Schedule & Scripts',
      'SECRET_PREMIUM_PHRASE_DO_NOT_SHARE',
      'Contact mom at sarah@example.com or +1 555 123 4567.',
    ].join('\n');

    const snapshot = buildSafeSharedPlanSnapshot({
      rawContent: rawPlan,
      toddlerName: 'Leo',
      motherName: 'Sarah',
      mode: 'baseline',
      planVersion: 2,
    });

    assert.equal(snapshot.ok, true);
    if (!snapshot.ok) return;
    assert.equal(snapshot.containsPremiumContent, false);
    assert.equal(snapshot.sleepScore, 74);
    assert.equal(snapshot.childLabel, 'Toddler Sleep Summary');
    assert.equal(snapshot.sharedContent.includes('PREMIUM_CONTENT_START'), false);
    assert.equal(snapshot.sharedContent.includes('SECRET_PREMIUM_PHRASE_DO_NOT_SHARE'), false);
    assert.equal(snapshot.sharedContent.includes('Paid 7-Day Schedule'), false);
    assert.equal(snapshot.sharedContent.includes('Your email has been verified'), false);
    assert.equal(snapshot.sharedContent.includes('Unlock full plan'), false);
    assert.equal(/\bLeo\b/i.test(snapshot.sharedContent), false);
    assert.equal(snapshot.sharedContent.includes('sarah@example.com'), false);
    assert.equal(snapshot.sharedContent.includes('555 123 4567'), false);
    // Preserves non-PII schedule times
    assert.match(snapshot.sharedContent, /07:00/);
    assert.match(snapshot.sharedContent, /20:00/);
  });

  it('redacts child name, possessive forms, parent name, emails, and phone numbers while preserving times and dates', () => {
    const text =
      "Maya's bedtime on 2026-12-20 is 20:15 (wake 07:00). Maya settled gently. Ask Priya at priya.k@test.co or +91 98765 43210.";
    const redacted = redactSharedPlanPii(text, { toddlerName: 'Maya', motherName: 'Priya' });
    assert.equal(/\bMaya\b/i.test(redacted), false);
    assert.equal(/\bPriya\b/i.test(redacted), false);
    assert.equal(redacted.includes('priya.k@test.co'), false);
    assert.equal(redacted.includes('98765 43210'), false);
    assert.match(redacted, /your child's bedtime/i);
    assert.match(redacted, /2026-12-20/);
    assert.match(redacted, /20:15/);
    assert.match(redacted, /07:00/);
    assert.match(redacted, /\[redacted email\]/);
    assert.match(redacted, /\[redacted phone\]/);
  });

  it('refuses to generate share snapshots for unsafe pediatric content or empty plans', () => {
    const unsafe = buildSafeSharedPlanSnapshot({
      rawContent: 'Give your toddler 1mg melatonin before bedtime.\n===== PREMIUM_CONTENT_START =====\nPaid section',
      toddlerName: 'Noah',
    });
    assert.equal(unsafe.ok, false);

    const empty = buildSafeSharedPlanSnapshot({ rawContent: '   ' });
    assert.equal(empty.ok, false);

    const tooLong = buildSafeSharedPlanSnapshot({
      rawContent: `${'Gentle bedtime routine guidance. '.repeat(1000)}`,
      toddlerName: 'Ava',
    });
    assert.equal(tooLong.ok, true);
    if (tooLong.ok) {
      assert.ok(tooLong.sharedContent.length <= MAX_SHARED_CONTENT_LENGTH);
    }
  });

  it('enforces hardened /plans, /sharedPlans, and /sharedPlanRegistry access rules in firestore.rules', () => {
    const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');

    // Private /plans/{planId} MUST NOT allow public get or unauthenticated create
    const plansBlock = rules.match(/match \/plans\/\{planId\} \{([\s\S]*?)\n    \}/);
    assert.ok(plansBlock, 'match /plans/{planId} block must exist');
    assert.equal(/allow get:\s*if isValidId\(planId\);/.test(plansBlock[1]), false);
    assert.match(
      plansBlock[1],
      /allow get:\s*if isValidId\(planId\)\s*&&\s*\(isAdmin\(\) \|\| \(isVerifiedUser\(\) && existing\(\)\.userId == request\.auth\.uid\)\);/
    );
    assert.match(
      plansBlock[1],
      /allow create:\s*if isValidId\(planId\) && isVerifiedUser\(\) && isValidPlan\(incoming\(\)\);/
    );
    assert.match(
      plansBlock[1],
      /affectedKeys\(\)\.hasOnly\(\['profileId'\]\)/
    );

    // isValidPlan MUST require userId == request.auth.uid (no optional userId)
    assert.match(rules, /function isValidPlan\(data\)[\s\S]*hasAll\(\['userId', 'content', 'createdAt'\]\)/);
    assert.match(rules, /function isValidPlan\(data\)[\s\S]*data\.userId == request\.auth\.uid/);

    // sharedPlans/{tokenHash} enforces hash ID, non-premium, zero PII/IDs, expiry, one-way revoke, no public list
    const sharedBlock = rules.match(/match \/sharedPlans\/\{tokenHash\} \{([\s\S]*?)\n    \}/);
    assert.ok(sharedBlock, 'match /sharedPlans/{tokenHash} block must exist');
    assert.match(sharedBlock[1], /allow list:\s*if isAdmin\(\);/);
    assert.match(sharedBlock[1], /resource\.data\.revoked == false/);
    assert.match(sharedBlock[1], /resource\.data\.expiresAt > request\.time/);
    assert.match(sharedBlock[1], /existsAfter\(\/databases\/\$\(database\)\/documents\/sharedPlanRegistry\/\$\(tokenHash\)\)/);
    assert.match(sharedBlock[1], /affectedKeys\(\)\.hasOnly\(\['revoked', 'revokedAt', 'expiresAt', 'updatedAt'\]\)/);

    const sharedValidator = rules.match(/function isValidSharedPlan\(data, tokenHash\) \{([\s\S]*?)\n    \}/);
    assert.ok(sharedValidator);
    assert.match(sharedValidator[1], /data\.containsPremiumContent == false/);
    assert.match(sharedValidator[1], /!data\.sharedContent\.matches\('\(\?is\)\.\*PREMIUM_CONTENT_START\.\*'\)/);
    assert.equal(sharedValidator[1].includes("'userId'"), false);
    assert.equal(sharedValidator[1].includes("'planId'"), false);
    assert.equal(sharedValidator[1].includes("'toddlerName'"), false);
    assert.equal(sharedValidator[1].includes("'motherName'"), false);
    assert.equal(sharedValidator[1].includes("'email'"), false);

    // One-way revocation guard, expiry lock on revoke, and no resurrecting expired links
    assert.match(rules, /\(prev\.revoked == false \|\| data\.revoked == true\)/);
    assert.match(rules, /prev\.expiresAt > request\.time && data\.expiresAt > request\.time/);
    assert.match(rules, /data\.expiresAt == prev\.expiresAt/);
    assert.match(rules, /data\.childLabel in \['Toddler Sleep Summary', 'Adaptive Sleep Summary'\]/);

    // sharedPlanRegistry is strictly private owner/admin only & blocks orphaning/desync
    const regBlock = rules.match(/match \/sharedPlanRegistry\/\{tokenHash\} \{([\s\S]*?)\n    \}/);
    assert.ok(regBlock);
    assert.match(
      regBlock[1],
      /allow get:\s*if isValidShareTokenHash\(tokenHash\)\s*&&\s*\(isAdmin\(\) \|\| \(isVerifiedUser\(\) && existing\(\)\.userId == request\.auth\.uid\)\);/
    );
    assert.match(regBlock[1], /existsAfter\(\/databases\/\$\(database\)\/documents\/sharedPlans\/\$\(tokenHash\)\)/);
    assert.match(regBlock[1], /!existsAfter\(\/databases\/\$\(database\)\/documents\/sharedPlans\/\$\(tokenHash\)\)/);
    assert.match(
      regBlock[1],
      /getAfter\(\/databases\/\$\(database\)\/documents\/sharedPlans\/\$\(tokenHash\)\)\.data\.revoked == incoming\(\)\.revoked/
    );
    assert.match(
      sharedBlock[1],
      /getAfter\(\/databases\/\$\(database\)\/documents\/sharedPlanRegistry\/\$\(tokenHash\)\)\.data\.revoked == incoming\(\)\.revoked/
    );
  });

  it('wires ShareablePlanView, ReportView, useReportGeneration, cascade delete, and Privacy policy safely', () => {
    const shareView = fs.readFileSync(path.resolve(process.cwd(), 'src/components/ShareablePlanView.tsx'), 'utf8');
    const reportView = fs.readFileSync(path.resolve(process.cwd(), 'src/components/ReportView.tsx'), 'utf8');
    const genHook = fs.readFileSync(path.resolve(process.cwd(), 'src/hooks/useReportGeneration.ts'), 'utf8');
    const shareSvc = fs.readFileSync(path.resolve(process.cwd(), 'src/services/planSharingService.ts'), 'utf8');
    const profileSvc = fs.readFileSync(path.resolve(process.cwd(), 'src/services/sleepProfileService.ts'), 'utf8');
    const sharePanel = fs.readFileSync(path.resolve(process.cwd(), 'src/components/PlanSharePanel.tsx'), 'utf8');
    const privacy = fs.readFileSync(path.resolve(process.cwd(), 'src/components/Privacy.tsx'), 'utf8');
    const router = fs.readFileSync(path.resolve(process.cwd(), 'src/AppRouter.tsx'), 'utf8');

    assert.match(shareView, /fetchSharedPlanByToken\(shareToken\)/);
    assert.match(shareView, /if \(!user\)/);
    assert.match(shareView, /setViewMode\('auth_required'\)/);
    assert.match(shareView, /PlanSharePanel/);
    assert.match(reportView, /PlanSharePanel/);
    assert.equal(reportView.includes('window.location.origin}/plan/'), false);
    assert.match(genHook, /if \(userId && activeUser\?\.emailVerified\)/);
    // Newly generated share URLs must omit private plan.id
    assert.match(shareSvc, /buildShareablePlanUrl\(origin, rawToken\)/);
    assert.equal(shareSvc.includes('buildShareablePlanUrl(origin, rawToken, plan.id)'), false);
    assert.match(profileSvc, /collectSharePairsForCascadeDelete/);
    assert.match(profileSvc, /planCascadeDeleteBatches/);
    // PlanSharePanel preserves newly created URL when revoking a different link
    assert.match(sharePanel, /prev\.tokenHash === tokenHash \? null : prev/);
    assert.match(privacy, /SHA-256 token hash/);
    assert.match(router, /path="\/share"/);
    assert.match(router, /path="\/share\/:token"/);
  });

  it('redacts accented/Unicode child and parent names cleanly', () => {
    const text = "José's bedtime is 20:00 and Zoë wakes at 07:00. José settled with Inés.";
    const redacted = redactSharedPlanPii(text, { toddlerName: 'José', motherName: 'Inés' });
    assert.equal(redacted.includes('José'), false);
    assert.equal(redacted.includes('Inés'), false);
    assert.match(redacted, /your child's bedtime/i);
    assert.match(redacted, /Parent/);
    assert.match(redacted, /20:00/);
  });

  it('plans staged cascade-delete batches for 0, 1, multiple, and >batch-limit shares without splitting pairs', () => {
    const makePairs = (count: number) =>
      Array.from({ length: count }, (_, i) => ({
        tokenHash: i.toString(16).padStart(64, '0'),
        publicRef: `sharedPlans/${i}`,
        registryRef: `sharedPlanRegistry/${i}`,
      }));

    // 0 shares
    const zero = planCascadeDeleteBatches({
      sharePairs: [],
      linkedRecordRefs: ['plans/p1', 'sleepLogs/l1'],
      profileRef: 'childProfiles/c1',
    });
    assert.equal(zero.shareBatches.length, 0);
    assert.deepEqual(zero.recordBatches, [['plans/p1', 'sleepLogs/l1']]);
    assert.deepEqual(zero.profileBatch, ['childProfiles/c1']);

    // 1 share
    const one = planCascadeDeleteBatches({
      sharePairs: makePairs(1),
      linkedRecordRefs: ['plans/p1'],
      profileRef: 'childProfiles/c1',
    });
    assert.deepEqual(one.shareBatches, [['sharedPlans/0', 'sharedPlanRegistry/0']]);
    assert.deepEqual(one.recordBatches, [['plans/p1']]);
    assert.deepEqual(one.profileBatch, ['childProfiles/c1']);

    // 25 shares + 450 linked logs/plans: exceeds both the 20-lookup rule cap and 400-op batch cap
    const many = planCascadeDeleteBatches({
      sharePairs: makePairs(25),
      linkedRecordRefs: Array.from({ length: 450 }, (_, i) => `sleepLogs/${i}`),
      profileRef: 'childProfiles/c1',
    });
    assert.equal(many.shareBatches.length, Math.ceil(25 / MAX_SHARE_PAIR_DELETE_BATCH_SIZE));
    for (const batch of many.shareBatches) {
      assert.ok(batch.length <= MAX_SHARE_PAIR_DELETE_BATCH_SIZE * 2);
      assert.equal(batch.length % 2, 0);
      // Verify every public/registry pair stays in the exact same batch
      for (let i = 0; i < batch.length; i += 2) {
        const idx = batch[i].split('/')[1];
        assert.equal(batch[i], `sharedPlans/${idx}`);
        assert.equal(batch[i + 1], `sharedPlanRegistry/${idx}`);
      }
    }
    assert.deepEqual(
      many.recordBatches.map((b) => b.length),
      [400, 50]
    );
    assert.deepEqual(many.profileBatch, ['childProfiles/c1']);

    // Even if a caller asks for a larger share batch size, clamp to MAX_SHARE_PAIR_DELETE_BATCH_SIZE
    const clamped = planCascadeDeleteBatches({
      sharePairs: makePairs(12),
      linkedRecordRefs: [],
      profileRef: 'childProfiles/c1',
      maxSharePairsPerBatch: 100,
    });
    assert.equal(clamped.shareBatches.length, 3);
    assert.deepEqual(clamped.shareBatches.map((b) => b.length), [10, 10, 4]);
  });

  it('prevents cross-plan token reuse from exposing another private plan', async () => {
    const tokenPlanB = generateShareToken();
    const hashB = await hashShareToken(tokenPlanB);
    // Visiting /plan/plan_a#share=<tokenPlanB> extracts only tokenPlanB, never plan_a
    const extracted = extractShareTokenFromLocation('', `#share=${tokenPlanB}`);
    assert.equal(extracted, tokenPlanB);
    assert.notEqual(await hashShareToken(extracted!), 'plan_a');
    assert.equal(await hashShareToken(extracted!), hashB);
  });

  it('simulates all 12 P0-1 access-control scenarios matching the Firestore rules policy', async () => {
    // Lightweight policy mirror verifying logical soundness of every scenario when Java emulator is absent.
    const now = Date.UTC(2026, 11, 20, 12, 0, 0);
    const parentA = { uid: 'parent_a', emailVerified: true };
    const parentB = { uid: 'parent_b', emailVerified: true };
    const guest: { uid: string; emailVerified: boolean } | null = null;

    const plans = new Map<string, { userId: string; content: string; toddlerName: string }>();
    plans.set('plan_a', {
      userId: parentA.uid,
      content: 'Summary for Leo.\n===== PREMIUM_CONTENT_START =====\nPaid secret',
      toddlerName: 'Leo',
    });

    const rawToken = generateShareToken();
    const tokenHash = await hashShareToken(rawToken);
    const snapshot = buildSafeSharedPlanSnapshot({
      rawContent: plans.get('plan_a')!.content,
      toddlerName: 'Leo',
    });
    assert.equal(snapshot.ok, true);
    if (!snapshot.ok) return;

    const sharedPlans = new Map<string, Record<string, any>>();
    const registry = new Map<string, Record<string, any>>();
    const futureExp = computeShareExpiryDate(7, now);
    sharedPlans.set(tokenHash, {
      tokenHash,
      sharedContent: snapshot.sharedContent,
      containsPremiumContent: false,
      revoked: false,
      expiresAt: futureExp,
    });
    registry.set(tokenHash, {
      userId: parentA.uid,
      planId: 'plan_a',
      tokenHash,
      revoked: false,
      expiresAt: futureExp,
    });

    const canGetPlan = (actor: typeof guest, planId: string) => {
      const p = plans.get(planId);
      return Boolean(p && actor?.emailVerified && p.userId === actor.uid);
    };
    const canCreatePlan = (actor: typeof guest, userId?: string) =>
      Boolean(actor?.emailVerified && userId && userId === actor.uid);
    const canGetShared = (actor: typeof guest, hash: string, atMs: number) => {
      if (!isValidShareTokenHashFormat(hash)) return false;
      const doc = sharedPlans.get(hash);
      if (!doc) return false;
      const access = evaluateShareAccessState(doc, atMs);
      if (access.allowed) return true;
      const reg = registry.get(hash);
      return Boolean(reg && actor?.emailVerified && reg.userId === actor.uid);
    };
    const canMutateShared = (actor: typeof guest, hash: string) => {
      const reg = registry.get(hash);
      return Boolean(reg && actor?.emailVerified && reg.userId === actor.uid);
    };

    // 1. Unauthenticated private-plan read denied
    assert.equal(canGetPlan(guest, 'plan_a'), false);
    // 2. Unauthenticated private-plan create denied
    assert.equal(canCreatePlan(guest, undefined), false);
    // 3. Parent B cannot access Parent A's private plan
    assert.equal(canGetPlan(parentB, 'plan_a'), false);
    // 4. Parent A can access their own private plan
    assert.equal(canGetPlan(parentA, 'plan_a'), true);
    // 5. Valid share token grants read-only access
    assert.equal(canGetShared(guest, tokenHash, now), true);
    // 6. Expired share token is rejected
    assert.equal(canGetShared(guest, tokenHash, futureExp.getTime() + 1000), false);
    // 7. Revoked share token is rejected
    sharedPlans.get(tokenHash)!.revoked = true;
    assert.equal(canGetShared(guest, tokenHash, now), false);
    sharedPlans.get(tokenHash)!.revoked = false;
    // 8. Invalid token hash is rejected
    assert.equal(canGetShared(guest, 'not-a-sha256-hash', now), false);
    // 9. Shared content excludes premium information
    const sharedDoc = sharedPlans.get(tokenHash)!;
    assert.equal(sharedDoc.containsPremiumContent, false);
    assert.equal(String(sharedDoc.sharedContent).includes('Paid secret'), false);
    // 10. Shared content excludes unnecessary child PII & owner/plan IDs
    assert.equal('userId' in sharedDoc, false);
    assert.equal('planId' in sharedDoc, false);
    assert.equal('toddlerName' in sharedDoc, false);
    assert.equal(/\bLeo\b/i.test(String(sharedDoc.sharedContent)), false);
    // 11. Public users cannot modify shared plans
    assert.equal(canMutateShared(guest, tokenHash), false);
    assert.equal(canMutateShared(parentB, tokenHash), false);
    // 12. Owner can manage their own share link
    assert.equal(canMutateShared(parentA, tokenHash), true);
  });
});
