# OX DEVS V2 — $0 hosting configuration

This configuration targets a low-traffic launch using provider free tiers. It does not promise unlimited free service.

## Services

- Netlify Free: static site and the existing `netlify/functions/api.js` backend function. Keep within the current monthly credit, bandwidth, function and deploy limits.
- Firebase Spark: Google sign-in and Firestore within the Spark quotas. Do not enable Firebase Storage or Firebase Cloud Functions for this architecture.
- Firebase Admin SDK: runs as a Node dependency inside the Netlify Function. The SDK itself is not a Firebase billable product and does not require Blaze by itself. It still needs a service-account email and private key stored only as Netlify production environment variables. Admin SDK database/auth operations are subject to Firebase quotas and terms.
- Gmail API: order and delivery email sending within Google's API quotas. OAuth refresh-token configuration must be tested and monitored.
- PhonePe: this release is hard-locked to the sandbox endpoint. It cannot be switched to live payments by setting an environment variable.

## Netlify production environment variables

Public Firebase web configuration:
- `FIREBASE_API_KEY`
- `FIREBASE_AUTH_DOMAIN`
- `FIREBASE_PROJECT_ID`
- `FIREBASE_STORAGE_BUCKET`
- `FIREBASE_APP_ID`

Server-only secrets:
- `FIREBASE_CLIENT_EMAIL`
- `FIREBASE_PRIVATE_KEY`
- `GMAIL_CLIENT_ID`
- `GMAIL_CLIENT_SECRET`
- `GMAIL_REFRESH_TOKEN`
- `PHONEPE_CLIENT_ID`
- `PHONEPE_CLIENT_SECRET`
- `PHONEPE_CLIENT_VERSION`
- `PHONEPE_WEBHOOK_USER`
- `PHONEPE_WEBHOOK_PASS`

Other:
- `SITE_URL=https://oxdevs.netlify.app`
- `PHONEPE_ENV=sandbox` (documentary only; this release is sandbox-locked in code)

Never commit service-account JSON, private keys, OAuth secrets, refresh tokens, or PhonePe credentials. Enter server-only values directly in Netlify's production environment settings. Do not paste them into chat or browser-visible source files.

## Important limits and deployment notes

1. Netlify deploy previews and production deployments consume plan resources. Monitor the Netlify usage dashboard.
2. Firebase Spark quotas are finite. Firestore reads/writes and Authentication use must stay within the current free allowances.
3. This architecture does not use Firebase Cloud Functions or Firebase Storage. Do not enable them as part of this $0 target.
4. Product files are sent manually by the owners; this is not a file-hosting/download system.
5. Email delivery depends on a valid Gmail OAuth refresh token and Gmail API quota.
6. Automated payment checkout is not production-ready until an adult account holder completes merchant onboarding and all payment-provider requirements. This repository version deliberately uses PhonePe sandbox only.
7. A successful build or unit test does not verify live Firebase, Gmail, Netlify or PhonePe account configuration.
