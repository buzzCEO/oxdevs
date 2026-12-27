# OX DEVS setup

**Netlify** hosts the website. **Firebase** provides Google sign-in, the database, file storage and the backend functions. **Razorpay** takes payments.

If this store already has a Firebase project with data, use that same project. Do not create a new one.
Back up first: note your current rules in the console, so you can restore them.

## 1. Firebase (backend)
1. At console.firebase.google.com open your project (or create one). It needs the **Blaze** plan for Functions and Storage.
   This needs a billing card. There is a free monthly allowance, but it is not a spending cap: set a budget alert.
   For a new project, choose US-CENTRAL1, US-EAST1 or US-WEST1 for Storage to stay eligible for the free storage tier.
2. Enable Authentication > Google, Firestore and Storage. Add a Web app (Project settings > Your apps).
3. The owner Gmail is set in `functions/index.js`, `public/app.js`, `firestore.rules` and `storage.rules`.
4. In this folder:

       npm i -g firebase-tools
       firebase login
       firebase use --add
       cd functions && npm install && cd ..
       firebase functions:secrets:set RZP_KEY_ID
       firebase functions:secrets:set RZP_KEY_SECRET
       firebase functions:secrets:set RZP_WEBHOOK_SECRET
       firebase deploy --only functions,firestore:rules,storage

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

   These five are public identifiers. **Never put Razorpay keys or secrets in Netlify.**
2. Deploy from Git, or with the CLI: `npx netlify-cli deploy --build --prod`.
   `netlify.toml` already sets the build command and publish folder.
   Drag-and-drop does not run the build. For that, copy `firebase-config.example.json` to `public/firebase-config.json`, fill it in, and drop the `public` folder (the security headers in `netlify.toml` are then not applied).
3. In Firebase > Authentication > Settings > **Authorized domains**, add your `*.netlify.app` address and any custom domain.
4. If Netlify's secret scan ever flags the Firebase API key, add its value to `SECRETS_SCAN_SMART_DETECTION_OMIT_VALUES`.

## 3. Razorpay
1. Start with **TEST** keys.
2. Add a webhook to the `razorpayWebhook` URL printed by the deploy, event `order.paid`, with the same webhook secret.
3. Turn on **automatic payment capture**. Uncaptured payments do not unlock anything.

## 4. Test before going live
Use test keys and a second Google account.
- Founder: approve a seller. Seller: upload a product. Founder: check the file and approve it.
- Buyer: try to download before paying (refused), cancel a checkout (nothing unlocks), then pay and download.
- Check the `orders` and `purchases` collections, and that the webhook shows success in Razorpay.
- Run the rules tests (needs Java): `cd tests/rules && npm install && npm test`.

Then finish Razorpay KYC, switch the two key secrets to live, create a live webhook and run `firebase deploy --only functions` again.
Before real sales, add Terms, Privacy and Refund pages (Razorpay checks for them).

## Day-to-day
- Seller payouts are manual. Founder panel > Seller earnings shows all-time totals; keep your own note of what you have paid.
  Look up a User ID under Firebase > Authentication to confirm who it is.
- "Duplicate payments to refund": refund these in Razorpay.
- After refunding a normal purchase, delete its document in `purchases` to remove access and the seller's earnings.
  Leave the `orders` document. The entry under "Duplicate payments" also stays after you refund it, until you delete that order document.

## Troubleshooting
- **"Site setup is incomplete"**: the Netlify variables are missing, or the site was not rebuilt after adding them.
- **Every checkout says "Not for sale"**: the functions cannot read sellers' accounts. Check the function logs; if they show a permission error, give the service account the **Firebase Authentication Viewer** role.
- **Download fails with an internal error**: check the Token Creator role (step 1.5).

## Tests
`cd functions && npm install && cd .. && node --test tests/backend.test.js`
