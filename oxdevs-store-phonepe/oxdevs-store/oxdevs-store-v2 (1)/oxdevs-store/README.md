# OX DEVS setup

If this store already has a Firebase project with data, use that same project. Do not create a new one.
Back up first: note your current rules in the console, so you can restore them.

## 1. Firebase (backend)
1. At console.firebase.google.com open your project (or create one). It needs the **Blaze** plan for Functions and Storage.
   This needs a billing card. There is a free monthly allowance, but it is not a spending cap: set a budget alert.
   For a new project, choose US-CENTRAL1, US-EAST1 or US-WEST1 for Storage to stay eligible for the free storage tier.
2. Enable Authentication > Google, Firestore and Storage. Add a Web app (Project settings > Your apps).
3. The owner Gmail is set in `functions/index.js`, `public/app.js`, `firestore.rules` and `storage.rules`.
4. In this folder:

   If asked to let Storage rules read Firestore, say yes.
   Deploy the backend **before** publishing the new website.
5. In Google Cloud IAM, give the functions service account the **Service Account Token Creator** role (needed for download links).

## 2. Netlify (website)
1. Add these environment variables (Site configuration > Environment variables). The values are in the Firebase web app config.

   | Variable | Firebase config field |
   |---|---|
   | `FIREBASE_API_KEY` | apiKey |
   | `FIREBASE_AUTH_DOMAIN` | authDomain |
   | `FIREBASE_PROJECT_ID` | projectId |
   | `FIREBASE_STORAGE_BUCKET` | storageBucket |
   | `FIREBASE_APP_ID` | appId |

## Troubleshooting
- **"Site setup is incomplete"**: the Netlify variables are missing, or the site was not rebuilt after adding them.
- **Every checkout says "Not for sale"**: the functions cannot read sellers' accounts. Check the function logs; if they show a permission error, give the service account the **Firebase Authentication Viewer** role.
- **Download fails with an internal error**: check the Token Creator role (step 1.5).

## PhonePe (sandbox)
1. `firebase functions:secrets:set` for PHONEPE_CLIENT_ID, PHONEPE_CLIENT_SECRET, PHONEPE_CLIENT_VERSION, PHONEPE_WEBHOOK_USER, PHONEPE_WEBHOOK_PASS.
2. Copy `functions/.env.example` to `functions/.env` and set SITE_URL.
3. Deploy functions and hosting. In the PhonePe dashboard, point the webhook at the `phonepeWebhook` URL with the same username and password (events: checkout.order.completed, checkout.order.failed).
4. Tests: `node --test tests/payments.test.js`

Keep PHONEPE_ENV=sandbox until the sandbox flows pass and the account holder has approval to sell digital downloads.
