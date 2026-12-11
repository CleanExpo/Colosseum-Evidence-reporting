# Receipts

## Run plan review (Codex CLI 0.165.0, ChatGPT subscription, no metered cost)

- Control pair: caught 3 of 3 planted defects in a bad plan. On a good plan: 1 real finding and 1 out-of-scope finding (logged as fabricated, not acted on).
- Round 1 on the run plan: FAIL. Push without the release gate; PR opened before checks on the exact commit. Both findings real; plan fixed.
- Round 2: one finding (branch names must be `uni-NNNN-...`). Fixed by creating UNI-3884.

## This branch

Local results and the release-gate receipt are added here before push.
