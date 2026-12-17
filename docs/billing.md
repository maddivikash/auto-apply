# Application credits

Before releasing, confirm Turso is configured with TURSO_DATABASE_URL and TURSO_AUTH_TOKEN. Blob alone cannot enforce the queue limit. Check current users for prior purchases and reconcile those separately.

Configure SPRINT_PAY_INR_URL and SPRINT_PAY_USD_URL with fixed one-time Stripe links for ₹250 and $5. Set STRIPE_INR_LINK_ID and STRIPE_USD_LINK_ID to the corresponding plink IDs. Set the success redirect to https://lazyapply.online/sprint/thanks. Use the links from the signed-in app so the signed account reference is included.

Register https://lazyapply.online/api/stripe for checkout.session.completed and checkout.session.async_payment_succeeded. Store the live endpoint signing secret in STRIPE_WEBHOOK_SECRET. Changing it invalidates outstanding account references. Checkouts without a valid reference require manual reconciliation. Refunds and disputes require manual adjustment.

The first three application records are free. Each new record counts at queue time including failed attempts and review-first jobs. Existing records count toward the trial. Retrying an existing record is free. Deletion preserves usage. Purchases add 100 credits without expiry.

Run node_modules/.bin/tsx scripts/check-billing.mjs with Node 24 for isolated SQLite and signed webhook tests.
