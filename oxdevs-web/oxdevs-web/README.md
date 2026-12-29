# OX DEVS website (first stage)
Separate from V2. Static site, no secrets.
1. Create a NEW Firebase project, enable Firestore, publish firestore.rules.
2. Put its project ID and web API key in public/config.js.
3. Add documents to `products`: name, category, price (number, 0 = free), published, featured (booleans), image, builtByBitUrl, downloadUrl (https, FREE products only), tags, features (arrays), description, files, compatibility, requirements, installation, version, changelog, updated (YYYY-MM-DD).
4. Create a new Netlify site from this folder.

Never put paid files or their links in `products`: published documents are public.

Not built yet: sign-in, My Orders/downloads, file recovery, founder dashboard, BuiltByBit verification, update emails, rewards, reviews, creator applications, galleries, related products.
