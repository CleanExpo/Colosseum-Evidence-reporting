# Work queue (ordered)

1. UNI-3884 safety net: CI green on GitHub, draft PR `[UNPROVEN]`. (in progress)
2. Fix PM-91: simultaneous exports collide on the report number. Use a database sequence or a unique retry.
3. Fix PM-7: an export spends a credit before the document is produced. Replace with the A$660/A$440 entitlement owned by the engine (Unit 4).
4. Rate limit keys on a spoofable `x-forwarded-for` and lives in memory. Move to a trusted client IP and shared storage.
5. Claude provider interface plus Anthropic Messages adapter; remove the OpenAI default (`gpt-6.2-sol` is unverified). Fixtures until the Max API key exists. IN PROGRESS on uni-3887-door-claude-adapter (UNI-3887): built and unit-tested on fixtures, no live call made yet.
6. (IN PROGRESS on uni-3892, with item 7) Prices and wording: retire the credit pack; fix every WRONG-CLAIM row in PROMISES.md; add a wording guard test.
7. (IN PROGRESS on uni-3892) Marketing copy for messaging points M1 to M4 in DONE.md, with the bias wording held for Phill.
8. Mailtrap replaces Resend, with fake-mailbox tests. (in progress on branch `uni-3890-door-mailtrap`, UNI-3890; live sending stays blocked until a Mailtrap token and verified sender exist)
9. Evidence files out of Postgres rows (`Record.fileData`) into private object storage.
10. Door calls the engine (architect decision first).
11. (IN PROGRESS on uni-3607-evidence-integrity) Evidence integrity engine slice: sample record, 16 sourced checks producing known unknowns, descriptive statistics, open JSON/CSV export with schema (PM-97). Next: Prisma Sample model + routes with cross-tenant 404 tests, wire the sampling chart and report section 6 (PM-33, PM-34) to real samples, document-to-fields extraction with confidence. Decision for Phill: does the engine move into RestoreAssist (UNI-3607) or a shared package?
12. (IN PROGRESS on uni-3607-lab-reports-and-comparison, stacked on item 11) Lab report reader (text to sample fields, each value with its source line and a confidence; optional AI reader off by default and held to the same quote-or-drop rule), "why do these two reports disagree" comparison (facts by dimension, no verdict), and synthetic validation of the checks against known error and manipulation patterns (PM-98, PM-99, PM-100). Next: PDF-to-text extraction step, wire the reader into record upload, show the comparison on screen.
13. (IN PROGRESS on uni-3607-chronology-uncertainty, stacked on item 12) Event chronology (records placed against incident, notification and work dates; sequence problems as known unknowns; order only, no cause) and uncertainty beside every number (exact Poisson intervals for counts and concentrations, exact rate-ratio interval for indoor/outdoor), both in the open export, schema 0.2.0 (PM-101, PM-102). Next: feed readings, photos and work records from the database into the timeline; route the sampling chart and report section 6 through formatWithInterval once they run on real samples.
