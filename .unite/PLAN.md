# Plan for this branch (UNI-3884)

Goal: give the standalone door a safety net before anyone changes product code.

1. Add CLAUDE.md, REVIEW.md and the `.unite/` files.
2. Add CI: typecheck, build, integration tests against a throwaway Postgres, and the existing smoke test.
3. Write integration tests for auth, tenant isolation, uploads, billing webhook idempotency, refunds and exports. Known defects are `todo` tests tied to a PROMISES.md row.
4. Build the promise map over the README, the marketing site and every API route.
5. Change no product code on this branch (`app/`, `components/`, `lib/`, `prisma/` stay untouched).

The run-wide plan and its cross-vendor review (Codex, two rounds) live with the run's receipts; see `.unite/RECEIPTS.md`.
