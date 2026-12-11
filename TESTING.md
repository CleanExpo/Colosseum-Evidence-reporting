# Testing Colosseum

Three levels, quickest first. Do them in order the first time.

## 0. One-time setup

You need Node 20+, npm run and PostgreSQL running.

```bash
cd ~/Downloads/colosseum
npm install
```

Postgres, if you don't have it yet (pick one):
```bash
brew install postgresql@16 && brew services start postgresql@16 && createdb colosseum
# or with Docker:
docker run --name colosseum-db -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=colosseum -p 5432:5432 -d postgres:16
```

Open `.env` and check `DATABASE_URL` matches your Postgres:
- Homebrew: `postgresql://YOUR_MAC_USERNAME@localhost:5432/colosseum`
- Docker: `postgresql://postgres:postgres@localhost:5432/colosseum` (already the default)

Then create the tables and a demo login:
```bash
npm run db:deploy
npm run db:seed        # demo@colosseum.local / colosseum-demo-2026
npm run dev            # http://localhost:3000
```

If the server prints "Invalid server configuration", it lists exactly which `.env` values to fix.

## 1. Automated smoke test (2 minutes)

With `npm run dev` running, open a second terminal:
```bash
npm run test:api
```
It creates a throwaway account, runs through every main route (health, register, login, uploads,
exports, AI draft, billing, webhook, activity log, password change, logout, account delete) and
deletes the account at the end. You should see `All passed`.

- Stripe and OpenAI checks show `SKIP` until you add those keys. That's fine.
- Registration is limited to 10 per hour per IP, so don't run it more than a few times an hour.
- Against another server: `npm run test:api -- https://your-staging-url`

Also worth running before any deploy:
```bash
npm run typecheck
npm run build
```

## 2. Manual check in the browser (10 minutes)

Go to http://localhost:3000 and tick these off.

**Sign up and sign in**
- [ ] `/register`, press Create account with everything empty → red fields and an error toast
- [ ] Password `password123` → "Choose a stronger password" toast
- [ ] Real details → "Account created" toast, lands on `/dashboard` with a welcome toast
- [ ] Register again with the same email → "That email is already registered"
- [ ] Settings → Sign out → `/login` with "You're signed out"
- [ ] Wrong password → "Email or password is incorrect"
- [ ] Signed out, open `http://localhost:3000/dashboard/reports` → sent to login, then back to Reports after signing in
- [ ] Signed in, open `/login` → sent to `/dashboard`
- [ ] Open `/app` → redirected to `/dashboard`

**Password and account (Settings page)**
- [ ] Change password with the wrong current password → "Current password is wrong", you stay signed in
- [ ] Change it properly → "Password changed"
- [ ] Recent activity lists your sign-ins, uploads and exports, newest first
- [ ] Sign out → Forgot password? → enter your email → "Check your email"
- [ ] Without `MAILTRAP_API_TOKEN`, the reset link is printed in the `npm run dev` terminal. Open it, set a new password → signed in on `/dashboard`
- [ ] Open the same link again → "This link doesn't work any more"
- [ ] Close account (type DELETE) on a test account → back on the home page, and you can't sign in with it any more

**Dashboard**
- [ ] Click each sidebar item. The URL changes (`/dashboard/jobs`, `/dashboard/billing`, `/dashboard/jobs/<ref>/timeline` ...)
- [ ] Refresh on any page → you stay on that page
- [ ] Browser back and forward buttons move between pages
- [ ] Breadcrumbs at the top are clickable

**Data saves**
- [ ] Create a job, upload a PDF or photo to it, refresh → still there
- [ ] Rename a `.txt` file to `.pdf` and upload → rejected
- [ ] Report builder → Export free draft → toast, and it shows in Reports
- [ ] Professional export with 0 credits → "No report credits left" and you're taken to Billing

**Demo account**
- [ ] Sign in with `demo@colosseum.local` / `colosseum-demo-2026` → 5 credits, so a professional export works and the balance drops to 4

## 3. Payments with Stripe (test mode, no real money)

1. Get test keys from https://dashboard.stripe.com/test/apikeys and put the secret key in `.env` as `STRIPE_SECRET_KEY`.
2. Install the Stripe CLI and forward webhooks:
   ```bash
   brew install stripe/stripe-cli/stripe
   stripe login
   stripe listen --forward-to localhost:3000/api/billing/webhook
   ```
   Copy the `whsec_...` it prints into `.env` as `STRIPE_WEBHOOK_SECRET`, then restart `npm run dev`.
3. Run `npm run test:api` again. The Stripe checks now run instead of `SKIP`.
4. In the app: Billing & usage shows "Not yet open" and a disabled button (UNI-3892). Fulfilment is covered by `tests/integration/billing-webhook.test.mjs`.
   - [ ] Back on `/dashboard/billing` with "Payment received", balance shows 50
   - [ ] The `stripe listen` terminal shows `checkout.session.completed` with `[200]`
5. Cancel on the Stripe page instead → "Checkout cancelled. Nothing was charged."
6. Refund: in the Stripe dashboard open the payment → Refund in full.
   - [ ] Refresh Billing: unused credits from that purchase are removed and a refund line appears
7. Declined card test: `4000 0000 0000 0002`.

## 4. AI report drafts

Put your key in `.env` as `ANTHROPIC_API_KEY` and restart. In Report builder press Draft with AI.
Without a key, or if Claude fails, is out of credits or is slow, you still get a template draft and a note saying why.

## 5. Password reset emails

1. Sign up at https://mailtrap.io and create an API token. Put it in `.env` as `MAILTRAP_API_TOKEN`.
2. To test without emailing anyone, create a sandbox (testing inbox) and set `MAILTRAP_SANDBOX_ID` to its number. Mail then lands in that inbox.
3. For real users, add and verify your domain in Mailtrap, then set `MAIL_FROM="Colosseum <no-reply@yourdomain.com.au>"` and leave `MAILTRAP_SANDBOX_ID` empty.
4. `npm run test:unit` and `npm run test:integration` use a fake mail server; they never send real email.

## Handy URLs and tools

| What | Where |
|---|---|
| Health check | http://localhost:3000/api/health (should say `"status":"ok"`) |
| Your activity log (signed in) | http://localhost:3000/api/account/activity |
| Browse the database | `npm run db:studio` (opens a table viewer) |
| Start the database over | `npm run db:reset` then `npm run db:seed` (deletes all local data) |

Every API error looks like `{ "error": "...", "code": "...", "requestId": "..." }`. If something breaks,
search the terminal running `npm run dev` for that `requestId` to see the full error.

## Troubleshooting

| You see | Fix |
|---|---|
| `Invalid server configuration` on start | Fix the `.env` values it lists |
| Health check says `"database":"fail"` | Postgres isn't running, or `DATABASE_URL` is wrong |
| `The table ... does not exist` | Run `npm run db:deploy` |
| `Too many attempts` | Rate limit. Wait, or restart `npm run dev` to clear it |
| Payment worked but no credits | `stripe listen` isn't running, or `STRIPE_WEBHOOK_SECRET` doesn't match what it printed |
| Type errors about `app/app/page` after pulling changes | Delete the `.next` folder and run again |
