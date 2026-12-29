# OX DEVS V2

## Changes
- Two verified owners, enforced in the API and Firestore rules.
- Seller system removed. Backend moved from Firebase Functions to one Netlify Function.
- Owner product editor (Draft/Published/Unpublished), new product page, required buyer email.
- Orders dashboard with search, status filter and delivery emails.
- Removed: in-site downloads, file uploads, in-site refunds (refund in the PhonePe dashboard), payouts.
- Fixed: single-owner assumption; checkout depended on undeployed Firebase Functions; repeat clicks created extra orders.

## Netlify environment variables
Build and runtime (public web config): FIREBASE_API_KEY, FIREBASE_AUTH_DOMAIN, FIREBASE_PROJECT_ID, FIREBASE_STORAGE_BUCKET, FIREBASE_APP_ID
Secret: FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY (both from the service account JSON), PHONEPE_CLIENT_ID, PHONEPE_CLIENT_SECRET, PHONEPE_CLIENT_VERSION, PHONEPE_WEBHOOK_USER, PHONEPE_WEBHOOK_PASS, GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, GMAIL_REFRESH_TOKEN
Other: SITE_URL (https://your-site, no trailing slash). PhonePe is hard-locked to sandbox in this release; setting PHONEPE_ENV to `production` will not enable live payments.

Checkout stays disabled until the PhonePe, Gmail and SITE_URL values are all set.

## Firebase
1. Authentication: enable Google; add your domain under Authorized domains.
2. Project settings > Service accounts > Generate new private key. Never put the JSON in the project.
3. Deploy rules (command below). Do not enforce App Check for Firestore until tested.

## Gmail OAuth
1. Google Cloud console: enable the Gmail API.
2. OAuth consent screen: add oxdevsteam@gmail.com, then publish to Production (Testing tokens expire after 7 days).
3. Create a Web OAuth client with redirect URI https://developers.google.com/oauthplayground
4. In OAuth Playground, open settings, tick "Use your own OAuth credentials", authorise scope https://www.googleapis.com/auth/gmail.send as oxdevsteam@gmail.com, and copy the refresh token.

## PhonePe
Webhook URL: SITE_URL/.netlify/functions/api?action=webhook with the same user and password as the variables.

## $0 hosting target
This release is designed to avoid Firebase Blaze-only products: the backend runs as a Netlify Function, not Firebase Cloud Functions, and product files are delivered manually rather than using Firebase Storage. Firebase Authentication and Firestore can remain on Spark within their free quotas. The Firebase Admin SDK is a library used inside the Netlify Function; using it does not itself require Firebase Blaze, but it does require a service-account email/private key and its Firestore/Auth operations remain subject to applicable Firebase quotas and terms. Netlify Free has monthly usage limits/credits, and Gmail API has quotas; exceeding any free allowance can pause service or require a paid plan. Therefore $0 is a target for low usage, not an unlimited or guaranteed price. Check current provider limits before launch. PhonePe is sandbox-only in this release; no live payments are enabled.

## Order safety and refunds
- A buyer/product pair can have only one active checkout lock. Changing the buyer email does not create another payment session.
- An active lock is retained until PhonePe reports a failed payment. If PhonePe cannot confirm a final status, the checkout remains blocked rather than risking a second charge.
- Locks created by the previous release are not blindly deleted: after the old 15-minute window, the API checks matching prior orders with PhonePe and keeps the lock if any payment remains unresolved.
- Pending and paid orders cannot be marked cancelled. Only an order whose payment status is confirmed as failed can be marked cancelled.
- Refunds are not initiated or verified by this site. An owner must use the PhonePe merchant dashboard, verify the refund there, and retain the provider reference and support correspondence. Do not mark an order delivered or promise a refund based only on a browser message.
- Extra successful payment transactions are flagged on the order for manual investigation and refund through PhonePe. The site does not automatically reconcile refund status.

## Reproducible install
`package-lock.json` is committed. Use `npm ci` inside this folder for a clean, repeatable install. GitHub Actions verifies this install, runs the automated tests and syntax checks, generates the Firebase web config with placeholders, and builds the Netlify site/functions without deploying.

## PowerShell
    npm install
    npm test
    npx firebase-tools login
    npx firebase-tools deploy --only firestore:rules --project YOUR_PROJECT_ID
    npx netlify-cli login
    npx netlify-cli link
    npx netlify-cli deploy --build          # draft preview
    npx netlify-cli deploy --build --prod   # live, only after testing
Drag-and-drop deploys do not include the function.

Firestore rules are shared by preview and live: deploying them stops the old site's seller uploads.
