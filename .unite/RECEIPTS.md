# Receipts

## Run plan review (Codex CLI 0.165.0, ChatGPT subscription, no metered cost)

- Control pair: caught 3 of 3 planted defects in a bad plan. On a good plan: 1 real finding and 1 out-of-scope finding (logged as fabricated, not acted on).
- Round 1 on the run plan: FAIL. Push without the release gate; PR opened before checks on the exact commit. Both findings real; plan fixed.
- Round 2: one finding (branch names must be `uni-NNNN-...`). Fixed by creating UNI-3884.

## This branch

Local results and the release-gate receipt are added here before push.

## Planted-defect (mutation) check on this branch

Run in a separate worktree; each source file restored byte for byte afterwards. Control first: with no defect planted, every area passed.

| Defect planted | File | Test area | Result |
|---|---|---|---|
| Remove the file-size check | app/api/files/route.ts | uploads | first SURVIVED (8 pass); after the new "just over the limit" test: KILLED (8 pass, 1 fail) |
| Read a file by ref without the organisation | app/api/files/[ref]/route.ts | tenant-isolation | KILLED (4 pass, 1 fail) |
| Skip the Stripe event replay check | app/api/billing/webhook/route.ts | billing-webhook | KILLED (7 pass, 1 fail) |
| Refund without claiming the paid status | lib/server/billing.ts | refunds | KILLED (4 pass, 1 fail) |

## UNI-4120 primary-source gate (branch uni-4120-primary-source-gate)

`node scripts/unite/mutate-ip-evidence.mjs` copies the check into a temporary folder, switches one rule off at a time and runs `tests/unit/ip-evidence-check.test.mjs` against the copy. Control (no mutation) passes first. Local run, 19/12/2026: 27 mutations, 27 killed, 0 survived (first commit). After the model-family rule: see the final run below. CI runs the same script on every push.

Final local run with the model-family rule (Node 24): control 44 pass, 33 mutations, 33 killed, 0 survived. The 12 model-family tests all fail against the previous check (8f43f1b) and pass on this one.

After the AU/NZ jurisdiction rule: control 51 pass, 34 mutations, 34 killed, 0 survived. The 7 jurisdiction tests all fail against the previous check (e2e4c13) and pass on this one.

After the round-1 review of 92d0ed7 and the discovery sweep of 303037c (25/12/2026): control 123 pass, 46 mutations, 46 killed, 0 survived. 64 of the 123 tests fail against the 92d0ed7 check and all pass on this one.

After the round-2 review of b3b2036 (25/12/2026): the store became plain text only. Control 152 pass, 47 mutations, 47 killed, 0 survived. 29 of the 152 tests fail against the b3b2036 check and all pass on this one.

After the discovery sweep of 8543684 (25/12/2026): control 173 pass, 47 mutations, 47 killed, 0 survived. 19 of the 173 tests fail against the 8543684 check and all pass on this one.

## UNI-4342 [UNPROVEN]
Source rights gate. Six historical items plus six model receipts moved byte-for-byte from 67da84b5 to review only. Independent fixtures failed on base. Empty publishing run stays blocked. Human merge only.
