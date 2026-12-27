import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc } from 'firebase/firestore';

const emulatorHost = process.env.FIRESTORE_EMULATOR_HOST;
const rulesTests = emulatorHost ? describe : describe.skip;

rulesTests('Firestore owner-only rules', () => {
  let testEnvironment: RulesTestEnvironment;
  let ownerUid = '';

  beforeAll(async () => {
    if (!emulatorHost) throw new Error('FIRESTORE_EMULATOR_HOST is required');
    const [host, portText] = emulatorHost.split(':');
    const rules = readFileSync(join(process.cwd(), 'firestore.rules'), 'utf8');
    ownerUid = /request\.auth\.uid\s*==\s*'([^']+)'/.exec(rules)?.[1] ?? '';
    if (!ownerUid) throw new Error('Could not find the owner UID in firestore.rules');
    testEnvironment = await initializeTestEnvironment({
      projectId: 'dispatch-ops-rules-test',
      firestore: { host, port: Number(portText), rules },
    });
    await testEnvironment.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'trips', 'rules-test'), { status: 'planned' });
    });
  });

  afterAll(async () => {
    await testEnvironment?.cleanup();
  });

  it('allows the configured owner to read and write', async () => {
    expect(ownerUid).toBeTruthy();
    const database = testEnvironment.authenticatedContext(ownerUid).firestore();
    await assertSucceeds(getDoc(doc(database, 'trips', 'rules-test')));
    await assertSucceeds(setDoc(doc(database, 'trips', 'owner-write'), { status: 'planned' }));
  });

  it('denies access to unauthenticated and non-owner users', async () => {
    const anonymousDb = testEnvironment.unauthenticatedContext().firestore();
    const nonOwnerDb = testEnvironment.authenticatedContext('not-the-owner').firestore();
    await assertFails(getDoc(doc(anonymousDb, 'trips', 'rules-test')));
    await assertFails(setDoc(doc(anonymousDb, 'trips', 'anonymous-write'), { status: 'planned' }));
    await assertFails(getDoc(doc(nonOwnerDb, 'trips', 'rules-test')));
    await assertFails(setDoc(doc(nonOwnerDb, 'trips', 'non-owner-write'), { status: 'planned' }));
  });
});
