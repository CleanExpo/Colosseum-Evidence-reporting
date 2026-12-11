<div align="center">

<img src="public/icon.svg" alt="Colosseum" width="72" height="72" />

# Colosseum

**Evidence reports for mould and indoor-air jobs.**

Colosseum turns a restoration job's records into one evidence report you can explain, line by line. Every finding links back to the source record it came from.

![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)
![React](https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?logo=tailwindcss&logoColor=white)
![Prisma](https://img.shields.io/badge/Prisma-7-2D3748?logo=prisma&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-14+-4169E1?logo=postgresql&logoColor=white)
![Stripe](https://img.shields.io/badge/Stripe-Checkout-635BFF?logo=stripe&logoColor=white)
![Claude](https://img.shields.io/badge/Claude-report_drafts-D97757?logo=anthropic&logoColor=white)
![npm](https://img.shields.io/badge/npm-CB3837?logo=npm&logoColor=white)
![License](https://img.shields.io/badge/license-TBD-lightgrey)

</div>

---

## Why it exists

After a mould or water-damage job, the records are usually all there: lab certificates, moisture surveys, sampling worksheets, photos, work logs. The hard part is pulling them into one report where each statement can be traced back to a document. Colosseum is a workspace for doing exactly that, built for Australian restorers and the people who have to explain a job afterwards.

It organises evidence. It does not make clearance or health determinations, and that setting stays off.

## Screenshots

| Overview | Timeline |
|---|---|
| ![Workspace overview](public/screens/overview.webp) | ![Job timeline](public/screens/timeline.webp) |
| **Findings & analysis** | **Report** |
| ![Findings and analysis](public/screens/findings.webp) | ![Evidence report](public/screens/report.webp) |

## Features

**Job workspace**
- Jobs with client, address, incident date, assignee and status
- Evidence library per job. Upload PDFs and photos; file contents are checked against the claimed type, so a renamed `.txt` posing as a `.pdf` is rejected
- Timeline that places dated records in order and flags undated ones
- Findings with a review status, the records that support them, the records that conflict, the open gap, the question that would close it and who likely holds the answer
- Before, during and after sampling chart, where each point links to its source worksheet
- Every dashboard page has its own URL, so refresh, back/forward and shared links all work

**Reports**
- Report builder that produces a numbered, source-referenced document (executive summary, scope and method, site details, records reviewed, chronology, sampling results, findings and information gaps)
- "Draft with AI" writes the executive summary, key observations and next steps with Claude. Without a key, or if the AI provider is slow, down or out of credits, it falls back to a plain template draft built from the job data
- Free draft exports, or professional exports that spend one report credit
- Print-ready layout through the browser

**Accounts and billing**
- Email and password sign-up, sign-in, sign out everywhere, password change, password reset by email (Mailtrap) and account deletion
- Stripe Checkout for credit packs, with webhook and return-page fulfilment that never double-credits a payment
- Full refunds handled automatically: unspent credits from that payment are taken back and monthly add-ons are switched off
- Stripe customer portal for receipts and subscriptions
- Credit ledger and export history on the Billing page

**No-account demo**
- The public site includes a live demo workspace with fictional sample jobs. It runs entirely in the browser (localStorage) with a simulated checkout, so visitors can try the full flow without signing up

**Built for production**
- Every env var validated at startup with one clear list of problems
- Audit log of sign-ins, failed sign-ins, uploads, exports, AI drafts, payments and refunds (never passwords or card details)
- Consistent JSON errors with an `x-request-id` that matches the server logs
- Structured JSON logs in production with automatic redaction of secret-looking keys
- Security headers (HSTS, X-Frame-Options, nosniff, Referrer-Policy, Permissions-Policy, COOP) and `no-store` on API responses
- Rate limiting on login, registration, password change, checkout, uploads and AI drafts
- `/api/health` endpoint for uptime monitors

## Tech stack

| Area | Tools |
|---|---|
| Framework | Next.js 16 (App Router), React 19, TypeScript |
| Styling | Tailwind CSS 4, Base UI, lucide-react |
| Database | PostgreSQL with Prisma 7 (`@prisma/adapter-pg`) |
| Auth | Signed JWT sessions with `jose`, bcrypt password hashing, Zod validation |
| Payments | Stripe Checkout, webhooks and customer portal |
| AI | Claude via the Anthropic Messages API (default); OpenAI Responses API only with `AI_PROVIDER=openai` |
| Email | Mailtrap (Email Sending API) |
| Analytics | Vercel Analytics (production only) |

## How it fits together

```
colosseum/
├── app/
│   ├── page.tsx, layout.tsx    Public marketing site + live demo
│   ├── login, register, forgot-password, reset-password
│   ├── dashboard/[[...slug]]/  Signed-in workspace (one route, many views)
│   └── api/
│       ├── auth/               register, login, logout, me, forgot/reset password
│       ├── account/            profile, password change, delete, activity log
│       ├── workspace/          load and sync jobs, records, findings, settings
│       ├── files/              evidence upload and download
│       ├── report-draft/       AI or template report narrative
│       ├── reports/export/     record exports and spend credits
│       ├── billing/            checkout, confirm, webhook, portal, ledger
│       └── health/             config and database check
├── components/                 App shell, marketing site, report document, auth forms
├── lib/
│   ├── server/                 env validation, auth, billing, audit, logging, email, file sniffing
│   ├── report-draft.ts         Draft types and the template fallback
│   ├── routes.ts               Dashboard URL <-> view mapping
│   └── demo-data.ts            Fictional sample jobs and pricing
├── prisma/                     Schema, migrations and seed script
├── scripts/smoke-test.mjs      End-to-end API smoke test
└── proxy.ts                    Protects /dashboard
```

A few design choices worth knowing:

- **Sessions** are a signed JWT in an http-only, SameSite=Lax cookie. Every API route also checks the user against the database, so "sign out everywhere", password changes and deleted accounts end old sessions straight away.
- **Prices** live in `lib/demo-data.ts` and are created inline on each Checkout Session, so nothing needs setting up in the Stripe dashboard.
- **Files** are stored in Postgres, which is fine for a pilot. Move them to S3 or R2 before heavy use.
- **Rate limits** are in memory per server. Swap in Redis (for example Upstash) if you run several instances.

## Getting started

### Requirements

- Node.js 20+
- npm
- PostgreSQL 14+

### 1. Install

```bash
git clone <your-repo-url> colosseum
cd colosseum
npm install          # also generates the Prisma client
cp .env.example .env
```

### 2. Start a database

Any Postgres 14+ works. With Docker:

```bash
docker run --name colosseum-db -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=colosseum -p 5432:5432 -d postgres:16
```

### 3. Configure `.env`

Only two values are required to run locally. Everything else is optional and the app tells you what's missing.

| Variable | Required | Default | What it's for |
|---|---|---|---|
| `DATABASE_URL` | yes | | Postgres connection string |
| `JWT_SECRET` | yes | | Signs session cookies. 32+ chars: `openssl rand -base64 48` |
| `SESSION_DAYS` | no | `7` | How long a sign-in lasts (1 to 90) |
| `APP_URL` | prod | request origin | Public URL, must be https in production |
| `STRIPE_SECRET_KEY` | for payments | | `sk_test_...`, `sk_live_...` or a restricted `rk_` key |
| `STRIPE_WEBHOOK_SECRET` | prod, with Stripe | | `whsec_...` signing secret |
| `ANTHROPIC_API_KEY` | for AI drafts | | Claude (`claude-opus-5-5`). Without it, drafts use the template |
| `AI_PROVIDER` | no | `anthropic` | `openai` is an explicit opt-in only |
| `OPENAI_API_KEY` | only with `AI_PROVIDER=openai` | | OpenAI key |
| `OPENAI_MODEL` | no | `gpt-6.2-sol` | OpenAI opt-in model for report drafts |
| `OPENAI_BASE_URL` | no | `https://api.openai.com/v1` | OpenAI opt-in proxy or compatible endpoint |
| `OPENAI_TIMEOUT_MS` | no | `60000` | Falls back to the template after this |
| `AI_DRAFTS_PER_HOUR` | no | `60` | Per workspace |
| `DEMO_AI_DRAFTS_PER_HOUR` | no | `5` | Per IP on the public demo, `0` turns it off |
| `MAILTRAP_API_TOKEN` | for reset emails | | Without it (or without `MAIL_FROM`), reset links print in the dev terminal and production logs a warning |
| `MAIL_FROM` | for reset emails | | Sender on a domain verified in Mailtrap, e.g. `Colosseum <no-reply@yourdomain.com.au>` |
| `MAILTRAP_SANDBOX_ID` | no | | Numeric Mailtrap sandbox (testing inbox) id: mail goes to that inbox, not to people |
| `MAILTRAP_API_BASE` | no | | Override the API host (EU region, or a fake server in tests). https only in production |
| `UPLOAD_MAX_MB` | no | `10` | Largest evidence file (1 to 50) |
| `LOG_LEVEL` | no | `info` | `debug`, `info`, `warn` or `error` |

`.env` is git-ignored. Never commit it.

### 4. Set up the database

```bash
npm run db:deploy        # apply migrations
npm run db:seed          # optional demo login: demo@colosseum.local / colosseum-demo-2026
```

### 5. Run it

```bash
npm run dev              # http://localhost:3000
```

| Path | What's there |
|---|---|
| `/` | Public site and the no-account demo |
| `/register` | Create an account (a sample job is added to every new workspace) |
| `/login` | Sign in |
| `/dashboard` | The signed-in workspace: `/jobs`, `/reports`, `/billing`, `/settings`, and per job `/jobs/<ref>/evidence`, `timeline`, `findings`, `report` |

If the server prints `Invalid server configuration`, it lists exactly which `.env` values to fix.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Start the dev server |
| `npm run build` | Generate the Prisma client and build for production |
| `npm run start` | Run the production build |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run check` | Typecheck and build in one go |
| `npm run test:api` | Run the API smoke test against a running server |
| `npm run db:migrate` | Apply migrations in dev and create new ones |
| `npm run db:deploy` | Apply pending migrations (production / CI) |
| `npm run db:seed` | Create the demo workspace (refuses to run in production) |
| `npm run db:studio` | Browse the database |
| `npm run db:reset` | Wipe the local database and re-run migrations |
| `npm run db:generate` | Regenerate the Prisma client |

## Testing

With `npm run dev` running, in a second terminal:

```bash
npm run test:api                              # local
npm run test:api -- https://your-staging-url     # any other server
```

The smoke test creates a throwaway account, runs through health, registration, login, uploads, exports, AI drafts, billing, the webhook, the activity log, password change, logout and account deletion, then cleans up. You should see `All passed`. Stripe and AI draft checks show `SKIP` until those keys are set.

Before any deploy:

```bash
npm run typecheck && npm run build
```

### Stripe in test mode

```bash
stripe listen --forward-to localhost:3000/api/billing/webhook
```

Copy the `whsec_...` it prints into `STRIPE_WEBHOOK_SECRET`, restart `npm run dev`. The Billing page shows "Not yet open" (UNI-3892), so drive fulfilment with `stripe trigger` or the integration tests.

The full manual checklist (sign-up, password reset, uploads, exports, payments, refunds) is in [TESTING.md](TESTING.md). Deeper setup notes are in [SETUP.md](SETUP.md).

## API

Every error uses the same shape, and every response carries an `x-request-id` header that also appears in the logs:

```json
{ "error": "Please sign in", "code": "unauthenticated", "requestId": "4e5d754e-..." }
```

| Route | Method | What it does |
|---|---|---|
| `/api/health` | GET | Config and database check |
| `/api/auth/register` | POST | Create user and organisation, start session |
| `/api/auth/login` | POST | Sign in |
| `/api/auth/logout` | POST | Sign out, `{ everywhere: true }` ends all sessions |
| `/api/auth/me` | GET | Current user |
| `/api/auth/forgot-password` | POST | Email a one-time reset link |
| `/api/auth/reset-password` | GET / POST | Check a reset link, set the new password |
| `/api/account` | PATCH / POST / DELETE | Update profile, change password, close account |
| `/api/account/activity` | GET | Recent audit events |
| `/api/workspace` | GET | Everything the workspace needs |
| `/api/workspace/sync` | PUT | Save changed jobs, records, findings and settings |
| `/api/files` | POST | Upload an evidence file |
| `/api/files/[ref]` | GET | Download a file (own organisation only) |
| `/api/reports/export` | POST | Record an export, professional spends 1 credit |
| `/api/report-draft` | POST | AI or template report narrative |
| `/api/billing` | GET | Credits, ledger, exports, add-ons |
| `/api/billing/checkout` | POST | Start Stripe Checkout |
| `/api/billing/confirm` | GET | Fulfil on return from Stripe |
| `/api/billing/webhook` | POST | Stripe webhook |
| `/api/billing/portal` | POST | Stripe customer portal |

## Deployment

The app is a standard Next.js server and runs well on Vercel. Any Node host works too.

1. Create a hosted Postgres database (Neon, Supabase, Railway or RDS). Add `?sslmode=require` to the URL for most providers.
2. Set the environment variables from the table above. In production `APP_URL` must be https, and `STRIPE_WEBHOOK_SECRET` is required when Stripe is on. A bad config stops the server at startup instead of failing later.
3. Run `npm run db:deploy` against the production database.
4. Build with `npm run build` and start with `npm run start` (Vercel does both for you).
5. In Stripe, add a webhook to `https://your-domain/api/billing/webhook` with these events:
   `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`, `customer.subscription.deleted`, `charge.refunded`, `invoice.payment_failed`.
   Turn on the customer portal for the "Receipts & subscriptions" button.
6. Verify your sending domain in Mailtrap and set `MAILTRAP_API_TOKEN` and `MAIL_FROM`.
7. Point an uptime monitor at `/api/health`.

Behind a proxy, make sure it sets `x-forwarded-for` and forwards https so cookies stay Secure.

## License

License to be decided. Until one is added, all rights are reserved by the author.
