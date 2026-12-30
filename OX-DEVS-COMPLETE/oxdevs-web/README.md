# OX DEVS website (first stage)
Separate from V2. Static site, no secrets.
1. Create a NEW Firebase project, enable Firestore, publish firestore.rules.
2. Put its project ID and web API key in public/config.js.
3. Add documents to `products`: name, category, price (number, 0 = free), published, featured (booleans), image, builtByBitUrl, downloadUrl (https, FREE products only), tags, features (arrays), description, files, compatibility, requirements, installation, version, changelog, updated (YYYY-MM-DD).
4. Create a new Netlify site from this folder.

## Sign-in and dashboard
- Enable Google sign-in in Firebase Authentication and add your domain to Authorized domains.
- Republish firestore.rules.
- Open #/admin, sign in, copy your user ID, then create the document admins/<that ID> in the Firebase console.
- Orders are verified by hand: check the sale on BuiltByBit, then save it with the buyer's Google email.

Never put paid files or links in `products`. An order's fileUrl is visible only to its buyer, but the link itself can be shared, so this is not full download protection.

## Email sign-in
Also enable Email/Password in Firebase Authentication.

## Protected files
Set FIREBASE_PROJECT_ID in Netlify environment variables. Deploy with Git or `netlify deploy --prod` (functions need npm install; drag and drop will not work). Upload in the dashboard (large files are split into parts), then put the file name in the buyer's order. Leave fileUrl empty. Check Netlify's current Blobs, function and bandwidth pricing before launch.

Not built: automatic BuiltByBit verification, update email notifications and unsubscribe, spam rate limiting, audit logs, customer and settings screens, bundles builder, automated tests.
