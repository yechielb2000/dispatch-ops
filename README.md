# dispatch-ops

## Operations

The calendar supports day, week, and month views with Israeli holiday and Shabbat markers. The trip list supports text, customer, driver, vehicle, date, status, and recurrence filters; selecting a trip shows its lifecycle history. Duplicating a trip copies its operational and financial details to a new date and checks resource conflicts before saving. Payment reversals are recorded as separate, idempotent ledger entries; original payment records remain unchanged.

## Finance and reports

Set business details and, after confirming the applicable rate with an accountant, an optional default VAT rate in **הגדרות**. The rate is snapshotted on new trips; older trips without a stored rate remain VAT-free in reports. Customer payments are tracked against the tax-inclusive receivable, while trip prices remain stored before VAT in integer agorot.

The finance screen reports trip-date totals and payment-date ledger entries. Reports can be filtered by period, customer, driver, vehicle, status, and execution type, then exported as CSV, XLSX, or PDF. CSV and XLSX monetary values are integer agorot. PDF output uses the configured business name; logo embedding and Google Drive/Calendar authorization remain deferred integrations.

Run `npm test` for focused domain tests, `npm run typecheck` for TypeScript validation, and `npx expo export --platform web` / `npx expo export --platform android` to verify platform bundles. The owner-only Firestore rules tests run against the emulator with `firebase emulators:exec --project dispatch-ops-rules-test --only firestore "npm test -- firestore.rules.test.ts"`.