import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { deleteDoc, doc, getDoc, setDoc } from 'firebase/firestore';

const emulatorHost = process.env.FIRESTORE_EMULATOR_HOST;
const rulesTests = emulatorHost ? describe : describe.skip;

rulesTests('Firestore business isolation rules', () => {
  let testEnvironment: RulesTestEnvironment;

  beforeAll(async () => {
    if (!emulatorHost) throw new Error('FIRESTORE_EMULATOR_HOST is required');
    const [host, portText] = emulatorHost.split(':');
    const rules = readFileSync(join(process.cwd(), 'firestore.rules'), 'utf8');
    testEnvironment = await initializeTestEnvironment({
      projectId: 'dispatch-ops-rules-test',
      firestore: { host, port: Number(portText), rules },
    });
    await testEnvironment.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'businesses', 'owner-uid'), {
        ownerUid: 'owner-uid',
        name: 'Owner business',
      });
      await setDoc(doc(context.firestore(), 'businesses', 'another-owner'), {
        ownerUid: 'another-owner',
        name: 'Another business',
      });
      await setDoc(doc(context.firestore(), 'businesses', 'owner-uid', 'trips', 'rules-test'), {
        status: 'planned',
      });
      await setDoc(
        doc(context.firestore(), 'businesses', 'owner-uid', 'assistantSessions', 'rules-test'),
        { title: 'Saved chat' },
      );
    });
  });

  afterAll(async () => {
    await testEnvironment?.cleanup();
  });

  it('allows an account to read and write only inside its own business path', async () => {
    const database = testEnvironment.authenticatedContext('owner-uid').firestore();
    await assertSucceeds(getDoc(doc(database, 'businesses', 'owner-uid', 'trips', 'rules-test')));
    await assertSucceeds(
      getDoc(doc(database, 'businesses', 'owner-uid', 'assistantSessions', 'rules-test')),
    );
    await assertSucceeds(
      setDoc(
        doc(
          database,
          'businesses',
          'owner-uid',
          'assistantSessions',
          'rules-test',
          'messages',
          'message',
        ),
        { role: 'user', content: 'Hello' },
      ),
    );
    await assertFails(
      getDoc(doc(database, 'businesses', 'another-owner', 'assistantSessions', 'rules-test')),
    );
    await assertSucceeds(
      setDoc(doc(database, 'businesses', 'owner-uid', 'trips', 'owner-write'), {
        status: 'planned',
      }),
    );
    await assertFails(getDoc(doc(database, 'businesses', 'another-owner', 'trips', 'rules-test')));
    await assertFails(
      setDoc(doc(database, 'businesses', 'another-owner', 'trips', 'other-write'), {
        status: 'planned',
      }),
    );
    const anotherBusiness = testEnvironment.authenticatedContext('another-owner').firestore();
    await assertFails(
      deleteDoc(doc(anotherBusiness, 'businesses', 'owner-uid', 'trips', 'rules-test')),
    );
  });

  it('denies unprovisioned accounts, unauthenticated access, and legacy root collections', async () => {
    const anonymousDb = testEnvironment.unauthenticatedContext().firestore();
    const ownerDb = testEnvironment.authenticatedContext('owner-uid').firestore();
    const unprovisionedDb = testEnvironment.authenticatedContext('unprovisioned-uid').firestore();
    await assertFails(
      setDoc(doc(ownerDb, 'businesses', 'owner-uid'), { ownerUid: 'unprovisioned-uid' }),
    );
    await assertFails(getDoc(doc(anonymousDb, 'businesses', 'owner-uid', 'trips', 'rules-test')));
    await assertFails(
      getDoc(doc(anonymousDb, 'businesses', 'owner-uid', 'assistantSessions', 'rules-test')),
    );
    await assertFails(
      setDoc(doc(anonymousDb, 'businesses', 'owner-uid', 'trips', 'anonymous-write'), {
        status: 'planned',
      }),
    );
    await assertFails(
      setDoc(doc(unprovisionedDb, 'businesses', 'unprovisioned-uid'), {
        ownerUid: 'unprovisioned-uid',
        name: 'Self-created business',
      }),
    );
    await assertFails(
      setDoc(doc(unprovisionedDb, 'businesses', 'unprovisioned-uid', 'trips', 'write'), {
        status: 'planned',
      }),
    );
    await assertFails(getDoc(doc(ownerDb, 'trips', 'rules-test')));
    await assertFails(setDoc(doc(ownerDb, 'trips', 'legacy-write'), { status: 'planned' }));
  });
});
