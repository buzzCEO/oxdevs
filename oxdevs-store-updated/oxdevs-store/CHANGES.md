# Changes and status

## Fixed
| Problem | Fix |
|---|---|
| Site stuck on "Loading…" on Netlify | Config is generated at build time (`netlify.toml`, `scripts/build-config.js`); Firebase Hosting still works |
| Crafted product ID could run script in the Founder panel | IDs are escaped, and the rules only accept generated IDs |
| Payment check looked at the signature only | Also checks the order belongs to the buyer, the money is captured and the amount matches |
| Paying twice overwrote the first record | First record kept; the second is listed for refund |
| Files could likely be replaced after approval | Upload is create-only |
| Weak validation of products and tickets | Field, type and length rules; ticket email must be the sender's |
| No file type checks | Assets: .zip .rbxm .rbxmx .rbxl .rbxlx. Covers: PNG, JPG, WebP, GIF |
| Removed sellers could still sell | Checkout is refused for their products |
| Lifetime holders could be charged again | Checkout refuses; My downloads lists what the pass includes |
| Error handling | Clear messages for sign-in, checkout and loading failures; no stale pages on fast navigation |

## Added
Seller's own product list with status; per-seller earnings and duplicate payments in the Founder panel;
more product detail for review; confirmation before removing a seller; dates and amounts on purchases.

## Behaviour changes to know about
- Uploads of other file types are now refused.
- Sellers cannot buy their own products. Prices are limited to ₹500,000.
- Downloads always save as a file, with the original name.
- Functions are limited to 5 instances to cap cost.

## Database and infrastructure
No migration and no new paid service. Existing products, sellers, purchases, orders, tickets and files are left as they are; nothing deletes them.
New fields on new records: `orders.status`, `orders.cat`, `orders.createdAt`, `orders.paymentId`, `purchases.cat`, `purchases.paymentId`,
`purchases.createdAt`, `tickets.createdAt`. The founder can now read `orders`. Netlify is only the web host.

## Testing status
**Tested locally**
- Backend logic: 11 automated tests with the real function code and stand-ins for Firestore, Storage and Razorpay.
- Browser walkthrough (46 checks) of visitor, buyer, seller and founder flows with a stand-in Firebase SDK.
- Signed-out shop, support and product pages are pixel-identical to the original at 1280px and 390px wide.
- No sideways scrolling on the phone-sized pages checked.
- Netlify build script, with and without variables.

**Partially tested**
- Sign-in, persistence, checkout and downloads: the page logic ran, but Google, Razorpay and Storage were stand-ins.

**Not tested**
- Firestore and Storage rules (the emulators could not be downloaded). `tests/rules/` is written but has never been run.
- A real Firebase deploy, a real Netlify deploy, real Google sign-in, real Razorpay payments and webhooks, signed download links.

## Remaining limitations
- A sign-in or database outage can only show an error; there is no offline mode.
- File contents are not scanned. Type checks use the file name, so review files before approving.
- Refunds and payouts are manual and payouts are not recorded in the app.
- No rate limiting or App Check on checkout or tickets.
- Sellers cannot edit or delete products; the founder can approve or hide them.
- No Terms, Privacy or Refund pages (they need your wording).
- `npm audit` reports moderate issues in indirect Firebase dependencies. A major-version upgrade was left for later.
- Cloud Functions Node 22 is scheduled for deprecation on 30 April 2027. Plan a move to Node 24 before then.

## If you want to avoid a billing card (option only, not done)
Both Cloud Functions and Cloud Storage need Blaze. Moving functions alone would not remove the card.
- **Benefit:** no billing card.
- **Possible shape:** keep Firebase sign-in and Firestore, move functions to Netlify Functions, move files to another store.
- **Catch:** Netlify functions accept about 6 MB per request, so uploads must go straight to the file store.
  Supabase's free plan allows 1 GB total, 50 MB per file and 5 GB egress, and pauses after a week of inactivity (checked December 2026).
  Today's limit is 200 MB per file.
- **Work needed:** rewrite upload, download and access rules, copy existing files, update product paths, and keep a service-account key in Netlify.

Recommendation: stay on Firebase while the store is small, with a budget alert.
