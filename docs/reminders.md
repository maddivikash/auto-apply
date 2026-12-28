# Reminder emails

Disabled by default. Production uses the existing Turso, Clerk and Resend integrations.
Before enabling, verify the sender domain for reminder@lazyapply.online and configure
CRON_SECRET in Vercel. REMINDERS_ENABLED must equal true in production. The first
authorized enabled run saves admin/reminder-start.json in Turso. Only Clerk accounts
created strictly after that instant qualify. Preserve this record during redeploys.

The daily 04:30 UTC job checks the most recently updated eligible unfinished step
after at least 24 hours. A runner wait also needs 24 hours without a heartbeat.
Application links go to the signed-in user's application. No link submits a form.
The notification address must be verified on the Clerk account. The verified primary
address is used when no preference is set. Users can opt out at /reminders.

The job returns aggregate counts. Check users/{uid}/reminders/ for provider IDs
and delivery attempts. Sent means accepted by Resend. Failed and unresolved reserved
records suppress further reminders for the account pending review against Resend.
Do not clear a reservation without checking delivery. Monitor cron duration as volume
grows. This small-cohort job processes accounts sequentially with a 60-second limit.
Disable REMINDERS_ENABLED to pause without moving the enrollment cutoff.

Run node --import tsx scripts/check-reminders.mts on Node 24 to check without sending.
