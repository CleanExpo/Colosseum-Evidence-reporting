# [UNPROVEN] Kinase amendment • v1
WHEN | Research intent accepted.
CHECK | DISCOVER → ACQUIRE → CREATE. Any incomplete transition stops that source.
BECAUSE | Access and permitted uses differ.
PROVE | Preserve separate discovery ID, acquisition receipt, reviewer decision, output lineage and gate report.
PER | CARSI policy and Australian Copyright Act 1968 s 40, https://www.legislation.gov.au/C1968A00063/latest/text
SCORED | consistent-with-method only after all checks. Otherwise quarantine and continue with independent sources.
RUNG | 1. Known-limitation — fair dealing depends on circumstances. No blanket permission for private copying, commercial reuse or training.
SOURCE | Internal workflow v1.

1. DISCOVER. Save identifiers only in an isolated queue. OpenAlex, CORE, Unpaywall and Google Scholar versions locate candidates. Treat shadow references only as leads. No files, excerpts, model context, payment or login there. No automated fair-dealing presumption.
2. ACQUIRE. Retrieve independently from the authorised origin. Confirm identity, edition, supplier authority, licence, restrictions and intended use. Archive bytes and terms privately. Record SHA-256 and a new immutable receipt per version. For author copies require documented sharing authority. A platform listing alone is insufficient. An independent rights reviewer records approval outside the candidate branch. Unknown terms mean zero granted uses.
3. CREATE. Supply only approved material to clean workers. Carry all parent IDs through transformations. Require each citation to include
`WHEN | CHECK | BECAUSE | PROVE | PER | SCORED | RUNG | SOURCE {receipt, channel, date, method, license}`.
Verify before each operation, bind output hash to lineage and log decisions. Reacquire after changes. A human controls merger.

## UNI-4342 • Repository contract [UNPROVEN]

Use Node 24 and npm ci. The controlled inventory is ip-evidence/<topic>/<id>.json plus source-lawfulness/outputs/<operation>/<topic>/<id>.json. Every derivative declares id (topic/id), parents, receipts and audience. Keep payloads inside those files. The guard does not inspect arbitrary prose or third-party storage. No live index, training service or external publishing endpoint is connected here.

Use two-space JSON with LF. source-lawfulness/manifest.json lists each id, raw file sha256, parents, receipts, use and audience (internal or public). Evidence has one direct receipt, matching work and source_file.sha256. Every parent must grant the descendant operation. Store acquisition records in source-lawfulness/receipts/v1/<receipt>.json. SOURCE is the join on each receipt ID. Require the exact origin host allowlist and record every upstream URL. Unsupported suppliers require a reviewed policy addition.

Reviewers verify private copy and terms, redirects, edition and obligations independently. Only the non-sensitive approval array goes into the external CARSI_RIGHTS_REGISTER file or GitHub CARSI_RIGHTS_REGISTER_JSON variable. Each row carries review, receipt_sha256 (raw bytes), copy_sha256, terms_sha256, uses, audience, status "approved" and obligations_met true. Remove or revoke a row to block its descendants. Recheck before every use. Local register custody is an operator trust boundary. No keys, private URLs or full texts in Git.

CI check:source-inventory validates the pinned review archive, discovery snapshots and any active outputs. An empty active inventory with an intact archive permits inventory review only. check:source-lawfulness never authorises an empty run. Restore archived records only through a reviewed change with acquisition evidence. No autonomous promotion.

Each derivative stores parent_sha256 in parent order and SOURCE as an array sorted by receipt ID. Include every inherited receipt. Each element contains receipt, work, channel, date, method, license and sha256 of the acquisition record. A changed parent or grant requires regenerating descendants. The optional payload is text. The model source_file record contains sha256, optional plain description (what), and optional origin, url or upstream matching the acquisition. Revalidate any older descriptive fields before restoration.
