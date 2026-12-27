# [UNPROVEN] check:source-lawfulness • v1
WHEN | Before ingestion, generation, vector writes, training, export and every PR. Recheck existing outputs on receipt changes.
CHECK | Proposed npm script `check:source-lawfulness` runs `node scripts/check-source-lawfulness.mjs --root .` alongside check:ip-evidence and check:ip-receipts. No implementation included.
BECAUSE | A model verification record cannot establish acquisition rights.
PROVE | Emit sorted JSON findings with output ID, work ID, receipt ID, operation, reason and exit code. No text excerpts, private links or credentials.
PER | v1 schema, acquisition register and independently approved rights register in the research protocol.
SCORED | 0 consistent-with-method only for complete nonempty coverage. 1 departs-from-method for violations. 2 cannot-be-determined for missing inventories, unavailable evidence, parser errors or empty scope. Both nonzero codes block. Violations take precedence.
RUNG | 1 observation of recorded provenance.
SOURCE | CARSI policy v1. Known-limitation — concealed upstreams and forged attestations require independent review.

## Required algorithm
1. Independently enumerate citations, atoms, thesis passages, corpus rows, embedding chunks, training examples and exported derivatives. Compare IDs and digests against the build manifest. Reject omissions, duplicate keys, dangling references, unparsed formats and unregistered inputs.
2. Walk every parent to acquisition leaves. Reject cycles, missing receipts, discovery-only inputs or changed bytes. Resolve each receipt by immutable ID under source-lawfulness/receipts/v1 beside ip-evidence-receipts. Validate Draft 2020-12 with formats enabled. Compare SOURCE fields exactly. Reject future dates, stale versions, expiry, revocation and missing independent approval for each specific operation.
3. Verify actual origin, redirects and upstream metadata against approved channel plus exact host or documented offline supplier. Normalise Unicode NFKC, case, punctuation, IDNA and encoded URLs. Reject ambiguous origins. Deny Anna’s Archive, Sci-Hub, LibGen, Library Genesis, PiLiMi, Z-Library, Books3 and registered aliases anywhere upstream, even behind approved mirrors. Inspect provenance fields independently of article subject matter.
4. Match copy and terms hashes to protected records. Bind approval to receipt digest, operation, audience and obligations. Check attribution and exclusions. On revocation quarantine descendants and invalidate indexes before reuse.

## Acceptance fixtures
0 authorised citation with matching bytes. 1 missing receipt, forbidden indirect parent, reversed origin, digest drift, expired grant, citation-only embedding, duplicate ID or unlisted output. 2 inaccessible register or zero outputs. Require each case independently.
