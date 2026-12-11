# Learning log

- `npm ci` fails at `prisma generate` without `DATABASE_URL`, because `prisma.config.ts` reads it at generate time. Set a placeholder in CI and in setup docs.
- The first integration run found a real defect: five simultaneous exports returned [200, 409, 409, 409, 409]. The report number is `count + 1`, which races. No credit was lost, because the transaction rolled back. Logged as PM-91.
- The mutation check found a blind test: the upload-size test sent 2 MB, which the request-size precheck (limit plus 1 MB slack) already refused, so removing the real file-size check changed nothing. Fixed with a 1.05 MB test. Lesson: a size test must sit inside the slack of any earlier check.
- Next.js (Turbopack) will not build through a junction-linked node_modules. A mutation worktree needs its own install.
- npm ci used to fail at prisma generate without DATABASE_URL (prisma.config.ts used the strict env() helper). Fixed: the config reads it only when present. Proven: generate without DATABASE_URL exit 1 before, exit 0 after.
- Review discovery round found the CI coverage step was a copy of the C3 rule and had lost the "todo id must exist" check. Design fix: one owner (scripts/unite/check-test-results.mjs), called by both CI and C3. Kind to watch: copied rules drift.
- `cmd | tee log` in a GitHub Actions step hides the command's failure unless the step uses `shell: bash` (which adds pipefail).
- The integration harness now refuses any database that is not local and named *_test, before migrations run.
- UNI-3887 cost per report (ESTIMATE from fixtures, not a measurement): `tests/fixtures/anthropic/success.json` records 4,200 input and 1,800 output tokens (fictional). At the claude-opus-5-5 published price of $4 per 1M input and $20 per 1M output tokens, that is 4,200 x $4/1M + 1,800 x $20/1M = $0.0168 + $0.0360 = about $0.053 per report. Real reports will differ: more records mean more input tokens, and Opus 5.5 always thinks, so output tokens vary with effort (set to medium). Replace with the measured `usage` from the first real draft (the route already logs it).
- UNI-3887: the Anthropic SDK (1.20.0) sends an explicit `apiKey` as `Authorization: Bearer`. Passing `apiKey` explicitly makes it the only credential, so the SDK never reads `ANTHROPIC_AUTH_TOKEN` from the environment. Unit tests assert no other auth header is sent.
