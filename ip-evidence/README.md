# IP evidence store (UNI-4120)

The Colosseum method is built from primary sources, never from what an AI model remembers.
Anything a model states from memory is a lead, not evidence, and cannot enter this folder.
`npm run check:ip-evidence` enforces this in CI (`scripts/check-ip-evidence.mjs`).

- One fact per file: `TOPIC/ID.json`, shaped by `schema.json`.
- `source.type` is one of doi, pmid, patent, dataset, gov-report, own-job-record. Never a model, an LLM or memory.
- A gov-report, dataset or patent URL must be a page on a host in `SOURCE_HOSTS` (`scripts/check-ip-evidence.mjs`). Adding a host is a reviewed change.
- Files are written one way: `JSON.stringify(item, null, 2)`, in UTF-8 with no escapes and no repeated keys.
- Text is plain: no HTML entities or tags, no character escapes, no look-alike or hidden characters. The allowed characters are listed in `PLAIN` (`scripts/check-ip-evidence.mjs`).
- `statement` is your own paraphrase, at most 400 characters. Never paste a passage.
- An own-job-record source is an ID only (for example `JOB-2026-0042`): no names, no addresses, no URL.
- Licensed standards text and standard numbers stay out of this folder entirely.
- `verified_by` lists every check against the source as `{family, model, at}`. At least two distinct families (claude, gpt, grok, gemini), one of them not Claude, unless a `human` reviewer is listed.
- `jurisdiction` is AU, NZ, AU+NZ or international. Colosseum is Australian and New Zealand, with a toggle between the two. An international source needs `jurisdiction_note`: how it applies in AU and NZ, or "not yet checked for AU/NZ". The check prints AU and NZ counts per topic separately.
- `in_model_baseline: false` marks a gem: knowledge a general model does not carry. The check counts them per topic.
- Every real item has a receipt at `../ip-evidence-receipts/TOPIC/ID.json`: each model run with the model ID its tool reported, the time, the input and output hashes and the answer. `npm run check:ip-receipts` fails if an item changed after it was checked, or if `verified_by` names a model with no matching run. Items a checker rejected are kept in `../ip-evidence-receipts/dropped/`.
- Two models agreeing on one paper means "extracted and cross-checked". It is not scientific proof.
- `_fixtures/` holds fictional items only (ids start `fx-`). Real items come from the harvest, one paper at a time.

## Source rights (UNI-4342)
Run `npm run check:source-lawfulness` before use. Exit 2 includes empty input and unavailable rights evidence. No publishing on any nonzero exit. Six historical items and their original checks are held under source-lawfulness/review, outside this store. Review records, fixtures and discovery metadata are never inputs. See source-lawfulness/kinase-research.md.
