# What I would change for production

## Before launch

1. **Host each part.** Convex Cloud for the backend, Vercel for Next.js, and n8n Cloud or a small server for n8n. Use a Clerk production instance on a real domain.
2. **Put n8n behind HTTPS and lock it down.** Expose only `/webhook/*` publicly. Keep the editor behind a VPN or single sign-on, with two-factor sign-in.
3. **Separate the environments.** Development, staging and production each get their own Clerk instance, Convex deployment, n8n and secrets.
4. **Move secrets to a secrets manager and rotate them.** Signatures already carry a version. I would let the receiver accept the old and new secret together during a rotation, so nothing is dropped.
5. **Use a real email provider** with SPF, DKIM and DMARC, bounce handling and an unsubscribe link.
6. **Limit request rates** for new listings, borrow requests and the HTTP endpoints. Nothing stops a signed-in user from spamming today.
7. **Run the checks in CI**: tests, types, lint, a secret scan and a dependency audit on every pull request.

## Soon after

- **Monitoring.** Send Convex logs to an error tracker. Alert when deliveries fail, and when the daily reminder run *didn't* happen; today only a run that fails raises an alert.
- **Backups.** Scheduled Convex exports and n8n database backups, with a tested restore. Keep `N8N_ENCRYPTION_KEY` separately, because the credentials can't be read without it.
- **Privacy.** Account deletion and data export, and retention limits for old loans and activity.
- **Stronger admin access.** Require two-factor sign-in for admins, and show the audit log in the app.
- **Local time.** Due dates use UTC. A neighborhood should have its own time zone.
- **Scale.** Paginate the lists. The overdue endpoint returns up to 200 loans per call, which is plenty for one neighborhood but not for many.
- **Browser tests** for the main path: list, request, approve, return.

## If this handled health data

The same ideas apply, but stricter:

- Send n8n an opaque id and an event type only, and have messages say "You have an update, sign in to view it".
- Use no shared channels such as Discord.
- Log who *read* a record, not only who changed it.
- Sign data-processing agreements (BAAs under HIPAA) with every vendor that touches the data.
