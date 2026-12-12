# Colosseum promise inventory (provisional, code reading only)

Labels: WL=WORKS-LIKELY, BL=BROKEN-LIKELY, FK=FAKE, MS=MISSING, WC=WRONG-CLAIM

## Part A. Promise table

| # | Promise | Source | Label | Evidence |
|---|---|---|---|---|
| 1 | Price A$99 for 50 reports (credit pack) | lib/demo-data.ts:116; marketing-site.tsx:355,586; README (stack/billing); SETUP.md:65; TESTING.md:104; auth-form.tsx:123; colosseum-app.tsx:395,450; onboarding.tsx:53 | WC | Ruling (b): must be A$660 standalone / A$440 RestoreAssist incl. first finalised report plus five revisions. Charged for real via lib/server/billing.ts:14 (priceCents = 99*100). |
| 2 | Top-ups 10 for A$25, 25 for A$55 (marked "proposed") | lib/demo-data.ts:117-120; marketing-site.tsx:356; colosseum-app.tsx:452 | WC | Credit-pack pricing and "proposed" prices forbidden by ruling (b). Also sold via billing.ts:15. |
| 3 | A$660 / A$440 RestoreAssist price | n/a | MS | grep finds no 660 or 440 anywhere; no RestoreAssist-customer concept in schema or catalogue. |
| 4 | First finalised report plus five revisions | n/a | MS | No revision/versioning code. report-document.tsx:60 hard-codes revision 'A' or '0'. reports/export/route.ts:20-30 records exports only. |
| 5 | "$99 / 50 pack comes from the client"; add-ons A$49, A$12/mo, A$79, A$19/mo (proposed) | demo-data.ts:115,121-126; marketing-site.tsx:319-348; colosseum-app.tsx:453 | WC | Proposed placeholder prices sold live via billing.ts:16 and checkout/route.ts:36-41. |
| 6 | "Pay once. No subscription." / "No subscription" | marketing-site.tsx:355,443,586; auth-form.tsx:123 | WC | Self-contradicts: seat and priority add-ons are monthly (billing.ts:16 recurring). Also tied to credit-pack model. |
| 7 | "A credit is used only when an export completes" | marketing-site.tsx:355,378,442; colosseum-app.tsx:450,461 | BL | Credit decremented in /api/reports/export (route.ts:22) before window.print (colosseum-app.tsx:387,604-611). Cancelling print still burns the credit. |
| 8 | Professional export (no watermark) needs every section reviewed | colosseum-app.tsx:387,394; marketing-site.tsx:168 | BL | Only enforced in browser (colosseum-app.tsx:387). reports/export/route.ts:13-31 does no review check. |
| 9 | Free watermarked drafts, unlimited | marketing-site.tsx:354,362,586 | WL | export route mode 'free' (route.ts:26-28) no credit; watermark in report-document.tsx:79,83. |
| 10 | Pay by card via Stripe Checkout, AUD | marketing-site.tsx:369; colosseum-app.tsx:447 | WL | checkout/route.ts:30-50 currency 'aud'; needs STRIPE_SECRET_KEY. |
| 11 | "Prices include GST where it applies" | colosseum-app.tsx:447 | BL | checkout/route.ts:30-50 sets no tax (no automatic_tax, no tax_behavior). Not shown to be applied. |
| 12 | Credits land the moment you buy / appear straight away | marketing-site.tsx:375,428 | WL | confirm/route.ts:17-19 and webhook both call fulfilCheckout (billing.ts:32). |
| 13 | A receipt by email | marketing-site.tsx:428 | MS | No receipt email in code. Only sendEmail caller is forgot-password/route.ts:31. Stripe receipts depend on Stripe dashboard settings (checkout does not set receipt_email). |
| 14 | Receipts & subscriptions via Stripe portal | colosseum-app.tsx:447,629; README | WL | portal/route.ts:14. Needs portal enabled in Stripe. |
| 15 | Refund handling takes back unspent credits | README (Accounts and billing); SETUP.md:72-74 | WL | billing.ts:62-90 charge.refunded; partial refunds ignored (billing.ts:67-70), as stated. |
| 16 | Stripe retried webhook never applied twice | README; SETUP.md:68-70 | WL | webhook/route.ts:30 event-id dedupe plus status-claim updateMany (billing.ts:41,74). |
| 17 | Credit ledger and export history on Billing | README; colosseum-app.tsx:454 | WL | workspace.ts:9-21 billingState. |
| 18 | Email support | marketing-site.tsx:355,362,379 | MS | No support channel, address or code anywhere. |
| 19 | Priority support, next-business-day (AEST) replies | demo-data.ts:125; marketing-site.tsx:319 | MS | Add-on only sets a flag (billing.ts:49); no support system. |
| 20 | Assisted first job (60-minute call) | demo-data.ts:124; marketing-site.tsx:376 | MS | Flag only; no scheduling or booking. |
| 21 | Extra team seat; seats share jobs and credits; "Can my team use it? Yes" | demo-data.ts:123; marketing-site.tsx:445,379; colosseum-app.tsx:162 | MS | No invite/second-user route. register creates org plus one user (register/route.ts:30-35). UI says "More workspaces arrive with team accounts" (colosseum-app.tsx:162). |
| 22 | Branding add-on: your logo, org name and colours | demo-data.ts:122 | WC | Only org name initial is used (colosseum-app.tsx:403; report-document.tsx:87). No logo upload, no colour setting. |
| 23 | Check-in after your first five reports | marketing-site.tsx:379 | MS | No code or process. |
| 24 | Free to start, no card until you buy | marketing-site.tsx:521 | WL | register route has no billing. |
| 25 | Account sign-up, sign-in, sign-out everywhere | README; marketing-site.tsx:498 | WL | register/login/logout routes; tokenVersion bump logout/route.ts:16. |
| 26 | Password reset by email (Resend), single-use, 1h | README; TESTING.md:73-75 | WL | forgot-password/route.ts, reset-password/route.ts:43. Needs RESEND_API_KEY and verified EMAIL_FROM domain. |
| 27 | Account deletion | README | WL | account/route.ts:51-70. |
| 28 | Sample job added to every new workspace | marketing-site.tsx:506; README | WL | register/route.ts:33 seedSample. |
| 29 | Evidence upload; PDFs and photos; renamed .txt posing as .pdf rejected | README; TESTING.md:86 | WL | files/route.ts:35, sniff.ts:23-30. |
| 30 | FAQ: PDF, Word, Excel or CSV, JPG or PNG accepted | marketing-site.tsx:440 | BL | files/route.ts:29-35 trusts browser MIME. CSV on Windows is often reported as application/vnd.ms-excel; sniff.ts:28 then requires OLE bytes, so a real CSV is rejected 415. |
| 31 | Records sorted by type and review state | marketing-site.tsx:376 | BL | Upload classifies only Photographs / Moisture readings / Other records (colosseum-app.tsx:594). Leak reports, lab results etc. all land in Other. |
| 32 | Timeline places records by the date in the record itself; undated stay undated | marketing-site.tsx:175,203,441; colosseum-app.tsx:283,286 | WC | Uploads get date=todayStamp() (colosseum-app.tsx:594), the upload date. RecordModal (colosseum-app.tsx:478-488) has no date edit. buildEvents text admits "upload date is shown" (271). |
| 33 | Before/during/after sampling chart; each point links to its worksheet | README (Job workspace); marketing-site.tsx:204,637 | FK | Chart and report table read hard-coded samplingSeries (demo-data.ts:108-112) shown only if sample DOC-019/020/021 exist (colosseum-app.tsx:280). No way to enter sampling data for a real job. |
| 34 | Report section 6 Sampling results | report-document.tsx:192-200 | FK | Same hard-coded fictional counts (demo-data.ts:108). |
| 35 | Findings with support, conflict, gap, question, holder | README; colosseum-app.tsx:293-310 | WL | Manual entry, synced via workspace/sync/route.ts:52-55. |
| 36 | Findings status "Verified against source" | demo-data.ts:65; colosseum-app.tsx:325 | WC | Reads as a verification claim; set only by the user dropdown (colosseum-app.tsx:326), nothing verifies. Wording close to ruling (a)/(c). |
| 37 | Gaps listed with neutral question and holder; mark as requested | marketing-site.tsx:150-157; colosseum-app.tsx:328 | WL | requested[] synced in settings (sync/route.ts:25). |
| 38 | "Draft with AI": every line cites its record | marketing-site.tsx:65; report-document.tsx:148; colosseum-app.tsx:414 | BL | sanitiseDraft (report-draft.ts:66-75) only strips unknown ids; observations with zero refs are kept (line 72 filters on text only). Model sees metadata and <=600-char excerpt only (report-draft.ts:33); uploaded files have no excerpt. |
| 39 | AI never makes health, clearance or compliance calls | colosseum-app.tsx:414; report-draft/route.ts:20 | BL | Prompt-only control, no output filter on executiveSummary (report-draft.ts:71). |
| 40 | AI falls back to template when no key, slow, or down | README; SETUP.md:82-83 | WL | report-draft/route.ts:60,68,90,106. |
| 41 | Model default "gpt-6.2-sol" | env.ts:29; README; SETUP.md:23 | BL | Unverified model name; if it does not exist upstream, every call fails (route.ts:87-91) and silently returns template with a note. Needs runtime proof. |
| 42 | Report builder: numbered, source-referenced document | README (Reports) | WL | report-document.tsx; colosseum-app.tsx:388. |
| 43 | Edits to scope, limitations, notes | colosseum-app.tsx:416,423,424 | BL | Held in React state only (colosseum-app.tsx:335-337); lost on reload and not sent to server or localStorage. Printed issued report depends on them. Footnote at 429 admits this. |
| 44 | Executive summary draft persisted | colosseum-app.tsx:345 | BL | Saved to browser localStorage only; AI drafts saved server-side (route.ts:99) but never reloaded into the UI. |
| 45 | "Print-ready layout"; export professional PDF | README; marketing-site.tsx:168 | WL | Browser print (colosseum-app.tsx:380). No server PDF despite "PDF" labels. |
| 46 | "PROFESSIONAL EVIDENCE REPORT" cover label | colosseum-app.tsx:404 | WC | Ruling (a): "professional" label on report. |
| 47 | "Final report preview ... exactly what your client gets" | colosseum-app.tsx:398-399 | WC | Ruling (a): "final". |
| 48 | "Issued . Revision 0", "Issued to client", "Reviewed . For issue" | report-document.tsx:88,125; colosseum-app.tsx:403; marketing-site.tsx:307 | WC | Frames output as issued/finalised deliverable. |
| 49 | Declaration "I have reviewed ... observations drawn from those records" with signature block | report-document.tsx:230-235 | WC | Sign-off wording; risks implying professional certification (ruling a, c). |
| 50 | "Professional commentary", "Professional export", "professional PDF/reports" | colosseum-app.tsx:392,424; marketing-site.tsx:303,355; auth-form.tsx:123; demo-data.ts:116 | WC | Ruling (a). |
| 51 | "A report you can stand behind", "holds up when the claim is reviewed", "lawyer can follow" | marketing-site.tsx:540,223,221,604 | WC | Implies evidentiary or legal standing; ruling (c) and (a). |
| 52 | "Ready for the insurer, the owner or a lawyer"; "Ready for adjusters, owners and lawyers" | marketing-site.tsx:584,590 | WC | Implies final/professional readiness. |
| 53 | "Take it from records to a finished report in about ten minutes" | marketing-site.tsx:512 | WC | Unsupported time claim; "finished report" breaks ruling (a). |
| 54 | "Hours back" calculator; "no verified data yet" | marketing-site.tsx:263-290 | WL | Pure client maths; disclaimer present (281,287). Uses A$99/50 (268) so WC on price. |
| 55 | Fits IICRC workflow; not certified, no compliance check | marketing-site.tsx:439,615 | WL | Negations present; consistent with ruling. |
| 56 | "No automatic research or scientific validation is claimed" | marketing-site.tsx:169; colosseum-app.tsx:393 | WL | Consistent with ruling (c). |
| 57 | Does not decide clearance, health, compliance | marketing-site.tsx:438,638; README:30; colosseum-app.tsx:473 | WL | Negative statements, compliant with ruling (a). |
| 58 | "Automated conclusions: Off" setting | colosseum-app.tsx:473 | FK | Static label; not a real switch. "Require source references: On" also static. |
| 59 | Data stored in private workspace, only your team can open | marketing-site.tsx:444,639 | WL | All routes org-scoped (see Part B5). "Hosting location and retention" unspecified. |
| 60 | "Real Colosseum screen" / "not a mock-up" | marketing-site.tsx:98,195 | FK | Tour demos run on fictional data; screenshots are static webp in public/screens (not verified to exist). |
| 61 | Live demo runs in browser (localStorage) with simulated checkout | README (No-account demo); colosseum-app.tsx:27,456-463 | WL | useStore localStorage; CheckoutModal simulated. Demo credits are fake by design. |
| 62 | Demo checkout "Your branding" etc. simulate purchase | colosseum-app.tsx:641-646 | FK | Client-only credit grant, clearly labelled demo. |
| 63 | Each dashboard page has its own URL | README; TESTING.md:79-81 | WL | lib/routes.ts:18-38; colosseum-app.tsx:563-577. |
| 64 | Old /app links redirect to /dashboard | SETUP.md:96; TESTING.md:67 | WL | next.config.mjs:29-30 permanent redirect. app/app/page.tsx:7 is dead code shadowed by redirect. |
| 65 | Safe post-login redirect | lib/routes.ts:41-44 | WL | Allow-list on /dashboard prefix, blocks //, backslash. |
| 66 | /dashboard protected | README; proxy.ts:8 | WL | JWT signature only; API checks DB. |
| 67 | Upload max 10 MB, "up to 10 MB each" | colosseum-app.tsx:259; env.ts:40 | BL | UI hard-codes 10 MB text; real limit is UPLOAD_MAX_MB (1-50). Files stored in Postgres bytea; Vercel body limit (about 4.5 MB serverless) not addressed. |
| 68 | Files stored in Postgres (pilot) | README; SETUP.md:147 | WL | schema.prisma:120 Record.fileData. |
| 69 | Rate limiting on login, register, password change, checkout, uploads, AI | README | BL | http.ts:67-80 in-memory Map per instance; ineffective on serverless/multi-instance (README admits). |
| 70 | Audit log never stores passwords/card details | README; SETUP.md:130-134 | WL | audit('auth.login_failed') stores email (login/route.ts:22). Not a secret. |
| 71 | Security headers, no-store on API | README; SETUP.md:141-144 | WL | next.config.mjs:5-37. |
| 72 | /api/health | README | WL | health/route.ts:11-29. Public, exposes feature flags and stripeMode (env.ts:68-77). |
| 73 | Env validated at startup, clear list | README | WL | instrumentation.ts:3-5; env.ts:60-66. |
| 74 | Structured JSON logs with redaction | README | WL (unverified) | lib/server/log.ts not read. Not verified. |
| 75 | npm run db:seed refuses production; demo login 5 credits | README; TESTING.md:28,91 | WL | prisma/seed.ts:14,10,22. |
| 76 | Smoke test "creates account ... runs through ... Stripe and OpenAI checks SKIP" | README; TESTING.md:38-44 | WL | See B6. Note OpenAI is never skipped explicitly; it checks template or AI draft either way (smoke-test.mjs:108). |
| 77 | Smoke test covers "every main route" | TESTING.md:40 | WC | Does not hit /api/billing/confirm, /api/billing/portal, refunds, checkout fulfilment, reset-password success path, files cross-tenant access. |
| 78 | Onboarding takes about 3 minutes; changeable in Settings | onboarding.tsx:26 | WL | OnboardingFlow; settings synced (sync/route.ts:57-66). |
| 79 | Onboarding: "Files stay in your browser in this demo" | onboarding.tsx:65 | BL | Shown also to signed-in users (live mode uploads to server, colosseum-app.tsx:598-602). Wrong for live. |
| 80 | Onboarding report preview "Riverside Apartments . CL-2025-041" | onboarding.tsx:55 | FK | Hard-coded sample. |
| 81 | Hero stats "9 records, 8 events, 4 findings, 4 gaps" | marketing-site.tsx:77 | FK | Hard-coded numbers in static hero mock. |
| 82 | Hero chips "Gap found / Finding verified F-01" | marketing-site.tsx:65-67 | FK | Static animation. |
| 83 | Visualise: "Records reviewed 18, Findings 6, Open gaps 3" | marketing-site.tsx:312 | FK | Hard-coded placeholder numbers on mock cover. |
| 84 | Getting-started checklist inside workspace | marketing-site.tsx:428; colosseum-app.tsx:651-659 | WL | GettingStarted component. |
| 85 | Add-ons "You can add them later from Billing" | marketing-site.tsx:328 | WL | colosseum-app.tsx:453 buys via checkout; webhook sets org.addons (billing.ts:49). |
| 86 | Monthly add-on cancellation switches off | README; billing.ts:92-99 | WL | customer.subscription.deleted handled. |
| 87 | "Built for Australian restorers"; AEST support hours | marketing-site.tsx:379; layout.tsx:19 | WL (copy) | Copy only; support hours unbacked (see 18). |
| 88 | Copyright "(c) 2026 Colosseum"; license TBD | marketing-site.tsx:554; README | WL (copy) | n/a |
| 89 | Evidence organisation, not professional determination (footer) | marketing-site.tsx:555 | WL | Consistent with ruling (a). |
| 90 | No hygienist sign-off / validated science claim anywhere | rulings (c) | WL | grep for hygienist: not found in files read. Closest: "stand behind" (51). |

## Part B. Lists

### B1. AI call sites
- Provider: OpenAI-compatible Responses API. File app/api/report-draft/route.ts:75 (`POST ${OPENAI_BASE_URL}/responses`), model at :72 (`config.OPENAI_MODEL`), auth header :77, timeout :85, store:false :83, strict json_schema :82.
- Env (lib/server/env.ts): OPENAI_API_KEY :28, OPENAI_MODEL :29 default `gpt-6.2-sol`, OPENAI_BASE_URL :30 default https://api.openai.com/v1, OPENAI_TIMEOUT_MS :31, AI_DRAFTS_PER_HOUR :32, DEMO_AI_DRAFTS_PER_HOUR :33.
- Client caller: components/colosseum-app.tsx:346-357 (draftWithAi).
- No other AI call site found (grep openai/anthropic/gemini over *.ts/tsx/mjs). Marketing mentions only.
- Unauthenticated callers allowed (route.ts:63): demo limited per IP (:66), x-forwarded-for spoofable (http.ts:82). Client-supplied job/records go to the model unchecked against the DB.

### B2. Email send sites
- Only one caller: app/api/auth/forgot-password/route.ts:31 -> lib/server/email.ts:7 sendEmail.
- Provider: Resend, POST https://api.resend.com/emails (email.ts:14-19). Env: RESEND_API_KEY (env.ts:36), EMAIL_FROM (env.ts:37, default `Colosseum <onboarding@resend.dev>`).
- Without key: production logs a warning only (email.ts:10), dev prints link. Route still answers "link is on its way" (forgot-password/route.ts:36) while sending nothing.
- No receipt, welcome, support or notification email found.

### B3. Evidence file storage
- Table `Record` (schema.prisma:104-125), column `fileData Bytes?` (:120), plus `mime` (:118), `fileSize`, `name`. Written at app/api/files/route.ts:41-46 (upsert), read at app/api/files/[ref]/route.ts:10-11. Metadata-only sync at workspace/sync/route.ts:49-50 (never touches fileData). Excluded from list reads via `omit: { fileData: true }` (workspace.ts:28).
- Unique key (organisationId, ref). Cascade delete with Job/Organisation.
- Demo mode: browser object URLs, not persisted (colosseum-app.tsx:46,594).

### B4. Stripe calls and webhook
Calls:
- customers.create: app/api/billing/checkout/route.ts:24
- checkout.sessions.create: checkout/route.ts:30 (mode payment or subscription, price_data inline, aud)
- checkout.sessions.retrieve: app/api/billing/confirm/route.ts:18
- billingPortal.sessions.create: app/api/billing/portal/route.ts:14
- webhooks.constructEvent: app/api/billing/webhook/route.ts:23
- Client init: lib/server/billing.ts:20-25. Env: STRIPE_SECRET_KEY (env.ts:24), STRIPE_WEBHOOK_SECRET (env.ts:25; required in prod with key, env.ts:46).
- No refunds.create, no tax config, no receipt_email.

Webhook events handled (webhook/route.ts:35-55): checkout.session.completed, checkout.session.async_payment_succeeded (fulfilCheckout), checkout.session.expired and async_payment_failed (Payment status cancelled/failed), customer.subscription.deleted (cancelSubscriptionAddon), charge.refunded (refundPayment), invoice.payment_failed (log only). Others ignored.

Idempotency: YES, layered. (1) StripeEvent id lookup before handling (route.ts:30) and insert after (route.ts:58, P2002 swallowed). (2) State claims: fulfilCheckout updateMany where status 'pending' in transaction (billing.ts:41); refundPayment where status 'paid' (billing.ts:74). Gap: dedupe record is written after handling (non-atomic), so concurrent duplicate deliveries rely on layer 2; cancelSubscriptionAddon (billing.ts:92-99) is read-then-write, not transactional but idempotent. Confirm route and webhook race is safe via same claim.
Risks: webhook secret absent returns 503 (route.ts:18); unknown item/session silently ignored and event still marked processed (billing.ts:35-37, route.ts:58).

### B5. Tenant isolation per route (filter = user.organisationId from getSessionUser, auth.ts:46-53)
- /api/auth/register: n/a, creates new org (register/route.ts:31).
- /api/auth/login: by email only (login/route.ts:19); public by design.
- /api/auth/logout: getSessionUser, user.id only (logout/route.ts:16); public-tolerant.
- /api/auth/me: user from session (me/route.ts:9).
- /api/auth/forgot-password: by email, token hash; public by design (forgot-password/route.ts:23).
- /api/auth/reset-password: by token hash (reset-password/route.ts:17); public by design.
- /api/account PATCH/POST/DELETE: user.id and user.organisationId (account/route.ts:26-27,39,56-64). Note PATCH renames org for any member, no owner check (requireOwner exists http.ts:59, unused here).
- /api/account/activity: where organisationId (activity/route.ts:13). Returns ip and user email of org members.
- /api/workspace GET: loadWorkspace, all queries where organisationId (workspace.ts:26-29).
- /api/workspace/ids POST: issues new job, record and finding numbers from this organisation's own counters only; the UPDATE is keyed on the signed-in user's organisationId (lib/server/issue-ids.ts). Runtime-tested in tests/integration/ids.test.mjs (UNI-3904).
- /api/workspace/sync PUT: all deletes/upserts keyed on organisationId (sync/route.ts:41-54, 57). One weakness: a record upsert with `jobRef` for a job in the org is enforced by composite FK (schema.prisma:110), so cross-tenant job ref fails with P2003 (sync/route.ts:69). OK.
- /api/files POST: organisationId in job lookup and record upsert (files/route.ts:37,42-43).
- /api/files/[ref] GET: composite key organisationId_ref (files/[ref]/route.ts:10).
- /api/reports/export POST: job lookup and credit decrement scoped to organisationId (export/route.ts:18,22). reportExport.count organisationId (:26) can race on ref (RPT-nnn) but unique(org,ref) would 409.
- /api/billing GET: billingState(organisationId) (billing/route.ts:10).
- /api/billing/checkout: org from user (checkout/route.ts:18); Payment row stamped with org (:51).
- /api/billing/confirm: payment.organisationId !== user.organisationId -> 404 (confirm/route.ts:16).
- /api/billing/portal: org from user (portal/route.ts:12).
- /api/billing/webhook: no user; org resolved from Payment row by stripeSessionId / paymentIntent / subscription (billing.ts:34,65,93). Public, signature-verified.
- /api/report-draft POST: NO tenant filter and not auth-required; operates only on client-posted body (route.ts:57,63). Saves ReportDraft with user.organisationId when signed in (:99) but trusts body.job.id as jobRef without verifying the job belongs to the org.
- /api/health GET: public, no data filter; exposes config/feature flags (health/route.ts:27).
- Routes reading/writing without the org filter: report-draft (above), health, auth/* (by design), webhook (by design). No cross-tenant read or write found in data routes.

### B6. scripts/smoke-test.mjs
- Env/args: base URL from argv[2] or SMOKE_URL, default http://localhost:3000 (line 12). Loads .env via dotenv/config (line 9). Needs a running server and real Postgres. Optional: STRIPE_WEBHOOK_SECRET (line 121); Stripe features come from /api/health `features` (line 47). Needs `stripe` and `dotenv` packages. Registration limited 10/hour/IP.
- Exercises (in order): health and headers (46-48); signed-out 401 shape (52); /dashboard redirect to login (54); /app 308 to /dashboard (56); register weak/common/ok/duplicate (60-69); cross-site block on /api/account (74); /api/auth/me (78); workspace load (80); profile PATCH (84); workspace sync settings (86); PDF upload, download own file, fake PDF rejected (93-100); export professional 402 without credits, free export (104-106); report-draft template or AI (107-108); /api/billing, unknown checkout item 404, real Stripe checkout link if payments on (112-118); webhook bad signature, and with secret a signed `customer.created` event accepted plus duplicate skipped (122-130); activity log actions (135-136); password wrong/change, logout, old password refused, new works (139-149); forgot-password unknown/real email, bad reset token (153-158); account delete and post-delete 401 (162-165).
- NOT covered: checkout fulfilment, confirm route, refund path, subscription cancel, portal, successful reset-password, cross-tenant access (no second account), CSV/DOCX uploads, AI output quality, email delivery (Resend), professional export with credits, sync of real edits.
- Gotchas: webhook dedupe test uses `customer.created`, an ignored event type, so it proves event-id dedupe but not fulfilment idempotency. Smoke test in default dev needs RESEND unset (link just logged).

## Part C. Counts
90 rows: WORKS-LIKELY 44, BROKEN-LIKELY 13, FAKE 9, MISSING 8, WRONG-CLAIM 16.
Not read: lib/server/log.ts, lib/server/audit.ts, lib/session-token.ts, prisma/migrations, components/account-security.tsx, password-reset.tsx.
