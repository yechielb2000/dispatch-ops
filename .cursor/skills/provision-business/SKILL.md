---
name: provision-business
description: Provision a Dispatch Ops business in Firebase Console by binding its business document to a CEO's Firebase Auth UID. Use when asked to create, provision, or add a business or grant its CEO access.
disable-model-invocation: true
---

# Provision a Dispatch Ops business

Create a business only in the Firebase Console. Business creation is deliberately manual and must never be exposed as an in-app self-service action.

## Required input

At the start of every run, ask for the CEO's **Firebase Authentication UID**. Do not ask for a business name, email, password, or other fields; the app's business settings hold editable business details, and authorization uses the UID.

Determine the Firebase project configured for this checkout using only its project ID (for example, `EXPO_PUBLIC_FIREBASE_PROJECT_ID`). Do not display or copy other environment values. If the project cannot be determined unambiguously, ask which Firebase project to use. Include the project ID in the confirmation.

## Provisioning workflow

1. Explain that the CEO must sign in with Google once before provisioning so Firebase Authentication creates the account. Never ask for credentials or Google tokens.
2. Ask for the UID if it was not already supplied. Validate it as a non-empty Firebase UID with no `/` characters.
3. Before writing, use the signed-in Firebase Console session to verify that the UID exists in **Authentication → Users** and that it is the intended CEO account. Do not infer identity from an email supplied in chat. If the account is missing or the identity cannot be verified, stop and explain what is needed.
4. Present the exact operation and ask for confirmation:
   - Firebase project: the configured project ID
   - Firestore document path: `businesses/{UID}`
   - Field: `ownerUid` (string) = the same UID
5. After confirmation, use the Firebase Console UI to create the document. For GUI control, load and follow the `orca-computer-use` skill. Do not use the client app, Firestore rules bypass, Admin SDK, REST API, or CLI credentials as an alternate write path.
6. If the document already exists, do not overwrite it. If its `ownerUid` already equals the supplied UID, report that it is already provisioned. If the field is missing or differs, stop and report the mismatch; do not transfer ownership.
7. Verify in the Console that the document path and exact string field are correct. Report success only after verification.

## Access model and safety

- The business ID is the CEO's Firebase Auth UID. The app derives its business path from the signed-in UID.
- Firestore rules grant access only when the parent business document exists and its `ownerUid` equals the authenticated UID. Clients cannot create or change the parent binding.
- A new Google sign-in without a provisioned document has no business access. Do not create placeholder businesses for other accounts.
- One account per business is supported. Changing the CEO requires a separately reviewed ownership-transfer design; never edit `ownerUid` as part of this workflow.
- If Firebase Console is not available or no authorized session is signed in, do not claim the business was created. Give the user the exact Console steps and wait for an authorized session.
