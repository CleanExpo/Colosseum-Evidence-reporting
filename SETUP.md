# Colosseum: running it locally

## 1. Install
```bash
npm install          # also generates the Prisma client
cp .env.example .env  # skip if .env already exists, then fill it in
```

## 2. Environment
Every setting is checked when the server starts (`lib/server/env.ts`). If something is missing or
wrong you get one clear list of problems instead of a crash on the first request. In production a
bad config stops the server; in dev it warns and the affected routes answer 503 `misconfigured`.

| Variable | Required | Default | What it's for |
|---|---|---|---|
| `DATABASE_URL` | yes | | Postgres connection string |
| `JWT_SECRET` | yes | | Signs session cookies. 32+ chars: `openssl rand -base64 48` |
| `SESSION_DAYS` | no | 7 | How long a sign-in lasts (1 to 90) |
| `APP_URL` | prod | request origin | Public URL. Must be https in production (localhost is fine) |
| `STRIPE_SECRET_KEY` | for payments | | `sk_test_...` / `sk_live_...` or a restricted `rk_` key |
| `STRIPE_WEBHOOK_SECRET` | prod, with Stripe | | `whsec_...` signing secret |
| `ANTHROPIC_API_KEY` | for AI drafts | | Claude (claude-opus-5-5). Without it drafts use the template |
| `AI_PROVIDER` | no | anthropic | `openai` is an explicit opt-in only |
| `OPENAI_API_KEY` | only with AI_PROVIDER=openai | | OpenAI key |
| `OPENAI_MODEL` | no | gpt-6.2-sol | OpenAI opt-in model for report drafts |
| `OPENAI_BASE_URL` | no | https://api.openai.com/v1 | OpenAI opt-in proxy or compatible endpoint |
| `OPENAI_TIMEOUT_MS` | no | 60000 | Falls back to the template after this |
| `AI_DRAFTS_PER_HOUR` | no | 60 | Per workspace |
| `DEMO_AI_DRAFTS_PER_HOUR` | no | 5 | Per IP on the public demo, 0 turns it off |
| `MAILTRAP_API_TOKEN` | for reset emails | | Without it, reset links are printed in the dev terminal |
| `MAIL_FROM` | for reset emails | | Sender, e.g. Colosseum <no-reply@yourdomain.com.au>. Must be on a domain verified in Mailtrap |
| `MAILTRAP_SANDBOX_ID` | no | | Mailtrap sandbox (testing inbox) id. Set it to test without emailing real people |
| `MAILTRAP_API_BASE` | no | | Override the API host (EU region, or a fake server in tests) |
| `UPLOAD_MAX_MB` | no | 10 | Largest evidence file (1 to 50) |
| `LOG_LEVEL` | no | info | debug, info, warn or error |

`.env` is git-ignored. Never commit it.

## 3. Database (PostgreSQL)
Any Postgres 14+ works. Quick local option with Docker:
```bash
docker run --name colosseum-db -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=colosseum -p 5432:5432 -d postgres:16
```
Then:
```bash
npm run db:migrate       # dev: applies migrations, prompts for new ones
npm run db:deploy        # production / CI: applies pending migrations only
npm run db:seed          # optional: demo workspace, demo@colosseum.local / colosseum-demo-2026
npm run db:studio        # browse data
```
`npm run db:reset` wipes the local database and re-runs everything (dev only).

## 4. Auth
Sessions are a signed JWT in an http-only, SameSite=Lax cookie (`colosseum_session`, Secure in production).
`/dashboard` is protected by `proxy.ts`. Every API route also checks the user against the database,
so "Sign out everywhere", password changes and deleted accounts end old sessions straight away.

- Passwords: bcrypt cost 12, older hashes are upgraded on the next sign-in.
- Common and keyboard-run passwords are refused, and so are passwords containing the email name.
- Login, registration, password change, checkout and uploads are rate limited (in memory, per server).

## 5. Stripe
1. Put your test secret key in `STRIPE_SECRET_KEY`.
2. Forward webhooks while developing:
   ```bash
   stripe listen --forward-to localhost:3000/api/billing/webhook
   ```
   Copy the `whsec_...` it prints into `STRIPE_WEBHOOK_SECRET`.
3. The Buy button is disabled ("Not yet open", UNI-3892). Test fulfilment with `stripe trigger` or the integration tests, not the UI.

Prices come from `lib/demo-data.ts` and are created inline on each Checkout Session, so no
products need to be set up in the Stripe dashboard. Credits are added once per payment, by the
webhook or by the return page, whichever lands first. Each Stripe event id is stored, so a retried
webhook is never applied twice.

Refunds: a full refund in the Stripe dashboard sends `charge.refunded`. The payment is marked
refunded, unspent credits from it are taken back (never below zero, credits already used stay used)
and a monthly add-on is switched off. Partial refunds are left to you in Stripe.

Production webhook events to enable: `checkout.session.completed`,
`checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`,
`checkout.session.expired`, `customer.subscription.deleted`, `charge.refunded`,
`invoice.payment_failed`. Turn on the customer portal in Stripe for the "Receipts & subscriptions" button.

## 6. AI drafting (optional)
`ANTHROPIC_API_KEY` (Claude, on Anthropic API credits) enables "Draft with AI" in the report builder. Without it, a plain template draft is used.
If Claude is slow, down, out of credits or the hourly limit is reached, the user still gets a template draft and a note.

## 7. Run
```bash
npm run dev              # http://localhost:3000
npm run typecheck        # tsc --noEmit
npm run build && npm run start
```
- `/`          public site and the no-account live demo (browser storage only)
- `/register`  create an account (a sample job is added to every new workspace)
- `/login`     sign in
- `/dashboard` the signed-in workspace. Each page has its own URL: `/dashboard/jobs`, `/dashboard/reports`,
  `/dashboard/billing`, `/dashboard/settings`, and per job `/dashboard/jobs/<ref>/evidence`, `timeline`,
  `findings` and `report`. Old `/app` links redirect here.

## API overview
Every error has the same JSON shape, and every response carries an `x-request-id` header that also
appears in the server logs:
```json
{ "error": "Please sign in", "code": "unauthenticated", "requestId": "4e5d754e-..." }
```

| Route | Method | What it does |
|---|---|---|
| /api/health | GET | Config and database check for uptime monitors. No secrets |
| /api/auth/register | POST | Create user + organisation, start session |
| /api/auth/login | POST | Sign in (rate limited) |
| /api/auth/logout | POST | Sign out; `{ everywhere: true }` ends all sessions |
| /api/auth/me | GET | Current user |
| /api/auth/forgot-password | POST | Email a one-time reset link (same answer whether or not the email exists) |
| /api/auth/reset-password | GET / POST | Check a reset link / set the new password and sign in |
| /api/account | PATCH | Update profile |
| /api/account | POST | Change password (signs out other devices) |
| /api/account | DELETE | Close account `{ password, confirm: "DELETE" }`. A sole user takes the workspace with them |
| /api/account/activity | GET | Recent audit events for the workspace (`?limit=` up to 100) |
| /api/workspace | GET | Everything the workspace needs |
| /api/workspace/sync | PUT | Save changed jobs, records, findings and settings |
| /api/files | POST | Upload an evidence file. Contents are checked against the file type |
| /api/files/[ref] | GET | Download a file (own organisation only) |
| /api/reports/export | POST | Record an export; professional spends 1 credit |
| /api/report-draft | POST | AI or template report narrative |
| /api/billing | GET | Credits, ledger, exports, add-ons |
| /api/billing/checkout | POST | Start Stripe Checkout for an item id |
| /api/billing/confirm | GET | Fulfil on return from Stripe |
| /api/billing/webhook | POST | Stripe webhook |
| /api/billing/portal | POST | Stripe customer portal |

## Audit log
Sign-ins (and failed ones), sign-outs, profile and password changes, account deletion, uploads,
exports, AI drafts, checkouts, payments, refunds and cancelled add-ons are written to `AuditEvent`
with the time, user, IP and browser. Useful for support, payment disputes and security questions.
It never stores passwords or card details.

## Logging
Production logs are one JSON object per line (ready for Vercel, Datadog, Better Stack and so on).
Dev logs are plain text. Keys that look like secrets (password, token, key, secret, cookie) are
redacted automatically.

## Security headers
Set in `next.config.mjs`: X-Frame-Options DENY, nosniff, a strict Referrer-Policy, a
Permissions-Policy, Cross-Origin-Opener-Policy, and HSTS in production. API responses are
`no-store`. The `x-powered-by` header is off.

## Notes for production
- Files are stored in Postgres (fine for a pilot). Move `fileData` to S3 or R2 before heavy use.
- Rate limits are in memory per server. Use Redis (e.g. Upstash) if you run several instances.
- Behind a proxy, make sure it sets `x-forwarded-for` and forwards https so cookies stay Secure.
