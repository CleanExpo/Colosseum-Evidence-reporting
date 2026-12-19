# Colosseum standalone door

This app is the standalone door to the Colosseum report engine. The engine lives in RestoreAssist (Linear UNI-3607). This door ships second.

## Read first, every session

Read these files at start, and append to them as you work:

- `.unite/NEXT.md`: the ordered work queue
- `.unite/PROMISES.md`: every promise the product makes, labelled WORKS, BROKEN, FAKE, MISSING or WRONG-CLAIM
- `.unite/DONE.md`: Phill's acceptance criteria, in his words. Only Phill changes it.
- `.unite/IMPOSSIBLE.md`: tasks that failed three rounds, with the reason
- `.unite/LEARNING-LOG.md`: reverted work and what it taught

## Rules that do not bend

- A Colosseum report is a neutral evidence report. It is never a final report, and never a health, clearance or compliance finding. Every screen, export and email says so.
- Never commit to main. Rana commits to main; agents work on `uni-NNNN-<slug>` branches and open draft PRs titled `[UNPROVEN] ...`.
- Sales stay closed until Phill gives release authority. Before that, the method, the sample reports and the wording are reviewed by Claude, GPT-6.3 Astra, Jev and Google DeepMind, with each verdict logged on UNI-3776. No outside hygienist sign-off is required (founder ruling, 14/12/2026, replacing the two-hygienist rule).
- Price (founder ruling): A$660 per report standalone, A$440 for paying RestoreAssist customers. That buys the first finalised report plus five revisions. The A$99-for-50 credit pack is retired.
- Email goes through Mailtrap. AI goes through Claude on the Max-plan API credits, read from 1Password at run time. Never a Max login or OAuth token in the product.
- No real case data in tests. Fictional cases only.
- IP evidence comes from primary sources only. Anything an AI model states from memory is a lead, not evidence, and cannot enter ip-evidence/. Every item is cross-checked against its source by at least two distinct model families, one of them not Claude, unless a human reviewer is listed (`verified_by`). Every item states its `jurisdiction` (AU, NZ, AU+NZ, or international with a note on how it applies in AU and NZ). `npm run check:ip-evidence` enforces this in CI.

## How to check your work

- `npm run typecheck`
- `npm run test:integration` starts a throwaway Postgres in Docker, builds the app, starts it, and runs `tests/integration/*.test.mjs` against it. Results land in `.unite/test-results.json`.
- `npm ci` works without `DATABASE_URL`; commands that touch a database (migrate, seed, the app) still need it.
- `npm run test:harness` checks that the integration harness refuses a real database.
- CI (`.github/workflows/ci.yml`) runs typecheck, build, integration tests and the smoke test on every push.
- `npm run test:ip-evidence` runs the primary-source gate's tests and the mutation check that proves each rule's test can fail.
- `REVIEW.md` holds the review rules for this repo.
