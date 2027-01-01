# Project Guide

## Product

Dispatch and fleet operations for a small Israeli transport business. App UI and user-facing content are Hebrew and RTL. Use Israel conventions: Asia/Jerusalem timezone, Gregorian dates, Sunday-first weeks, ILS currency.

## Stack

Expo React Native for Android and Web, strict TypeScript, Expo Router, Tamagui, Firebase Auth and Cloud Firestore. Google sign-in authenticates the owner; Google Drive and Calendar authorization are separate future integrations.

## Structure

- `app/`: Expo Router screens and layouts
- `src/features/<feature>/`: feature logic and UI
- `src/lib/`: infrastructure clients
- `firestore.rules`: business data is scoped under `businesses/{Firebase Auth UID}`; a console-provisioned parent document with a matching `ownerUid` is required, and clients cannot create or change that binding

## Rules

Keep UI, domain logic, and infrastructure separated. Store money as integer agorot and dates as explicit timestamps/ISO values according to the product specification. Never put secrets in source control. UI strings remain Hebrew; code identifiers and planning remain English. Do not add a backend, Firebase Storage, or Cloud Functions for MVP.
