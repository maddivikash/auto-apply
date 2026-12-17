# Application credits

Before releasing, confirm Turso is configured with TURSO_DATABASE_URL and TURSO_AUTH_TOKEN. Blob alone cannot enforce the queue limit. Check current users for prior purchases and reconcile those separately.

Configure SPRINT_PAY_INR_URL and SPRINT_PAY_USD_URL with fixed one-time Stripe links for ₹250 and $5. Set STRIPE_INR_LINK_ID and STRIPE_USD_LINK_ID to the corresponding plink IDs. Set the success redirect to https://lazyapply.online/sprint/thanks. Use the links from the signed-in app so the signed account reference is included.

Register https://lazyapply.online/api/stripe for checkout.session.completed and checkout.session.async_payment_succeeded. Store the live endpoint signing secret in STRIPE_WEBHOOK_SECRET. Changing it invalidates outstanding account references. Checkouts without a valid reference require manual reconciliation. Refunds and disputes require manual adjustment.

The first three submitted applications are free. Pending, failed and review-first jobs use no credits until submitted. Deleting a submitted application preserves usage. A runner reserves a final submission slot for up to ten minutes while awaiting confirmation. At the limit, remaining jobs pause until credits are available. Purchases add 100 credits without expiry.

Run node_modules/.bin/tsx scripts/check-billing.mjs with Node 24 for isolated SQLite and signed webhook tests.
