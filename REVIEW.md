# Review rules

A reviewer blocks a change for any of these:

1. **Wording.** New or changed copy says "final", "professional evidence report", "clearance", "safe to reoccupy", a health finding, a compliance finding, "stand behind", or "ready for a lawyer". Colosseum reports are neutral evidence reports.
2. **Price.** Any price other than A$660 standalone or A$440 for RestoreAssist customers, or any credit-pack wording.
3. **Tenant isolation.** A route reads or writes a record without scoping it to the signed-in user's organisation. Every new route needs a cross-tenant test that expects 404.
4. **Money.** A paid action that spends an entitlement before its work succeeds, or a webhook that can grant twice for the same Stripe event.
5. **Secrets.** A key, token or `.env` file in the diff. A Max login or OAuth token anywhere in the product.
6. **Tests that cannot fail.** A new test must fail on the base commit and pass on the head commit. A skipped test is not a pass. A `todo` test must name a `PM-n` row in `.unite/PROMISES.md`.
7. **Real data.** Any real person, address, claim or case in a fixture.

Everything else is a note, not a block.

A PR stays a draft titled `[UNPROVEN] ...` until its proof pack is complete on the exact final commit and GitHub checks are green on that commit. Merging is Phill's decision.
