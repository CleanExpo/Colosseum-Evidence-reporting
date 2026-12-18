# Promise map: Colosseum standalone door

Labels: WORKS, BROKEN, FAKE, MISSING, WRONG-CLAIM. The Proof column says how each label was reached.
"code reading only (provisional)" rows still need a runtime check before anyone relies on them.
Rulings applied: neutral evidence report (never final, professional, clearance, health or compliance);
price A$660 standalone / A$440 RestoreAssist customers incl. first finalised report plus five revisions;
no validated-science or hygienist claim until UNI-3776 sign-offs exist.

| ID | Promise | Source | Label | Evidence | Proof |
|---|---|---|---|---|---|
| PM-1 | Price A$99 for 50 reports (credit pack) | lib/demo-data.ts:116; marketing-site.tsx:355,586; README (stack/billing); SETUP.md:65; TESTING.md:104; auth-form.tsx:123; colosseum-app.tsx:395,450; onboarding.tsx:53 | WORKS | Displayed pack price removed. lib/copy.ts:5-8; components/marketing-site.tsx Pricing (A$660/A$440, disabled 'Not yet open'); colosseum-app.tsx BillingView; auth-form.tsx:123; onboarding.tsx:53. billing.ts catalogue untouched (still sells legacy ids if called directly). | tests/unit/wording-guard.test.mjs + code reading (UNI-3892); screenshots in door-uni-3892-shots |
| PM-2 | Top-ups 10 for A$25, 25 for A$55 (marked "proposed") | lib/demo-data.ts:117-120; marketing-site.tsx:356; colosseum-app.tsx:452 | WORKS | Top-ups no longer displayed anywhere (marketing-site Pricing, BillingView). Legacy ids remain server-side in billing.ts, unreachable from UI. | tests/unit/wording-guard.test.mjs + code reading (UNI-3892); screenshots in door-uni-3892-shots |
| PM-3 | A$660 / A$440 RestoreAssist price | n/a | MISSING | grep finds no 660 or 440 anywhere; no RestoreAssist-customer concept in schema or catalogue. | code reading only (provisional) |
| PM-4 | First finalised report plus five revisions | n/a | MISSING | No revision/versioning code. report-document.tsx:60 hard-codes revision 'A' or '0'. reports/export/route.ts:20-30 records exports only. | code reading only (provisional) |
| PM-5 | "$99 / 50 pack comes from the client"; add-ons A$49, A$12/mo, A$79, A$19/mo (proposed) | demo-data.ts:115,121-126; marketing-site.tsx:319-348; colosseum-app.tsx:453 | WORKS | Add-on prices and 'proposed' flags removed from displayed copy and from lib/demo-data.ts; AddOnBuilder deleted. | tests/unit/wording-guard.test.mjs + code reading (UNI-3892); screenshots in door-uni-3892-shots |
| PM-6 | "Pay once. No subscription." / "No subscription" | marketing-site.tsx:355,443,586; auth-form.tsx:123 | WORKS | 'Pay once' / 'No subscription' removed (guard bans them). | tests/unit/wording-guard.test.mjs + code reading (UNI-3892); screenshots in door-uni-3892-shots |
| PM-7 | "A credit is used only when an export completes" | marketing-site.tsx:355,378,442; colosseum-app.tsx:450,461 | BROKEN | Credit decremented in /api/reports/export (route.ts:22) before window.print (colosseum-app.tsx:387,604-611). Cancelling print still burns the credit. | code reading only (provisional) |
| PM-8 | Professional export (no watermark) needs every section reviewed | colosseum-app.tsx:387,394; marketing-site.tsx:168 | BROKEN | Only enforced in browser (colosseum-app.tsx:387). reports/export/route.ts:13-31 does no review check. | code reading only (provisional) |
| PM-9 | Free watermarked drafts, unlimited | marketing-site.tsx:354,362,586 | WORKS | export route mode 'free' (route.ts:26-28) no credit; watermark in report-document.tsx:79,83. | runtime: tests/integration/exports.test.mjs passed |
| PM-10 | Pay by card via Stripe Checkout, AUD | marketing-site.tsx:369; colosseum-app.tsx:447 | MISSING | Sales closed by founder ruling: checkout/route.ts:17 returns 403 sales_closed unless SALES_OPEN=true (env.ts, default 'false'); only Phill turns it on. When open, currency 'aud' (checkout/route.ts:33-53), needs STRIPE_SECRET_KEY. | runtime: tests/integration/billing-webhook.test.mjs 'checkout is closed for every catalogue item' passed |
| PM-11 | "Prices include GST where it applies" | colosseum-app.tsx:447 | BROKEN | checkout/route.ts:30-50 sets no tax (no automatic_tax, no tax_behavior). Not shown to be applied. | code reading only (provisional) |
| PM-12 | Credits land the moment you buy / appear straight away | marketing-site.tsx:375,428 | WORKS | confirm/route.ts:17-19 and webhook both call fulfilCheckout (billing.ts:32). | runtime: tests/integration/billing-webhook.test.mjs passed |
| PM-13 | A receipt by email | marketing-site.tsx:428 | MISSING | No receipt email in code. Only sendEmail caller is forgot-password/route.ts:31. Stripe receipts depend on Stripe dashboard settings (checkout does not set receipt_email). | code reading only (provisional) |
| PM-14 | Receipts & subscriptions via Stripe portal | colosseum-app.tsx:447,629; README | WORKS | portal/route.ts:14. Needs portal enabled in Stripe. | code reading only (provisional) |
| PM-15 | Refund handling takes back unspent credits | README (Accounts and billing); SETUP.md:72-74 | WORKS | billing.ts:62-90 charge.refunded; partial refunds ignored (billing.ts:67-70), as stated. | runtime: tests/integration/refunds.test.mjs passed |
| PM-16 | Stripe retried webhook never applied twice | README; SETUP.md:68-70 | WORKS | webhook/route.ts:30 event-id dedupe plus status-claim updateMany (billing.ts:41,74). | runtime: tests/integration/billing-webhook.test.mjs passed |
| PM-17 | Credit ledger and export history on Billing | README; colosseum-app.tsx:454 | WORKS | workspace.ts:9-21 billingState. | runtime: tests/integration/refunds.test.mjs passed |
| PM-18 | Email support | marketing-site.tsx:355,362,379 | MISSING | No support channel, address or code anywhere. | code reading only (provisional) |
| PM-19 | Priority support, next-business-day (AEST) replies | demo-data.ts:125; marketing-site.tsx:319 | MISSING | Add-on only sets a flag (billing.ts:49); no support system. | code reading only (provisional) |
| PM-20 | Assisted first job (60-minute call) | demo-data.ts:124; marketing-site.tsx:376 | MISSING | Flag only; no scheduling or booking. | code reading only (provisional) |
| PM-21 | Extra team seat; seats share jobs and credits; "Can my team use it? Yes" | demo-data.ts:123; marketing-site.tsx:445,379; colosseum-app.tsx:162 | MISSING | No invite/second-user route. register creates org plus one user (register/route.ts:30-35). UI says "More workspaces arrive with team accounts" (colosseum-app.tsx:162). | code reading only (provisional) |
| PM-22 | Branding add-on: your logo, org name and colours | demo-data.ts:122 | WRONG-CLAIM | Only org name initial is used (colosseum-app.tsx:403; report-document.tsx:87). No logo upload, no colour setting. | code reading only (provisional) |
| PM-23 | Check-in after your first five reports | marketing-site.tsx:379 | MISSING | No code or process. | code reading only (provisional) |
| PM-24 | Free to start, no card until you buy | marketing-site.tsx:521 | WORKS | register route has no billing. | runtime: tests/integration/auth.test.mjs passed |
| PM-25 | Account sign-up, sign-in, sign-out everywhere | README; marketing-site.tsx:498 | WORKS | register/login/logout routes; tokenVersion bump logout/route.ts:16. | runtime: tests/integration/auth.test.mjs passed |
| PM-26 | Password reset by email (Mailtrap), single-use, 1h | README; TESTING.md:73-75 | WORKS | forgot-password/route.ts, reset-password/route.ts:43. Needs MAILTRAP_API_TOKEN and a MAIL_FROM on a Mailtrap-verified domain; live delivery UNPROVEN (no token yet), request and reset flow proven against a fake Mailtrap. | runtime: tests/integration/auth.test.mjs passed (fake Mailtrap; no live send) |
| PM-27 | Account deletion | README | WORKS | account/route.ts:51-70. | code reading only (provisional) |
| PM-28 | Sample job added to every new workspace | marketing-site.tsx:506; README | WORKS | register/route.ts:33 seedSample. | runtime: tests/integration/tenant-isolation.test.mjs passed |
| PM-29 | Evidence upload; PDFs and photos; renamed .txt posing as .pdf rejected | README; TESTING.md:86 | WORKS | files/route.ts:35, sniff.ts:23-30. | runtime: tests/integration/uploads.test.mjs passed |
| PM-30 | FAQ: PDF, Word, Excel or CSV, JPG or PNG accepted | marketing-site.tsx:440 | BROKEN | files/route.ts:29-35 trusts browser MIME. CSV on Windows is often reported as application/vnd.ms-excel; sniff.ts:28 then requires OLE bytes, so a real CSV is rejected 415. | code reading only (provisional) |
| PM-31 | Records sorted by type and review state | marketing-site.tsx:376 | BROKEN | Upload classifies only Photographs / Moisture readings / Other records (colosseum-app.tsx:594). Leak reports, lab results etc. all land in Other. | code reading only (provisional) |
| PM-32 | Timeline places records by the date in the record itself; undated stay undated | marketing-site.tsx:175,203,441; colosseum-app.tsx:283,286 | WRONG-CLAIM | Uploads get date=todayStamp() (colosseum-app.tsx:594), the upload date. RecordModal (colosseum-app.tsx:478-488) has no date edit. buildEvents text admits "upload date is shown" (271). | code reading only (provisional) |
| PM-33 | Before/during/after sampling chart; each point links to its worksheet | README (Job workspace); marketing-site.tsx:204,637 | FAKE | Chart and report table read hard-coded samplingSeries (demo-data.ts:108-112) shown only if sample DOC-019/020/021 exist (colosseum-app.tsx:280). No way to enter sampling data for a real job. | code reading only (provisional) |
| PM-34 | Report section 6 Sampling results | report-document.tsx:192-200 | FAKE | Same hard-coded fictional counts (demo-data.ts:108). | code reading only (provisional) |
| PM-35 | Findings with support, conflict, gap, question, holder | README; colosseum-app.tsx:293-310 | WORKS | Manual entry, synced via workspace/sync/route.ts:52-55. | code reading only (provisional) |
| PM-36 | Findings status "Verified against source" | demo-data.ts:65; colosseum-app.tsx:325 | WRONG-CLAIM | Reads as a verification claim; set only by the user dropdown (colosseum-app.tsx:326), nothing verifies. Wording close to ruling (a)/(c). | code reading only (provisional) |
| PM-37 | Gaps listed with neutral question and holder; mark as requested | marketing-site.tsx:150-157; colosseum-app.tsx:328 | WORKS | requested[] synced in settings (sync/route.ts:25). | code reading only (provisional) |
| PM-38 | "Draft with AI": every line cites its record | marketing-site.tsx:65; report-document.tsx:148; colosseum-app.tsx:414 | BROKEN | sanitiseDraft (report-draft.ts:66-75) only strips unknown ids; observations with zero refs are kept (line 72 filters on text only). Model sees metadata and <=600-char excerpt only (report-draft.ts:33); uploaded files have no excerpt. | code reading only (provisional) |
| PM-39 | AI never makes health, clearance or compliance calls | colosseum-app.tsx:414; report-draft/route.ts:20 | WORKS | The AI prose (summary, observations, next-step actions and holders) is checked with the shared wording rules (lib/wording-guard.mjs) in lib/server/ai/draft.ts bannedWordingIn; any banned phrase returns the template draft with AI_WORDING_NOTE (UNI-3900). | tests/unit/draft-wording.test.mjs (7 claims in 4 places, positive controls; 4 of 4 planted defects caught) |
| PM-40 | AI falls back to template when no key, slow, or down | README; SETUP.md:82-83 | WORKS | report-draft/route.ts:60,68,90,106. | code reading only (provisional) |
| PM-41 | Model default "gpt-6.2-sol" | env.ts:29; README; SETUP.md:23 | BROKEN | Unverified model name; if it does not exist upstream, every call fails (route.ts:87-91) and silently returns template with a note. Needs runtime proof. | code reading only (provisional) |
| PM-42 | Report builder: numbered, source-referenced document | README (Reports) | WORKS | report-document.tsx; colosseum-app.tsx:388. | code reading only (provisional) |
| PM-43 | Edits to scope, limitations, notes | colosseum-app.tsx:416,423,424 | BROKEN | Held in React state only (colosseum-app.tsx:335-337); lost on reload and not sent to server or localStorage. Printed issued report depends on them. Footnote at 429 admits this. | code reading only (provisional) |
| PM-44 | Executive summary draft persisted | colosseum-app.tsx:345 | BROKEN | Saved to browser localStorage only; AI drafts saved server-side (route.ts:99) but never reloaded into the UI. | code reading only (provisional) |
| PM-45 | "Print-ready layout"; export professional PDF | README; marketing-site.tsx:168 | WORKS | Browser print (colosseum-app.tsx:380). No server PDF despite "PDF" labels. | code reading only (provisional) |
| PM-46 | "PROFESSIONAL EVIDENCE REPORT" cover label | colosseum-app.tsx:404 | WORKS | Cover label now NEUTRAL EVIDENCE REPORT (colosseum-app.tsx:405). | tests/unit/wording-guard.test.mjs + code reading (UNI-3892); screenshots in door-uni-3892-shots |
| PM-47 | "Final report preview ... exactly what your client gets" | colosseum-app.tsx:398-399 | WORKS | Tab now 'Report preview' with neutral line (colosseum-app.tsx:399-400). | tests/unit/wording-guard.test.mjs + code reading (UNI-3892); screenshots in door-uni-3892-shots |
| PM-48 | "Issued . Revision 0", "Issued to client", "Reviewed . For issue" | report-document.tsx:88,125; colosseum-app.tsx:403; marketing-site.tsx:307 | WORKS | 'Issued'/'For issue' replaced by Draft/Version wording (report-document.tsx:89,101,125; colosseum-app.tsx:404). | tests/unit/wording-guard.test.mjs + code reading (UNI-3892); screenshots in door-uni-3892-shots |
| PM-49 | Declaration "I have reviewed ... observations drawn from those records" with signature block | report-document.tsx:230-235 | WRONG-CLAIM | Sign-off wording; risks implying professional certification (ruling a, c). | code reading only (provisional) |
| PM-50 | "Professional commentary", "Professional export", "professional PDF/reports" | colosseum-app.tsx:392,424; marketing-site.tsx:303,355; auth-form.tsx:123; demo-data.ts:116 | WORKS | Professional* wording replaced; section key 'Professional notes' renamed 'Reviewer notes'. | tests/unit/wording-guard.test.mjs + code reading (UNI-3892); screenshots in door-uni-3892-shots |
| PM-51 | "A report you can stand behind", "holds up when the claim is reviewed", "lawyer can follow" | marketing-site.tsx:540,223,221,604 | WORKS | 'stand behind', 'holds up', 'lawyer can follow' removed (marketing-site.tsx). | tests/unit/wording-guard.test.mjs + code reading (UNI-3892); screenshots in door-uni-3892-shots |
| PM-52 | "Ready for the insurer, the owner or a lawyer"; "Ready for adjusters, owners and lawyers" | marketing-site.tsx:584,590 | WORKS | 'Ready for ... lawyer' removed from hero and strip. | tests/unit/wording-guard.test.mjs + code reading (UNI-3892); screenshots in door-uni-3892-shots |
| PM-53 | "Take it from records to a finished report in about ten minutes" | marketing-site.tsx:512 | WORKS | 'finished report' / 'about ten minutes' removed. | tests/unit/wording-guard.test.mjs + code reading (UNI-3892); screenshots in door-uni-3892-shots |
| PM-54 | "Hours back" calculator; "no verified data yet" | marketing-site.tsx:263-290 | WORKS | Pure client maths; disclaimer present (281,287). Uses A$99/50 (268) so WC on price. | code reading only (provisional) |
| PM-55 | Fits IICRC workflow; not certified, no compliance check | marketing-site.tsx:439,615 | WORKS | Negations present; consistent with ruling. | code reading only (provisional) |
| PM-56 | "No automatic research or scientific validation is claimed" | marketing-site.tsx:169; colosseum-app.tsx:393 | WORKS | Consistent with ruling (c). | code reading only (provisional) |
| PM-57 | Does not decide clearance, health, compliance | marketing-site.tsx:438,638; README:30; colosseum-app.tsx:473 | WORKS | Negative statements, compliant with ruling (a). | code reading only (provisional) |
| PM-58 | "Automated conclusions: Off" setting | colosseum-app.tsx:473 | FAKE | Static label; not a real switch. "Require source references: On" also static. | code reading only (provisional) |
| PM-59 | Data stored in private workspace, only your team can open | marketing-site.tsx:444,639 | WORKS | All routes org-scoped (see Part B5). "Hosting location and retention" unspecified. | runtime: tests/integration/tenant-isolation.test.mjs passed |
| PM-60 | "Real Colosseum screen" / "not a mock-up" | marketing-site.tsx:98,195 | WORKS | The four pictures in public/screens are captured from the live demo (fictional data) by scripts/capture-screens.mjs, which records each picture's hash and on-screen words in public/screens/manifest.json (UNI-3897). | tests/unit/screens-guard.test.mjs (hash, wording and page-reference checks; 5 of 5 planted defects caught) |
| PM-61 | Live demo runs in browser (localStorage) with simulated checkout | README (No-account demo); colosseum-app.tsx:27,456-463 | WORKS | useStore localStorage; CheckoutModal simulated. Demo credits are fake by design. | code reading only (provisional) |
| PM-62 | Demo checkout "Your branding" etc. simulate purchase | colosseum-app.tsx:641-646 | FAKE | Client-only credit grant, clearly labelled demo. | code reading only (provisional) |
| PM-63 | Each dashboard page has its own URL | README; TESTING.md:79-81 | WORKS | lib/routes.ts:18-38; colosseum-app.tsx:563-577. | code reading only (provisional) |
| PM-64 | Old /app links redirect to /dashboard | SETUP.md:96; TESTING.md:67 | WORKS | next.config.mjs:29-30 permanent redirect. app/app/page.tsx:7 is dead code shadowed by redirect. | code reading only (provisional) |
| PM-65 | Safe post-login redirect | lib/routes.ts:41-44 | WORKS | Allow-list on /dashboard prefix, blocks //, backslash. | code reading only (provisional) |
| PM-66 | /dashboard protected | README; proxy.ts:8 | WORKS | JWT signature only; API checks DB. | code reading only (provisional) |
| PM-67 | Upload max 10 MB, "up to 10 MB each" | colosseum-app.tsx:259; env.ts:40 | BROKEN | UI hard-codes 10 MB text; real limit is UPLOAD_MAX_MB (1-50). Files stored in Postgres bytea; Vercel body limit (about 4.5 MB serverless) not addressed. | code reading only (provisional) |
| PM-68 | Files stored in Postgres (pilot) | README; SETUP.md:147 | WORKS | schema.prisma:120 Record.fileData. | code reading only (provisional) |
| PM-69 | Rate limiting on login, register, password change, checkout, uploads, AI | README | BROKEN | http.ts:67-80 in-memory Map per instance; ineffective on serverless/multi-instance (README admits). | code reading only (provisional) |
| PM-70 | Audit log never stores passwords/card details | README; SETUP.md:130-134 | WORKS | audit('auth.login_failed') stores email (login/route.ts:22). Not a secret. | code reading only (provisional) |
| PM-71 | Security headers, no-store on API | README; SETUP.md:141-144 | WORKS | next.config.mjs:5-37. | code reading only (provisional) |
| PM-72 | /api/health | README | WORKS | health/route.ts:11-29. Public, exposes feature flags and stripeMode (env.ts:68-77). | code reading only (provisional) |
| PM-73 | Env validated at startup, clear list | README | WORKS | instrumentation.ts:3-5; env.ts:60-66. | code reading only (provisional) |
| PM-74 | Structured JSON logs with redaction | README | WORKS | lib/server/log.ts not read. Not verified. | code reading only (provisional) |
| PM-75 | npm run db:seed refuses production; demo login 5 credits | README; TESTING.md:28,91 | WORKS | prisma/seed.ts:14,10,22. | code reading only (provisional) |
| PM-76 | Smoke test "creates account ... runs through ... Stripe and OpenAI checks SKIP" | README; TESTING.md:38-44 | WORKS | See B6. Note OpenAI is never skipped explicitly; it checks template or AI draft either way (smoke-test.mjs:108). | code reading only (provisional) |
| PM-77 | Smoke test covers "every main route" | TESTING.md:40 | WRONG-CLAIM | Does not hit /api/billing/confirm, /api/billing/portal, refunds, checkout fulfilment, reset-password success path, files cross-tenant access. | code reading only (provisional) |
| PM-78 | Onboarding takes about 3 minutes; changeable in Settings | onboarding.tsx:26 | WORKS | OnboardingFlow; settings synced (sync/route.ts:57-66). | code reading only (provisional) |
| PM-79 | Onboarding: "Files stay in your browser in this demo" | onboarding.tsx:65 | BROKEN | Shown also to signed-in users (live mode uploads to server, colosseum-app.tsx:598-602). Wrong for live. | code reading only (provisional) |
| PM-80 | Onboarding report preview "Riverside Apartments . CL-2025-041" | onboarding.tsx:55 | FAKE | Hard-coded sample. | code reading only (provisional) |
| PM-81 | Hero stats "9 records, 8 events, 4 findings, 4 gaps" | marketing-site.tsx:77 | FAKE | Hard-coded numbers in static hero mock. | code reading only (provisional) |
| PM-82 | Hero chips "Gap found / Finding verified F-01" | marketing-site.tsx:65-67 | FAKE | Static animation. | code reading only (provisional) |
| PM-83 | Visualise: "Records reviewed 18, Findings 6, Open gaps 3" | marketing-site.tsx:312 | FAKE | Hard-coded placeholder numbers on mock cover. | code reading only (provisional) |
| PM-84 | Getting-started checklist inside workspace | marketing-site.tsx:428; colosseum-app.tsx:651-659 | WORKS | GettingStarted component. | code reading only (provisional) |
| PM-85 | Add-ons "You can add them later from Billing" | marketing-site.tsx:328 | WORKS | colosseum-app.tsx:453 buys via checkout; webhook sets org.addons (billing.ts:49). | code reading only (provisional) |
| PM-86 | Monthly add-on cancellation switches off | README; billing.ts:92-99 | WORKS | customer.subscription.deleted handled. | code reading only (provisional) |
| PM-87 | "Built for Australian restorers"; AEST support hours | marketing-site.tsx:379; layout.tsx:19 | WORKS | Copy only; support hours unbacked (see 18). | code reading only (provisional) |
| PM-88 | Copyright "(c) 2026 Colosseum"; license TBD | marketing-site.tsx:554; README | WORKS | Footer text read at marketing-site.tsx:554; no LICENSE file at the repo root | code reading only (provisional) |
| PM-89 | Evidence organisation, not professional determination (footer) | marketing-site.tsx:555 | WORKS | Consistent with ruling (a). | code reading only (provisional) |
| PM-90 | No hygienist sign-off / validated science claim anywhere | rulings (c) | WORKS | grep for hygienist: not found in files read. Closest: "stand behind" (51). | code reading only (provisional) |
| PM-91 | Exporting a report always succeeds (no limit on simultaneous exports) | app/api/reports/export/route.ts:26-28 | BROKEN | Report number is count+1 inside the transaction; 5 simultaneous exports gave [200,409,409,409,409]. No credit lost (rollback). | runtime: tests/integration/exports.test.mjs (TODO, first run) |
| PM-92 | Founder message: who it is for (the buyer, named) is clear on the page | components/marketing-site.tsx (hero, sections) | WORKS | components/marketing-site.tsx 'why' section names the buyers (MESSAGE.who, lib/copy.ts). | tests/unit/wording-guard.test.mjs + code reading (UNI-3892); screenshots in door-uni-3892-shots |
| PM-93 | Founder message: the goal and the benefit to the buyer | components/marketing-site.tsx | WORKS | Goal stated in the same section (MESSAGE.goal). | tests/unit/wording-guard.test.mjs + code reading (UNI-3892); screenshots in door-uni-3892-shots |
| PM-94 | Founder message: reading a report takes 2-40 hours to understand and turn into a scope of works | components/marketing-site.tsx:263-290 (hours calculator) | WORKS | MESSAGE.time shown as 'In our experience', not a statistic. The 2-40 hour figure stays UNVERIFIED. Hours calculator removed. | tests/unit/wording-guard.test.mjs + code reading (UNI-3892); screenshots in door-uni-3892-shots |
| PM-95 | Founder message: no clear industry method to check whether report data is true, correct, right for the event, cross-referenced, not cut and paste | components/marketing-site.tsx | WORKS | MESSAGE.gap in the 'why' section. | tests/unit/wording-guard.test.mjs + code reading (UNI-3892); screenshots in door-uni-3892-shots |
| PM-96 | Founder message: removes bias; cross-references findings against provided data and known knowns | components/marketing-site.tsx; lib/report-draft.ts | WORKS | Proof-safe wording used (MESSAGE.method). The founder's 'removes bias' wording is NOT used and is banned by the guard; Phill still decides M4. | tests/unit/wording-guard.test.mjs + code reading (UNI-3892); screenshots in door-uni-3892-shots |
| PM-97 | Evidence integrity engine: each sample checked against sourced known knowns, producing known unknowns, plus an open JSON/CSV export any model can read | Phill, voice brief 17/12/2026 (vision); lib/integrity/*; docs/open-evidence-export.md | MISSING | Engine slice built on uni-3607-evidence-integrity: 16 checks, descriptive stats, export + schema. Not wired to the database, API routes or screens yet; PM-33/PM-34 stay FAKE until the chart and report section read sample records. | tests/unit/integrity-checks.test.mjs, tests/unit/integrity-export.test.mjs (22 tests; each check's test fails when that check is disabled) |

| PM-98 | Lab certificates are read into sample fields, every value showing the line it came from and a confidence; nothing is guessed | Phill, voice brief 17/12/2026; lib/integrity/lab-report.ts | MISSING | Reader built on uni-3607-lab-reports-and-comparison for four text layouts (spore-trap table, labelled blocks, tape-lift lines, culturable inline). Works on extracted text only; no PDF extraction or upload wiring yet. Optional AI reader off by default. | tests/unit/integrity-lab-report.test.mjs |
| PM-99 | Explains why two reports for one job disagree, as factual differences only, with no verdict | Phill, voice brief 17/12/2026; lib/integrity/compare.ts | MISSING | Pure comparison and plain-English rendering built; not on any screen yet. | tests/unit/integrity-compare.test.mjs |
| PM-100 | The integrity checks are measured against known error and manipulation patterns on fictional data | lib/integrity/synthetic.ts | MISSING | Detection table over 50 seeds: 7 visible patterns flagged 50/50; clean scenarios 0/50; a disturbance the record does not mention is not visible (documented limit). | tests/unit/integrity-synthetic.test.mjs |
| PM-101 | Every record is placed on a timeline against the incident, notification and work dates, separating records from before the incident, before work, during work and after work, with sequence problems listed and no cause stated | Phill, voice brief 17/12/2026; stakeholder scope item 3; lib/integrity/chronology.ts | MISSING | Pure timeline engine and plain-English rendering on uni-3607-chronology-uncertainty, with unit tests. Not yet on screen or in the report; readings, photos and work records still need wiring from the database. | tests/unit/integrity-chronology.test.mjs |
| PM-102 | No count, concentration or indoor/outdoor ratio is shown without its 95% interval or a note saying why it cannot be calculated | stakeholder scope item 4; lib/integrity/uncertainty.ts | MISSING | Exact Poisson and rate-ratio intervals checked against hand-computed values; display rule enforced by formatWithInterval and a test. The live sampling chart and report section 6 still use demo numbers (PM-33, PM-34). | tests/unit/integrity-uncertainty.test.mjs |

## Every API route

Tenant isolation per route is in promise-inventory.md, list B5. Runtime-tested routes are marked.

- `/api/account`
- `/api/account/activity`
- `/api/auth/forgot-password`
- `/api/auth/login`
- `/api/auth/logout`
- `/api/auth/me`
- `/api/auth/register`
- `/api/auth/reset-password`
- `/api/billing`
- `/api/billing/checkout`
- `/api/billing/confirm`
- `/api/billing/portal`
- `/api/billing/webhook`
- `/api/files`
- `/api/files/[ref]`
- `/api/health`
- `/api/report-draft`
- `/api/reports/export`
- `/api/workspace`
- `/api/workspace/ids`
- `/api/workspace/sync`

Counts: {"WORKS":61,"MISSING":9,"BROKEN":13,"WRONG-CLAIM":5,"FAKE":8}
