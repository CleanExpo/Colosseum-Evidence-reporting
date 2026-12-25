# IP evidence store (UNI-4120)

The Colosseum method is built from primary sources, never from what an AI model remembers.
Anything a model states from memory is a lead, not evidence, and cannot enter this folder.
`npm run check:ip-evidence` enforces this in CI (`scripts/check-ip-evidence.mjs`).

- One fact per file: `<topic>/<id>.json`, shaped by `schema.json`.
- `source.type` is one of doi, pmid, patent, dataset, gov-report, own-job-record. Never a model, an LLM or memory.
- A gov-report, dataset or patent URL must be a page on a host in `SOURCE_HOSTS` (`scripts/check-ip-evidence.mjs`). Adding a host is a reviewed change.
- Files are written one way: `JSON.stringify(item, null, 2)`, in UTF-8 with no escapes and no repeated keys.
- `statement` is your own paraphrase, at most 400 characters. Never paste a passage.
- An own-job-record source is an ID only (for example `JOB-2026-0042`): no names, no addresses, no URL.
- Licensed standards text and standard numbers stay out of this folder entirely.
- `verified_by` lists every check against the source as `{family, model, at}`. At least two distinct families (claude, gpt, grok, gemini), one of them not Claude, unless a `human` reviewer is listed.
- `jurisdiction` is AU, NZ, AU+NZ or international. Colosseum is Australian and New Zealand, with a toggle between the two. An international source needs `jurisdiction_note`: how it applies in AU and NZ, or "not yet checked for AU/NZ". The check prints AU and NZ counts per topic separately.
- `in_model_baseline: false` marks a gem: knowledge a general model does not carry. The check counts them per topic.
- `_fixtures/` holds fictional items only (ids start `fx-`). Real items come from the pilot harvest.
