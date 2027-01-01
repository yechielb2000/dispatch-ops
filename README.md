# dispatch-ops

## Interface and theme

The authenticated web app uses a right-side RTL navigation rail, with primary operations, secondary tools, and settings grouped separately. The rail collapses to an icon strip on narrow web viewports; Android uses a compact horizontal navigation bar. Shared page headers and the design tokens in `src/ui/theme.ts` define the requested neutral palette for page surfaces, cards, separators, text, disabled elements, and primary actions. Hebrew text uses the bundled Heebo font across web and Android; Tamagui's shared light theme and font families are configured in `tamagui.config.ts`.

## Operations

The calendar supports day, week, and month views with Israeli holiday and Shabbat markers. The trip list supports text, customer, driver, vehicle, date, status, and recurrence filters; selecting a trip shows its lifecycle history. Duplicating a trip copies its operational and financial details to a new date and checks resource conflicts before saving. Payment reversals are recorded as separate, idempotent ledger entries; original payment records remain unchanged.

## Finance and reports

Set business details and, after confirming the applicable rate with an accountant, an optional default VAT rate in **הגדרות**. The rate is snapshotted on new trips; older trips without a stored rate remain VAT-free in reports. Customer payments are tracked against the tax-inclusive receivable, while trip prices remain stored before VAT in integer agorot.

The finance screen reports trip-date totals and payment-date ledger entries. Reports can be filtered by period, customer, driver, vehicle, status, and execution type, then exported as CSV, XLSX, or PDF. CSV and XLSX monetary values are integer agorot. PDF output uses the configured business name and can embed a logo stored in the owner's Google Drive.

## Google integrations

The owner can select a PNG or JPEG business logo in Settings. The app uploads it to the owner's Drive using the `drive.file` scope and stores its Drive file ID in business settings; PDF export reads the image from Drive on demand. Calendar authorization is a separate setting, off by default. After saving the enabled setting, use **Sync trips now** to create or update app trips in the owner's primary Google Calendar. Sync is manual and runs on the current device; this MVP has no server or background sync. Enable the Google Drive API and Google Calendar API and configure the OAuth consent screen/scopes for the Firebase Google OAuth clients before production use.

Run `npm test` for focused domain tests, `npm run typecheck` for TypeScript validation, and `npx expo export --platform web` / `npx expo export --platform android` to verify platform bundles. The business provisioning and isolation rules tests run against the emulator with `firebase emulators:exec --project dispatch-ops-rules-test --only firestore "npm test -- firestore.rules.test.ts"`.

## Business provisioning

Each business uses its CEO's Firebase Authentication UID as the business ID. The CEO must sign in with Google once so the account appears under **Firebase Console → Authentication → Users**. Copy that UID, then in **Firestore Database → Data**, create a document at `businesses/{UID}` and set its `ownerUid` field to the same UID. The app can then use that business; accounts without this console-created document cannot access or create business data. Use the Firebase Auth UID for authorization, not the Google email.

Use the project `provision-business` skill for a guided, confirmed Console provisioning flow.

The current rules support one account per business. Do not change `ownerUid` casually; a future multi-user model should use explicitly provisioned membership records and role-based rules.

## Windows desktop app

The Windows desktop build packages the Expo web export in an Electron window. It serves packaged files from a loopback HTTP server so Firebase Google sign-in has a normal `localhost` web origin; no web hosting is required. Firebase services still require internet access.

1. Copy `.env.example` to `.env` and fill in the Firebase web app values and Google web client ID.
2. Add `localhost` to Firebase Authentication's authorized domains. Configure the Google OAuth web client with the Firebase auth handler redirect URI shown in Firebase Authentication settings.
3. Run `npm run desktop:dev` to launch the web app in Electron during development.
4. Run `npm run desktop:build` on Windows to create `release/DispatchOps-Setup-1.0.0.exe`.

The installer is unsigned, so Windows SmartScreen may show a publisher warning. Logo selection uses the browser file picker, and report exports use browser downloads and printing in the desktop window. Verify Google login and those flows with the production Firebase and OAuth settings before distributing the installer.
