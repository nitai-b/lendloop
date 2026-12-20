# LendLoop

A tool-lending board for a neighborhood. Neighbors list tools they own, borrow each other's for a few days, and get reminded when something is due back.

**Stack:** Next.js (App Router) and TypeScript, Clerk for sign-in, Convex for data and permissions, n8n for notifications and reminders.

- [Run it locally](#run-it-locally)
- [Environment variables](#environment-variables)
- [Architecture](#architecture)
- [Security decisions](#security-decisions)
- [Data minimization](#data-minimization)
- [When things fail](#when-things-fail)
- [Production changes](docs/PRODUCTION.md)

## Run it locally

You need Node 24, Docker, a free [Clerk](https://clerk.com) application, and a Discord channel you can add a webhook to. Convex runs on your machine and needs no account.

### 1. The app

```bash
npm install
cp .env.example .env.local      # add your two Clerk API keys
npx convex dev                  # leave this running; it creates a local Convex
```

When Convex asks, choose **Start without an account (run Convex locally)**, then confirm.

In the Clerk dashboard:

1. Activate the [Convex integration](https://dashboard.clerk.com/apps/setup/convex) and copy the **Frontend API URL**.
2. Under **Sessions → Customize session token**, add the claims below next to any that are already there. Convex reads the person's name and email from them.

   ```json
   { "name": "{{user.full_name}}", "email": "{{user.primary_email_address}}" }
   ```

Convex reports a missing variable until you set it. In a second terminal:

```bash
npx convex env set CLERK_JWT_ISSUER_DOMAIN https://your-app-00.clerk.accounts.dev
```

Stop `npx convex dev`, then start Convex and Next.js together:

```bash
npm run dev                     # http://localhost:3000
```

Sign in once, then make yourself an admin:

```bash
npx convex run admin:setRole '{"email":"you@example.com","role":"admin"}'
```

### 2. n8n

```bash
cd n8n
cp .env.example .env            # fill in the two generated values and your Discord webhook URL
docker compose up -d
```

Open http://localhost:5678 and create the owner account, which exists only in this container. Then, with `npm run dev` still running:

```bash
./setup.sh
```

The script creates the two signing secrets, gives them to Convex and n8n, and imports and publishes the three workflows in [n8n/workflows](n8n/workflows). It is safe to run again.

Emails don't leave your machine. They arrive in the Mailpit inbox at http://localhost:8025.

### 3. Try it

You need two people, because you can't borrow your own tool. Sign up the second in a private window as `ben+clerk_test@example.com`; Clerk accepts the code `424242` for test addresses.

List a tool, request it as Ben, then approve it. Each step posts to Discord and appears in the loan's activity. To run the reminders without waiting for 09:00 UTC, open the **daily overdue reminders** workflow in n8n and execute it.

### Checks

```bash
npm run test:once    # permissions, loan rules, signing, outbox, n8n endpoints
npm run typecheck
npm run lint
```

## Environment variables

| Variable | Where it lives | Purpose |
|---|---|---|
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | `.env.local` | Identifies the Clerk app. Public. |
| `CLERK_SECRET_KEY` | `.env.local` | Lets the Next.js server talk to Clerk. **Secret.** |
| `CONVEX_DEPLOYMENT`, `NEXT_PUBLIC_CONVEX_URL`, `NEXT_PUBLIC_CONVEX_SITE_URL` | `.env.local` | Written by `npx convex dev`. |
| `CLERK_JWT_ISSUER_DOMAIN` | Convex | Whose sign-in tokens Convex trusts. |
| `N8N_NOTIFY_WEBHOOK_URL` | Convex, set by `setup.sh` | Where Convex sends events. |
| `CONVEX_TO_N8N_SECRET`, `N8N_TO_CONVEX_SECRET` | `n8n/.env`, Convex and n8n credentials, set by `setup.sh` | One signing key per direction. **Secret.** |
| `DISCORD_WEBHOOK_URL` | `n8n/.env`, then an n8n credential | Anyone holding it can post to the channel. **Secret.** |
| `POSTGRES_PASSWORD` | `n8n/.env` | n8n's own database. **Secret.** |
| `N8N_ENCRYPTION_KEY` | `n8n/.env` | Encrypts n8n's stored credentials. **Secret.** |
| `GENERIC_TIMEZONE` | `n8n/.env` | Time zone for the daily schedule. Keep it on UTC, which Convex uses to decide what is overdue. |

## Architecture

```mermaid
flowchart LR
  B[Browser<br/>Next.js + Clerk] -- "Clerk token" --> F[Convex functions<br/>permissions checked here]
  F --> D[(Convex database)]
  F -- "same transaction" --> O[Outbox]
  O -- "signed webhook" --> W1[n8n: request notification]
  W2[n8n: daily overdue reminders] -- "signed GET: what is overdue?" --> H[Convex HTTP endpoints]
  W1 --> N[Discord and email]
  W2 --> N
  W1 -- "signed write-back" --> H
  W2 -- "signed write-back" --> H
  W3[n8n: error handler] -- "signed write-back" --> H
  W3 --> N
  H --> D
```

The browser talks to Convex directly. Next.js serves the interface and has no API routes. n8n never touches the database; it can call two HTTP endpoints and nothing else.

| Path | What's there |
|---|---|
| `app/`, `components/lendloop/` | Pages and UI |
| `convex/schema.ts` | Tables and indexes |
| `convex/lib/functions.ts` | Builders that authenticate every public function |
| `convex/lib/access.ts` | Who may do what to a listing or loan |
| `convex/tools.ts`, `loans.ts`, `admin.ts`, `users.ts` | What the browser can call |
| `convex/outbox.ts`, `lib/outbox.ts` | Sending events to n8n |
| `convex/http.ts`, `automation.ts` | What n8n can call |
| `convex/lib/hmac.ts` | Request signing |
| `n8n/` | Docker setup, workflows, setup script |

**A loan's life:** `pending` → `approved` → `returned`, or `declined` / `cancelled`. Approving a request declines others that overlap it, in the same transaction, so a tool can't be double-booked. "Overdue" and "available" are worked out from dates rather than stored, so they can't go stale.

## Security decisions

**Permissions are enforced in Convex, not in the UI.** Anyone can call a Convex function from the browser console, so hiding a button protects nothing. Every public function is built with `userQuery`, `adminMutation` and similar, which check the caller first. ESLint rejects the unchecked versions, so the check can't be forgotten.

| Action | Visitor | User | Lender on the loan | Admin |
|---|---|---|---|---|
| See tool names and categories | ✓ | ✓ | ✓ | ✓ |
| See details, request a tool | | ✓ | ✓ | ✓ |
| Edit a listing | | own | own | own |
| Remove a listing | | own | own | any |
| Approve, decline, mark returned | | | ✓ | only as the lender |
| Cancel a pending request | | own | own | own |
| See all loans, set Trusted Lender | | | | ✓ |

Admins moderate, but can't approve a loan of someone else's property. Roles live in Convex and can be changed only from the command line. Admin actions are written to an audit log.

**Requests are signed in both directions.** Each carries a timestamp and an HMAC-SHA256 signature of `timestamp.METHOD.path.body`.

- The receiver checks the signature before parsing the body.
- Requests more than five minutes old are rejected, which limits replay.
- Signing the method and path stops a captured request being reused on another endpoint.
- Each direction has its own secret, so leaking one doesn't allow forging the other.

**Secrets stay out of the repository.** Workflow files refer to credentials by id and name only. Workflows are also blocked from reading the container's environment variables.

**User text is treated as untrusted.** A tool named `@everyone` would otherwise ping the whole Discord server, so `@` and Markdown are neutralized before posting.

## Data minimization

- **Visitors** receive tool names and categories. Owners, descriptions and ids are never sent, not just hidden.
- **Other users** see a first name, never an email address. Only admins see emails.
- **n8n** receives first names, the tool name, dates and the loan's id.
- **Email addresses** go to n8n only for people who opted in. Email is off by default.
- **Failure alerts** name the workflow and step. They leave out error text, which can contain personal data.
- **n8n** deletes its execution history after a week.

The Discord channel is shared, so its members can see who borrowed what. That suits a neighborhood board; somewhere more sensitive, I would send private messages only.

## When things fail

| Failure | What happens |
|---|---|
| n8n is down | Lending still works. The event is saved in the same transaction as the loan change, then retried after 30 s, 2 min, 10 min and 1 h. After five attempts it appears on the Admin page with a **Retry** button. |
| n8n rejects the signature | Marked failed at once, because retrying can't help. |
| The same event arrives twice | n8n skips ids it has seen, and Convex ignores a repeated write-back. |
| Discord or email is down | Three attempts each. One failing doesn't stop the other, and the result is saved on the loan. |
| Reminders run twice in a day | Convex leaves out loans already reminded today. |
| No channel could deliver a reminder | Recorded as failed, and the loan is offered again on the next run. |
| A workflow crashes | The error handler alerts Discord and records it on the Admin page. |

**Known trade-off:** n8n answers Convex before sending the message, so a slow Discord can't cause a duplicate delivery. If n8n is killed in the second between, that message is lost. For a courtesy notification, I preferred a rare miss to a double send.
