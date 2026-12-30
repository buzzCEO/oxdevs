# BuiltByBit automatic purchase verification

This integration automates the purchase-to-download flow for **new BuiltByBit purchases received after the webhook is enabled**. It uses a BuiltByBit purchase webhook plus OAuth2 account linking. It does not treat a checkout redirect as proof of payment.

## Before configuring

BuiltByBit's webhook and OAuth credentials belong to the seller's BuiltByBit account. BuiltByBit's Terms require permission and direct adult supervision when a member is a minor. A parent or guardian should supervise the seller-account, developer-token, and payout-related setup. Do not share passwords, OAuth client secrets, service-account JSON, or webhook secrets in chat or commit them to this repository.

Use a separate Firebase project and a separate Netlify site for this website. Never use OX DEVS V2's Firebase project.

## 1. Configure Firebase server credentials

The automatic order processor writes purchase records on the server, not from the customer's browser. In the NEW Firebase project:

1. Open Project settings and create a service account key for the server integration.
2. Copy the service-account JSON as a whole.
3. In the NEW Netlify site's environment-variable settings, add:
   - `FIREBASE_PROJECT_ID` — the new Firebase project ID.
   - `FIREBASE_API_KEY` — the new project's Firebase Web API key.
   - `FIREBASE_SERVICE_ACCOUNT_JSON` — the complete service-account JSON on one line.
4. Keep the service-account value private. Never put it in `public/config.js`, `.env.example`, GitHub, a browser page, or a customer-visible document.

The service account must belong to the same Firebase project named by `FIREBASE_PROJECT_ID`. The backend uses it to write orders and private webhook records through Firestore REST.

## 2. Configure BuiltByBit OAuth2

In the seller's BuiltByBit developer/API area, create an API token for this integration:

1. Set a clear project name such as `OX DEVS Website`.
2. Enable the `members.self` scope. The integration only needs the authenticated-member identity endpoint to link a buyer's BuiltByBit account to their OX DEVS account.
3. Open the token's **Details** page and obtain the OAuth2 client ID and client secret.
4. In the NEW Netlify site's environment settings, add:
   - `BUILTBYBIT_CLIENT_ID` — the OAuth client ID.
   - `BUILTBYBIT_CLIENT_SECRET` — the OAuth client secret.
   - `BUILTBYBIT_REDIRECT_URI` — the exact callback URL below.
   - `SITE_URL` — the new site's origin, without a trailing slash.

The callback URL must be:

`https://YOUR-NEW-NETLIFY-SITE.netlify.app/api/builtbybit/callback`

Use the same exact callback URI in the BuiltByBit OAuth application configuration, if the configuration page asks for it. Do not use the V2 domain unless the new website has intentionally been moved there after launch testing.

OAuth scope used by the website: `members.self`.

## 3. Configure the purchase webhook

Create a webhook in the BuiltByBit creator dashboard:

- Trigger: **Resources → Purchase**
- Method: `POST`
- Content type: `application/json`
- URL: `https://YOUR-NEW-NETLIFY-SITE.netlify.app/api/builtbybit/webhook`
- Body: use this JSON template.

Generate a random secret with at least 32 characters, store it only in the new Netlify environment settings as `BUILTBYBIT_WEBHOOK_SECRET`, and replace the placeholder below with the exact same value in the webhook body.

```json
{
  "secret": "PASTE_THE_SAME_LONG_RANDOM_SECRET_HERE",
  "resource_id": "{resource.id}",
  "resource_title": "{resource.title}",
  "buyer_id": "{purchase.buyer.id}",
  "buyer_username": "{purchase.buyer.username}",
  "purchase_title": "{purchase.title}",
  "renewal": "{purchase.renewal}",
  "final_price": "{purchase.final_price}",
  "list_price": "{purchase.list_price}",
  "purchase_date": "{purchase.date}",
  "addon_id": "{addon.id}",
  "addon_title": "{addon.title}",
  "bundle_id": "{bundle.id}",
  "bundle_title": "{bundle.title}"
}
```

The webhook endpoint checks the shared secret before it writes anything. Keep the webhook secret private. BuiltByBit's documented purchase placeholders include the resource ID/title, buyer ID/username, purchase title, renewal flag, final/list price, purchase date, and optional addon/bundle fields.

## 4. Add delivery details for each paid product

In the OX DEVS Founder Dashboard:

1. Upload the protected product ZIP in the **Protected file upload** section.
2. Copy the generated opaque file key and remember the original filename.
3. Open the product in **Product management**.
4. Set:
   - `builtByBitResourceId` — the numeric resource ID from the BuiltByBit product URL/dashboard.
   - `deliveryFile` — the opaque key returned by the protected upload.
   - `deliveryFileName` — the original file name, such as `deluxe-system.zip`.
5. Keep `builtByBitUrl` as the public listing URL and save the product.

The delivery key is stored in the admin-only `builtbybitResources` collection, not in the public product document. A purchase for a resource with no mapping is retained as an `unmapped_resource` event until the resource mapping is added and pending events are retried.

Use a distinct BuiltByBit resource ID for each resource you sell. **This version deliberately does not auto-deliver addon or bundle purchases**: events containing an addon or bundle ID are held as `unsupported_purchase_variant` for manual review so the parent resource's file is not accidentally granted for a different purchase. Keep those variants on manual verification until a separate addon/bundle mapping workflow is implemented.

## 5. Buyer flow

1. The buyer creates an OX DEVS account and verifies their email address.
2. Before or after checkout, they open **My Orders** and click **Connect BuiltByBit**.
3. They sign in to BuiltByBit and authorize OX DEVS to identify their BuiltByBit account.
4. They purchase the mapped product on BuiltByBit.
5. BuiltByBit posts the purchase event to the webhook. The backend matches the BuiltByBit buyer ID to the linked OX DEVS account, creates a `verified` order, and assigns the mapped protected file.
6. The buyer refreshes **My Orders** and downloads the protected file.

If the webhook arrives before the buyer links their account, the purchase is saved as `unlinked_buyer`. Linking the account later triggers reconciliation. If a resource mapping is missing, add the mapping in Product management and use **Retry pending BuiltByBit events** in the Founder Dashboard.

## 6. Delivery timing and fallback

A successful webhook response is handled immediately by the integration. If BuiltByBit receives a non-2xx response or timeout, its documented retry schedule is 15 minutes, then 1 hour, then 6 hours. Repeated failed deliveries may cause BuiltByBit to disable that webhook; check the creator dashboard if events stop arriving.

Manual order verification remains available for exceptions and historic orders. This webhook flow does not backfill purchases made before the webhook was configured. For those older purchases, verify the transaction in BuiltByBit and use the manual fallback in the Founder Dashboard.

BuiltByBit's purchase webhook does not currently provide a dedicated unique purchase ID in its documented placeholders. OX DEVS uses a stable fingerprint of the buyer, resource, date, title, and price details to suppress ordinary webhook retries. Two genuinely separate purchases with identical available details in the same timestamp second could be indistinguishable; review rare edge cases manually.

## 7. Deployment and live test checklist

- [ ] New Firebase project and founder admin access are configured.
- [ ] Firestore rules from this branch are published to the new project.
- [ ] Netlify has all required public and private environment variables.
- [ ] The redirect URI matches the deployed callback URL exactly.
- [ ] OAuth token has the `members.self` scope.
- [ ] Purchase webhook uses POST + `application/json` and has the shared secret.
- [ ] At least one product has a correct resource ID and protected-file mapping.
- [ ] Test with a permitted test purchase/account before announcing automatic delivery.
- [ ] Confirm a buyer can link their own account, receive the order, and download the mapped file.
- [ ] Confirm an unlinked buyer's event is reconciled after linking.
- [ ] Keep manual verification available until live tests succeed.

These steps configure integrations, but they do not automatically create or configure your Firebase project, Netlify site, BuiltByBit token, webhook, or seller account.
