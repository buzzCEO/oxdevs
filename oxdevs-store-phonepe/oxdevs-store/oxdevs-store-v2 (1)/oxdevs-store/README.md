# OX DEVS store — PhonePe sandbox

## Important status

This branch contains development hardening only. It is **not certified production-ready**.
Keep PhonePe in sandbox. Do not deploy live payment credentials until the adult merchant account holder has confirmed PhonePe approval for digital-goods sales, completed sandbox testing, and reviewed the legal/business requirements.

## Correct project directory

The V2 project is currently nested at:

`oxdevs-store-phonepe/oxdevs-store/oxdevs-store-v2 (1)/oxdevs-store`

The older project is in the parent directory. Configure Netlify's **Base directory** to the exact V2 path above. Build command: `node scripts/build-config.js`. Publish directory: `public`. Do not deploy from the parent folder.

Run Firebase CLI commands from this V2 directory. Keep the old folder as a backup until the new project has been reviewed and tested.

## 1. Firebase backend

Use the existing Firebase project if it already contains store data. Back up Firestore and Storage data and export current security rules before changing them.

Enable Google Authentication, Firestore, and Storage. Cloud Functions and Storage may require the Blaze plan; billing alerts are not a hard spending cap. An adult project owner should review billing and approve any paid services.

Install the Firebase CLI and authenticate as the authorized project owner. From this directory:

```sh
npm install --prefix functions
firebase use <YOUR_FIREBASE_PROJECT_ID>
firebase deploy --only functions,firestore:rules,storage
```

Do not deploy until the rules and functions have passed the emulator and sandbox checks below.

## 2. Netlify website

Set Base directory to:

```
oxdevs-store-phonepe/oxdevs-store/oxdevs-store-v2 (1)/oxdevs-store
```

Set build command to `node scripts/build-config.js` and publish directory to `public`.

Configure these public Firebase web-app values as Netlify environment variables:

| Variable | Firebase config field |
|---|---|
| `FIREBASE_API_KEY` | `apiKey` |
| `FIREBASE_AUTH_DOMAIN` | `authDomain` |
| `FIREBASE_PROJECT_ID` | `projectId` |
| `FIREBASE_STORAGE_BUCKET` | `storageBucket` |
| `FIREBASE_APP_ID` | `appId` |

These are Firebase web configuration values, not PhonePe secrets. Never put PhonePe credentials or service-account keys in frontend files, Git, or Netlify's public build output.

### App Check (required before production)
1. Register the web app in Firebase App Check and create a reCAPTCHA Enterprise site key for the exact Netlify domain(s).
2. Add `FIREBASE_APP_CHECK_SITE_KEY` to Netlify's build environment. It is a public site key, not a secret.
3. Set `ENFORCE_APP_CHECK=true` in the Functions environment only after the frontend is deployed with that site key.
4. Enable App Check enforcement for Firestore and Storage in Firebase Console after verifying legitimate traffic.
5. Confirm callable requests work and requests without valid App Check tokens are rejected. Do not enable enforcement before the provider is configured on the deployed frontend.

## 3. PhonePe sandbox configuration

Create `functions/.env` locally from `functions/.env.example` and set `SITE_URL` to the exact HTTPS Netlify site URL. Keep `PHONEPE_ENV=sandbox`.

Set the following as Firebase Functions secrets, not ordinary frontend variables:

- `PHONEPE_CLIENT_ID`
- `PHONEPE_CLIENT_SECRET`
- `PHONEPE_CLIENT_VERSION`
- `PHONEPE_WEBHOOK_USER`
- `PHONEPE_WEBHOOK_PASS`

The PhonePe webhook endpoint is the deployed `phonepeWebhook` function URL. Configure the same webhook username/password in the PhonePe sandbox dashboard. Valid webhook events are durably queued and processed asynchronously; the order-status API remains the source of truth.

Refunds are currently manual. The merchant account holder must complete each refund in PhonePe before the founder records the refund reference in OX DEVS. Never approve a refund record before the provider refund has actually succeeded.

New product submissions are checked server-side for file extension, size, object ownership/path, and basic binary signatures for Roblox models, XML models, ZIP archives, and cover images. A product cannot be approved for sale until this check passes. **This is not antivirus or malware scanning** and does not prove an archive is safe; add a malware-scanning pipeline and manual content review before accepting public seller uploads.

## 4. Tests

From this directory:

```sh
node --test tests/payments.test.js tests/ops.test.js
cd tests/rules
npm install
npm test
```

The rules tests require Java and Firebase emulators. Also perform a real browser walkthrough on desktop and mobile and complete PhonePe sandbox tests for success, failure, cancellation, delayed webhook, repeated webhook, multiple successful payment attempts, duplicate order, refund, and download revocation.

Do not describe the system as tested unless the command or walkthrough was actually completed and its result recorded.

## 5. Founder and seller controls

Founder product edits, product visibility changes, seller invitations, suspension, and reinstatement must use the audited callable functions. Seller suspension blocks new checkouts and uploads; it does not erase purchase history or existing financial records.

Payouts remain manual. Record a payout only after the money has actually been sent and the bank/UPI reference has been checked.

## 6. Still required before production

See `REMAINING_TASKS.md`. At minimum, complete security review, App Check, upload-content validation, support workflow and abuse controls, legal pages and policy review, responsive/browser testing, emulator testing, PhonePe sandbox verification, and adult merchant approval. Existing data migration and rollback must also be rehearsed.
