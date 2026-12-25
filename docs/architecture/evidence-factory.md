# Evidence factory, slice 1 (UNI-3607)

Colosseum's own method for reading mould and indoor-air sampling evidence, written as small, versioned,
sourced rules that a machine applies and anyone can audit. Code: `lib/evidence-factory/`. Tests:
`tests/unit/evidence-factory.test.mjs`. Export schema: `docs/evidence-factory-export.schema.json`.

A Colosseum report is a neutral evidence report. Nothing here is a health, building or remediation finding.

## The picture

```
 job record + samples + AU/NZ switch
            │
            ▼
   facts (read from the record; missing = left out, never guessed)
            │
            ▼
 ┌──────────── each evidence atom ─────────────┐
 │ WHEN     does it apply?        (condition)  │
 │ CHECK    what does the record show?         │──► consistent with method
 │ BECAUSE  why it matters (own words)         │──► departs from method
 │ PROVE    what evidence would settle it      │──► cannot be determined ──► question, ranked
 │ PER      ≥1 primary source per jurisdiction │──► known limitation (what it can never show)
 │ SCORED   Beta belief from review outcomes   │
 └─────────────────────────────────────────────┘
            │
            ▼
   neutral JSON export: findings, questions, the sources behind every line
```

## The four readings (never pass or fail)

| Reading | Means |
| --- | --- |
| `consistent-with-method` | The record contains what the method expects for this point. |
| `departs-from-method` | The record shows something different from what the method expects. |
| `cannot-be-determined` | A fact is missing. The missing facts are listed and become questions. |
| `known-limitation` | A known unknown: what this kind of evidence cannot show, whatever the record says. |

Questions are ranked: core atoms first, then by how many findings one answer settles. Each question names
who most likely holds the answer (field technician, laboratory, assessor, job record).

## Rules enforced in code, not just written down

| Rule | Where | What happens if broken |
| --- | --- | --- |
| Every atom cites at least one PRIMARY source (government, standard, peer-reviewed, accreditation body) with a URL or DOI | `rules.ts validateLibrary()` | `assertLibrary()` throws; `runEvidenceFactory()` calls it first, so no output is produced |
| …and one for **each** jurisdiction it claims (AU, NZ) | same | same |
| No source of tier `llm` or `none`; professional-body and derivation sources may support but never carry an atom | same | same |
| Every source has a retrieval date and says what it supports | same | same |
| No verdict words (pass, fail, clear, safe, compliant, approved, certified) in atoms, source summaries or output | `rules.ts`, `verdict-words.mjs`, test | engine throws; test fails |
| No invented numbers: every threshold in a condition and every number in atom text appears in a cited source, or is plain counting (0, 1, 2) | test | test fails |
| Every fact an atom reads has a question to ask when it is missing | `rules.ts`, test | engine throws |
| Full-chain atoms never fall below the last round (`RATCHET_FLOOR`) | `scorecard.ts`, test | test fails |

Mutation check (deliberately broken variants, each run against the test file):

| Mutant | Caught |
| --- | --- |
| Engine skips the library rule | yes (1 test) |
| Rule stops requiring a primary source | yes (1) |
| Atom-level "llm tier" check removed alone | no: the source-level check reports the same breach |
| Both "llm tier" checks removed | yes (1) |
| A source relabelled `llm` | yes (18) |
| Verdict word inserted in an atom | yes (16) |
| Volume tolerance widened from 0.5 L to 5 L | yes (1) |
| NZ accreditation body set to NATA | yes (1) |
| Question order reversed | yes (2) |
| An atom deleted | yes (3, incl. the ratchet) |
| Export leaks the address | yes (1) |
| Impaction duration limit changed from 10 to 15 minutes (an invented number) | yes (2) |

## Ratchet record

Metric: **full-chain atoms** (WHEN + CHECK or LIMITATION + BECAUSE + PROVE + a primary source for each jurisdiction + a question for every fact).

| Round | Date | Full-chain atoms | AU | NZ | Primary sources fetched | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| Baseline (main @ 1b7b48e) | 18/12/2026 | **0** | 0 | 0 | not recorded | 16 integrity checks over 22 known-knowns. 11 checks rest on a published source, 5 on derivation only. No mechanism or verification fields, no AU/NZ switch, no ranked questions. The only source rule was "a published entry needs a URL" (no tier check). |
| Slice 1 | 20/12/2026 | **27** | 26 | 26 | 21 (all primary) | 9 air validity, 4 laboratory, 2 custody, 3 surface, 4 moisture, 5 interpretation (4 of them known unknowns). One AU-only and one NZ-only accreditation atom. |

Next round must beat 27 (raise `RATCHET_FLOOR` in the same change).

## Atoms by area

| Area | Atoms |
| --- | --- |
| Air validity (9) | outdoor reference same day and method; flow and time recorded; volume arithmetic (whole-litre rounding only); flow measured before and after; impaction time within ISO 16000-18's 1 to 10 minutes; conditions recorded; no disturbance; replicate at location; phases comparable (method, laboratory, analysis) |
| Laboratory (4) | NATA or ILAC signatory (AU); IANZ or ILAC signatory (NZ); method on the scope of accreditation; method named |
| Custody (2) | collector, hand-over, receiving laboratory, receipt time all recorded; times in order |
| Surface (3) | purpose recorded; linked to an inspection record; known unknown: a surface or dust result does not describe the air |
| Moisture (4) | readings recorded; what they measure stated; unaffected reference reading; moisture source identified |
| Interpretation (5) | rank-order basis (single pair is weak); known unknowns: no health-based numeric limit, minutes-on-one-day snapshot, hidden growth in cavities, dust qPCR index (ERMI) has no AU/NZ reference scale in these sources |

## Sources (21, all fetched 20/12/2026)

Government, Australia: WA Department of Health mould and dampness guidelines (2024); NSW Health mould fact sheet (2022); Department of Industry, Science and Resources page on NATA.
Government, New Zealand: MBIE building.govt.nz mould page; WorkSafe New Zealand mould after a natural event (2024).
Government, overseas: US HUD Healthy Homes Issues: Mold (2011); US EPA mold testing or sampling; WHO guidelines for indoor air quality: dampness and mould (2009).
Accreditation bodies: NATA ISO/IEC 17025 page; NATA ISO/IEC 17025 Life Sciences appendix (effective May 2026); IANZ about; IANZ directory; ILAC MRA and signatories.
Standards (scope pages only): ISO 16000-18:2011; ISO/IEC 17025:2017.
Peer-reviewed (via PubMed): Spicer and Gangloff 2008 (doi:10.1080/15459620701804717); MacIntosh et al. 2006 (PMID 16835164, DOI as recorded by PubMed 10.1080/10543400600760438); Hospodsky et al. 2015 (doi:10.1111/ina.12172); Dedesko and Siegel 2015 (doi:10.1186/s40168-015-0137-y); Vesper et al. 2025 (doi:10.1080/1040841X.2024.2344112); Täubel et al. 2016 (doi:10.1128/AEM.02785-15).

Full URLs, sections and what each supports are in `lib/evidence-factory/sources.ts`.

## Findings about the existing code (lib/integrity)

1. **Spore-trap duration (5 to 15 minutes), sampling conditions and freezing entries rest on the AIHA FAQ page.** The public page fetched today shows only a summary; the detail is behind a download form. These entries are UNVERIFIED by this round, and the AIHA is a professional body, not a primary source under this rule. No atom here uses a spore-trap duration range.
2. **KK-RAW-OVERLOAD cites an EMSL document.** EMSL is a commercial laboratory. Under the primary-source rule it can support but not carry a check.
3. **Five of the 16 checks rest on derivation only** (volume arithmetic, flow check, phase timing, incident window, count uncertainty). The arithmetic is sound, but there is no published source saying why it matters; slice 1 pairs each such atom with a primary source.
4. **The volume check allows a 5% difference** (`VOLUME_TOLERANCE = 0.05` in `checks.ts`). No fetched source gives that figure. The atom here allows whole-litre rounding only.
5. **KK-CUSTODY's citation title** names the NATA "ISO/IEC 17025 application document"; the file at that URL is the Life Sciences appendix. Clause 7.4 there covers container labelling; the collector-record requirements are in 7.3.1.
6. **No AU/NZ switch.** Accreditation is NATA-only by wording; a New Zealand job with an IANZ laboratory has no rule that recognises it.
7. **The Garwood (1936) source URL is a university course copy**, not the publisher's page.
8. No Colosseum engine code was found in the local RestoreAssist clone (files or branch history), although CLAUDE.md says the engine lives there.

## Where this should live

Pure TypeScript with no framework or database imports, like `lib/integrity`. It can move unchanged into the
shared engine once Phill decides its home (RestoreAssist, a shared package, or here).

## Owner GO needed (Phill)

1. **Engine home:** RestoreAssist, a shared package, or this repo. Both `lib/integrity` and `lib/evidence-factory` are ready to move.
2. **AIHA-based entries:** download the AIHA spore-trap FAQ document (behind a form) so the 5 to 15 minute range and related entries can be verified, or retire them.
3. **Volume tolerance:** keep the existing 5% (unsourced) or adopt whole-litre rounding everywhere.
4. **Review outcomes:** confirm that the four-model review on UNI-3776 is the "outcome" that scores atoms (calibration is built, nothing feeds it yet).
5. **Google Drive knowledge base:** connect the Drive folder that holds the standards so their clauses can be cited by number (never quoted) as the next source round.

## Next round (to beat 27)

- Map the 16 integrity checks onto atoms so there is one rule register.
- Add NZ-specific sources for laboratory scope (IANZ scope pages) and HASANZ registration of mould assessors.
- Feed moisture readings and surface-sample purpose from job records instead of extras.
- Show findings and questions on the job screen, and record review outcomes for calibration.
