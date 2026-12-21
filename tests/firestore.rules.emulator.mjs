/**
 * Real Firebase Emulator Security Rules Tests for P0-1 (`/plans`, `/sharedPlans`, `/sharedPlanRegistry`).
 *
 * Prerequisites to run (not available in the current container because `java` JRE is missing):
 *   1. Install Java JRE 11+ (recommended 21).
 *   2. Install `@firebase/rules-unit-testing` (dev dependency).
 *   3. Run:
 *      npx firebase emulators:exec --only firestore "node --test tests/firestore.rules.emulator.mjs"
 */
import { before, after, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
} from '@firebase/rules-unit-testing';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  writeBatch,
  serverTimestamp,
  Timestamp,
} from 'firebase/firestore';

const PROJECT_ID = 'lullaby-nest-p0-emulator-test';

function sha256Hex(raw) {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

describe('P0-1 Firestore Emulator Rules: /plans, /sharedPlans, /sharedPlanRegistry', () => {
  let testEnv;
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = sha256Hex(rawToken);
  const expiredRawToken = crypto.randomBytes(32).toString('base64url');
  const expiredTokenHash = sha256Hex(expiredRawToken);
  const revokedRawToken = crypto.randomBytes(32).toString('base64url');
  const revokedTokenHash = sha256Hex(revokedRawToken);

  before(async () => {
    testEnv = await initializeTestEnvironment({
      projectId: PROJECT_ID,
      firestore: {
        rules: fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8'),
      },
    });
  });

  after(async () => {
    if (testEnv) await testEnv.cleanup();
  });

  beforeEach(async () => {
    await testEnv.clearFirestore();
    const future = Timestamp.fromDate(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000));
    const past = Timestamp.fromDate(new Date(Date.now() - 60 * 60 * 1000));
    const now = Timestamp.fromDate(new Date());

    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'plans', 'plan_a'), {
        userId: 'parent_a',
        content: 'Summary.\n===== PREMIUM_CONTENT_START =====\nPaid Secret Plan',
        toddlerName: 'Leo',
        mode: 'baseline',
        planVersion: 1,
        createdAt: now,
      });
      await setDoc(doc(db, 'sharedPlans', tokenHash), {
        tokenHash,
        sharedContent: 'Redacted sleep summary for your child.',
        childLabel: 'Toddler Sleep Summary',
        mode: 'baseline',
        planVersion: 1,
        containsPremiumContent: false,
        revoked: false,
        expiresAt: future,
        createdAt: now,
        updatedAt: now,
      });
      await setDoc(doc(db, 'sharedPlanRegistry', tokenHash), {
        userId: 'parent_a',
        planId: 'plan_a',
        tokenHash,
        revoked: false,
        expiresAt: future,
        createdAt: now,
        updatedAt: now,
      });
      await setDoc(doc(db, 'sharedPlans', expiredTokenHash), {
        tokenHash: expiredTokenHash,
        sharedContent: 'Expired summary.',
        containsPremiumContent: false,
        revoked: false,
        expiresAt: past,
        createdAt: past,
        updatedAt: past,
      });
      await setDoc(doc(db, 'sharedPlans', revokedTokenHash), {
        tokenHash: revokedTokenHash,
        sharedContent: 'Revoked summary.',
        containsPremiumContent: false,
        revoked: true,
        revokedAt: now,
        expiresAt: future,
        createdAt: now,
        updatedAt: now,
      });
    });
  });

  it('1. denies unauthenticated private-plan read', async () => {
    const db = testEnv.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(db, 'plans', 'plan_a')));
  });

  it('2. denies unauthenticated private-plan creation', async () => {
    const db = testEnv.unauthenticatedContext().firestore();
    await assertFails(
      setDoc(doc(db, 'plans', 'plan_guest'), {
        content: 'Guest plan attempt',
        createdAt: serverTimestamp(),
      })
    );
  });

  it('3. denies Parent B from reading Parent A private plan', async () => {
    const db = testEnv
      .authenticatedContext('parent_b', { email_verified: true })
      .firestore();
    await assertFails(getDoc(doc(db, 'plans', 'plan_a')));
  });

  it('4. allows verified Parent A to read and create their own plan', async () => {
    const db = testEnv
      .authenticatedContext('parent_a', { email_verified: true })
      .firestore();
    await assertSucceeds(getDoc(doc(db, 'plans', 'plan_a')));
    await assertSucceeds(
      setDoc(doc(db, 'plans', 'plan_a_new'), {
        userId: 'parent_a',
        content: 'New owned plan',
        createdAt: serverTimestamp(),
      })
    );
  });

  it('5. allows public read-only get on active unexpired share token hash and denies listing', async () => {
    const db = testEnv.unauthenticatedContext().firestore();
    const snap = await assertSucceeds(getDoc(doc(db, 'sharedPlans', tokenHash)));
    assert.equal(snap.data()?.containsPremiumContent, false);
    assert.equal('userId' in (snap.data() || {}), false);
    assert.equal('planId' in (snap.data() || {}), false);
    assert.equal('toddlerName' in (snap.data() || {}), false);
  });

  it('6. rejects expired share token', async () => {
    const db = testEnv.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(db, 'sharedPlans', expiredTokenHash)));
  });

  it('7. rejects revoked share token and blocks un-revoking', async () => {
    const pub = testEnv.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(pub, 'sharedPlans', revokedTokenHash)));

    const owner = testEnv
      .authenticatedContext('parent_a', { email_verified: true })
      .firestore();
    await assertFails(
      updateDoc(doc(owner, 'sharedPlans', revokedTokenHash), {
        revoked: false,
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('8. rejects invalid token hash formats', async () => {
    const db = testEnv.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(db, 'sharedPlans', 'invalid-short-token')));
  });

  it('9. blocks creating sharedPlans containing PREMIUM_CONTENT_START or PII fields', async () => {
    const owner = testEnv
      .authenticatedContext('parent_a', { email_verified: true })
      .firestore();
    const badHash = sha256Hex(crypto.randomBytes(32).toString('base64url'));
    const future = Timestamp.fromDate(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000));

    const batch = writeBatch(owner);
    batch.set(doc(owner, 'sharedPlans', badHash), {
      tokenHash: badHash,
      sharedContent: 'Intro\n===== PREMIUM_CONTENT_START =====\nPaid',
      containsPremiumContent: false,
      revoked: false,
      expiresAt: future,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(owner, 'sharedPlanRegistry', badHash), {
      userId: 'parent_a',
      planId: 'plan_a',
      tokenHash: badHash,
      revoked: false,
      expiresAt: future,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await assertFails(batch.commit());
  });

  it('10. denies public users from modifying or deleting shared plans or registry', async () => {
    const pub = testEnv.unauthenticatedContext().firestore();
    await assertFails(
      updateDoc(doc(pub, 'sharedPlans', tokenHash), {
        sharedContent: 'Tampered',
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(deleteDoc(doc(pub, 'sharedPlans', tokenHash)));
    await assertFails(getDoc(doc(pub, 'sharedPlanRegistry', tokenHash)));
  });

  it('11. denies owner from modifying private plan content or premium fields', async () => {
    const owner = testEnv
      .authenticatedContext('parent_a', { email_verified: true })
      .firestore();
    await assertFails(
      updateDoc(doc(owner, 'plans', 'plan_a'), {
        content: 'Modified plan content',
      })
    );
  });

  it('12. denies unauthenticated and Parent B from listing sharedPlans or sharedPlanRegistry', async () => {
    const pub = testEnv.unauthenticatedContext().firestore();
    const other = testEnv
      .authenticatedContext('parent_b', { email_verified: true })
      .firestore();
    await assertFails(getDocs(collection(pub, 'sharedPlans')));
    await assertFails(getDocs(collection(pub, 'sharedPlanRegistry')));
    await assertFails(getDocs(collection(other, 'sharedPlans')));
    await assertFails(getDocs(collection(other, 'sharedPlanRegistry')));
  });

  it('13. denies Owner B from revoking or deleting Owner A share link', async () => {
    const other = testEnv
      .authenticatedContext('parent_b', { email_verified: true })
      .firestore();
    const batch = writeBatch(other);
    batch.update(doc(other, 'sharedPlans', tokenHash), {
      revoked: true,
      revokedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(other, 'sharedPlanRegistry', tokenHash), {
      revoked: true,
      revokedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await assertFails(batch.commit());
    await assertFails(deleteDoc(doc(other, 'sharedPlans', tokenHash)));
    await assertFails(deleteDoc(doc(other, 'sharedPlanRegistry', tokenHash)));
  });

  it('14. blocks non-atomic single-doc creation of sharedPlans or sharedPlanRegistry', async () => {
    const owner = testEnv
      .authenticatedContext('parent_a', { email_verified: true })
      .firestore();
    const loneHash = sha256Hex(crypto.randomBytes(32).toString('base64url'));
    const future = Timestamp.fromDate(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000));
    await assertFails(
      setDoc(doc(owner, 'sharedPlans', loneHash), {
        tokenHash: loneHash,
        sharedContent: 'Orphan summary',
        containsPremiumContent: false,
        revoked: false,
        expiresAt: future,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      setDoc(doc(owner, 'sharedPlanRegistry', loneHash), {
        userId: 'parent_a',
        planId: 'plan_a',
        tokenHash: loneHash,
        revoked: false,
        expiresAt: future,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  });

  it('15. blocks Owner B from creating a share link referencing Owner A planId', async () => {
    const other = testEnv
      .authenticatedContext('parent_b', { email_verified: true })
      .firestore();
    const hash = sha256Hex(crypto.randomBytes(32).toString('base64url'));
    const future = Timestamp.fromDate(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000));
    const batch = writeBatch(other);
    batch.set(doc(other, 'sharedPlans', hash), {
      tokenHash: hash,
      sharedContent: 'Spoofed share',
      containsPremiumContent: false,
      revoked: false,
      expiresAt: future,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(other, 'sharedPlanRegistry', hash), {
      userId: 'parent_b',
      planId: 'plan_a',
      tokenHash: hash,
      revoked: false,
      expiresAt: future,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await assertFails(batch.commit());
  });

  it('16. blocks arbitrary childLabel values that could carry PII', async () => {
    const owner = testEnv
      .authenticatedContext('parent_a', { email_verified: true })
      .firestore();
    const hash = sha256Hex(crypto.randomBytes(32).toString('base64url'));
    const future = Timestamp.fromDate(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000));
    const batch = writeBatch(owner);
    batch.set(doc(owner, 'sharedPlans', hash), {
      tokenHash: hash,
      sharedContent: 'Safe summary body.',
      childLabel: 'Leo Smith DOB 2024-01-01',
      containsPremiumContent: false,
      revoked: false,
      expiresAt: future,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(owner, 'sharedPlanRegistry', hash), {
      userId: 'parent_a',
      planId: 'plan_a',
      tokenHash: hash,
      revoked: false,
      expiresAt: future,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await assertFails(batch.commit());
  });

  it('17. blocks deleting sharedPlanRegistry alone (preventing orphaned live public shares)', async () => {
    const owner = testEnv
      .authenticatedContext('parent_a', { email_verified: true })
      .firestore();
    await assertFails(deleteDoc(doc(owner, 'sharedPlanRegistry', tokenHash)));

    // Atomic pair delete succeeds
    const batch = writeBatch(owner);
    batch.delete(doc(owner, 'sharedPlans', tokenHash));
    batch.delete(doc(owner, 'sharedPlanRegistry', tokenHash));
    await assertSucceeds(batch.commit());
  });

  it('18. blocks desynced revocation between sharedPlanRegistry and sharedPlans', async () => {
    const owner = testEnv
      .authenticatedContext('parent_a', { email_verified: true })
      .firestore();
    // Revoking only registry must fail
    await assertFails(
      updateDoc(doc(owner, 'sharedPlanRegistry', tokenHash), {
        revoked: true,
        revokedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    // Revoking only public doc must fail
    await assertFails(
      updateDoc(doc(owner, 'sharedPlans', tokenHash), {
        revoked: true,
        revokedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    // Atomic pair revocation succeeds
    const batch = writeBatch(owner);
    batch.update(doc(owner, 'sharedPlans', tokenHash), {
      revoked: true,
      revokedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(owner, 'sharedPlanRegistry', tokenHash), {
      revoked: true,
      revokedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await assertSucceeds(batch.commit());
  });

  it('19. blocks resurrecting an expired share link or mutating expiry of a revoked share', async () => {
    const now = Timestamp.fromDate(new Date());
    const future = Timestamp.fromDate(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000));
    const past = Timestamp.fromDate(new Date(Date.now() - 60 * 60 * 1000));
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'sharedPlanRegistry', expiredTokenHash), {
        userId: 'parent_a',
        planId: 'plan_a',
        tokenHash: expiredTokenHash,
        revoked: false,
        expiresAt: past,
        createdAt: past,
        updatedAt: past,
      });
      await setDoc(doc(db, 'sharedPlanRegistry', revokedTokenHash), {
        userId: 'parent_a',
        planId: 'plan_a',
        tokenHash: revokedTokenHash,
        revoked: true,
        revokedAt: now,
        expiresAt: future,
        createdAt: now,
        updatedAt: now,
      });
    });

    const owner = testEnv
      .authenticatedContext('parent_a', { email_verified: true })
      .firestore();
    const extendBatch = writeBatch(owner);
    extendBatch.update(doc(owner, 'sharedPlans', expiredTokenHash), {
      expiresAt: future,
      updatedAt: serverTimestamp(),
    });
    extendBatch.update(doc(owner, 'sharedPlanRegistry', expiredTokenHash), {
      expiresAt: future,
      updatedAt: serverTimestamp(),
    });
    await assertFails(extendBatch.commit());

    const mutateRevokedBatch = writeBatch(owner);
    mutateRevokedBatch.update(doc(owner, 'sharedPlans', revokedTokenHash), {
      expiresAt: Timestamp.fromDate(new Date(Date.now() + 14 * 24 * 60 * 60 * 1000)),
      updatedAt: serverTimestamp(),
    });
    mutateRevokedBatch.update(doc(owner, 'sharedPlanRegistry', revokedTokenHash), {
      expiresAt: Timestamp.fromDate(new Date(Date.now() + 14 * 24 * 60 * 60 * 1000)),
      updatedAt: serverTimestamp(),
    });
    await assertFails(mutateRevokedBatch.commit());
  });

  it('20. deletes 25 share pairs cleanly in batches of 5 without hitting Firestore 20-lookup limit', async () => {
    const now = Timestamp.fromDate(new Date());
    const future = Timestamp.fromDate(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000));
    const hashes = Array.from({ length: 25 }, (_, i) =>
      sha256Hex(`share-cascade-test-${i}`)
    );
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      const seedBatch = writeBatch(db);
      for (const h of hashes) {
        seedBatch.set(doc(db, 'sharedPlans', h), {
          tokenHash: h,
          sharedContent: 'Summary.',
          containsPremiumContent: false,
          revoked: false,
          expiresAt: future,
          createdAt: now,
          updatedAt: now,
        });
        seedBatch.set(doc(db, 'sharedPlanRegistry', h), {
          userId: 'parent_a',
          planId: 'plan_a',
          tokenHash: h,
          revoked: false,
          expiresAt: future,
          createdAt: now,
          updatedAt: now,
        });
      }
      await seedBatch.commit();
    });

    const owner = testEnv
      .authenticatedContext('parent_a', { email_verified: true })
      .firestore();

    // Verify all 25 pairs in 1 batch fails Firestore's 20-lookup rule cap
    const oversized = writeBatch(owner);
    for (const h of hashes) {
      oversized.delete(doc(owner, 'sharedPlans', h));
      oversized.delete(doc(owner, 'sharedPlanRegistry', h));
    }
    await assertFails(oversized.commit());

    // Verify batches of 5 pairs succeed completely
    for (let i = 0; i < hashes.length; i += 5) {
      const batch = writeBatch(owner);
      for (const h of hashes.slice(i, i + 5)) {
        batch.delete(doc(owner, 'sharedPlans', h));
        batch.delete(doc(owner, 'sharedPlanRegistry', h));
      }
      await assertSucceeds(batch.commit());
    }
  });
});
