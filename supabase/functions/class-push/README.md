# Web Push setup

The browser subscription flow and scheduler delivery are implemented. Finish the one-time project setup before deploying:

1. Generate a VAPID key pair with `deno run -A scripts/generate-web-push-keys.ts`. Keep the complete `vapidKeys` JSON private; only the script's `publicKey` is safe to expose.
2. In Supabase Dashboard → Edge Functions → Secrets, add `WEB_PUSH_VAPID_KEYS` with the complete `vapidKeys` JSON value and `WEB_PUSH_CONTACT` with a reachable contact such as `mailto:you@example.com`.
3. Apply `supabase/migrations/20261227110000_web_push_subscriptions.sql` to the production project.
4. Deploy both Edge Functions: `supabase functions deploy class-push` and `supabase functions deploy class-scheduler`.
5. Build and deploy the Office Web app so `manifest.webmanifest` and `sw.js` are served from the same app path over HTTPS.

On iPhone, open the deployed site in Safari, choose Share → Add to Home Screen, launch the new Home Screen app, sign in, then open the class agent page and tap **ເປີດ Push ເມື່ອປິດເວັບ**. iOS/iPadOS 16.4 or newer is required. Notification permission must be granted from that button tap.

The scheduler sends a push only after a new class report has been inserted into Inbox. Failed push delivery does not fail the Inbox delivery. Expired subscriptions are removed automatically.
