# Remaining tasks before production

The hardening branch is still **not production-ready**. The list below distinguishes implemented code changes from verification and unfinished product scope.

## Implemented in this branch (not yet runtime-tested)

- Hardened PhonePe payment verification to collect unique completed transaction IDs and record multiple successful attempts without granting repeated access.
- Added multi-transaction IDs to refund requests and founder refund history.
- Added a Firestore-backed webhook queue and retryable background processing so the HTTP webhook does not wait for the PhonePe status API.
- Added founder callable operations for product editing, seller invitations, suspension and reinstatement, with audit events.
- Changed product and seller Firestore writes to deny direct client mutations; founder changes must use audited callables.
- Blocked suspended sellers from new checkout and Storage uploads.
- Added buyer access to their own order documents and a duplicate-payment refund request view.
- Added a safe `functions/.env.example` and corrected setup documentation for the nested V2 Netlify base directory.
- Added regression tests for multiple payment attempts and founder operations.

## Verification still required

- Run `node --test tests/payments.test.js tests/ops.test.js` in the V2 directory and fix every failure.
- Run Firestore and Storage emulator rules tests with Java installed.
- Run syntax checks and a clean dependency install/build for Functions and the Netlify frontend.
- Test webhook queue delivery, retries, duplicate webhook events, and recovery from transient PhonePe/API failures.
- Test PhonePe sandbox end-to-end: success, failure, cancellation, delayed status, duplicate successful attempts, refund of every transaction, and download revocation.
- Test all pages and founder/seller/buyer workflows on mobile and desktop.
- Back up existing Firebase data and rehearse a rollback before deploying rules or functions.
- Have the adult merchant account holder confirm PhonePe approval for the actual digital-goods business and review payment/refund procedures.

## Product and security work still outstanding

- App Check enforcement and abuse/rate limits for callable functions, tickets, and upload endpoints.
- Malware scanning and deeper archive inspection; current server-side upload checks validate basic file signatures and size only, not malicious contents. Add quotas and abuse controls.
- Full support tickets: categories, replies, attachments, assignment, status/closure, and moderation.
- Legal pages: terms, privacy, refund policy, seller agreement, IP/takedown and prohibited-content rules; legal review by the responsible adult.
- Complete founder dashboard, payment lookup/reconciliation, account-management workflows and data export.
- Product deletion/archive policy, file replacement/versioning and re-review workflow.
- Accessibility, responsive UI, browser compatibility, error states, and operational monitoring/alerts.
- Review all existing records for schema compatibility, especially seller records created before the new `status` field.

## Deployment guardrails

- Keep `PHONEPE_ENV=sandbox`.
- Never commit PhonePe secrets or service-account keys.
- Deploy only from `oxdevs-store-phonepe/oxdevs-store/oxdevs-store-v2 (1)/oxdevs-store`, not the older parent folder.
- Do not merge to `main` or enable production payments until every verification item is completed and approved.
