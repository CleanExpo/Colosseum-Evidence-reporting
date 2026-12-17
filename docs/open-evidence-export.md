# Open evidence export

Colosseum can write a job's sampling evidence as open data: JSON, described by
[`open-evidence-export.schema.json`](open-evidence-export.schema.json), and a flat CSV of the
known unknowns. Any person or model can read it. Colosseum adds facts, provenance and gaps only.

**This is neutral evidence data.** It is not a health, safety or remediation finding, and it gives no
pass or fail. No numeric health-based guideline values exist for airborne mould (`KK-NO-HEALTH-THRESHOLD`).

## What is in it

| Field | What it holds |
|---|---|
| `schemaVersion` | The version of this format. |
| `notice` | The neutral-evidence statement above. |
| `generatedAt` | When the export was produced. |
| `knownKnownsVersion` | The version of the known-knowns library the samples were checked against. |
| `job` | Job reference and recorded dates. Address and client are only included when the user chooses. |
| `samples` | Each sample as recorded: method, location, time, phase, flow, time, volume, flow checks, conditions, chain of custody, laboratory and results by taxon. |
| `knownUnknowns` | One entry per thing the record does not show, cannot verify or makes non-comparable. Each cites the known-known it rests on. |
| `statistics` | Descriptive numbers with their inputs and formula: indoor/outdoor total ratio and Spearman rank order of shared taxa against each same-day, same-method outdoor sample. |
| `chronology` | Every record (samples, plus any readings, photos, work records and documents supplied) placed against the job's incident, notification, work start and work completion dates, in one of six classes: pre-incident, post-incident-pre-works, during-works, post-works, cannot-place (with the reason) or undated. Sequence problems are listed as known unknowns. Order only: it never says what caused anything. |
| `uncertainty` | Every raw count, air concentration and indoor/outdoor rate ratio with its exact 95% interval, or a note saying why it is not calculated. A value never appears without one or the other. |
| `knownKnowns` | The library: each fact with its source, section and the date it was read. |

## Known-unknown kinds

- `not-recorded`: the record does not contain it.
- `cannot-verify`: the record has it, but nothing in the record allows it to be checked.
- `not-comparable`: the record shows a difference that stops a like-for-like comparison.
- `needs-explanation`: the record shows something a reader would need explained before relying on it.

## What it never contains

No pass or fail, no score, no rating of a person or business, no conclusion about the building. The
same inputs always produce the same output. The checks are fixed code, not AI.

## Checks in this version

| Code | Rests on |
|---|---|
| NO_OUTDOOR_CONTROL | KK-OUTDOOR-CONTROL (AIHA) |
| SINGLE_SAMPLE_AT_LOCATION | KK-SINGLE-SAMPLE (AIHA) |
| DURATION_OUTSIDE_METHOD_RANGE | KK-SPORE-TRAP-DURATION (AIHA), KK-IMPACTION-DURATION (ISO 16000-18 scope) |
| VOLUME_DOES_NOT_MATCH_FLOW_AND_TIME, VOLUME_CANNOT_BE_VERIFIED | KK-VOLUME-ARITHMETIC |
| NO_FLOW_CHECK | KK-FLOW-CHECK |
| CONDITIONS_NOT_RECORDED | KK-CONDITIONS (AIHA) |
| DISTURBANCE_RECORDED | KK-DISTURBANCE (HUD) |
| BELOW_FREEZING_FOR_METHOD | KK-FREEZING (AIHA) |
| CHAIN_OF_CUSTODY_GAP | KK-CUSTODY (ISO/IEC 17025 clause 7.4) |
| METHOD_ACCREDITATION_NOT_SHOWN | KK-ACCREDITATION (NATA) |
| PHASE_DOES_NOT_MATCH_JOB_DATES | KK-PHASE-TIMING |
| OUTSIDE_INCIDENT_WINDOW | KK-INCIDENT-WINDOW |
| RAW_COUNT_EXTRAPOLATED | KK-RAW-OVERLOAD (EMSL, AIHA) |
| LOW_COUNT_HIGH_UNCERTAINTY | KK-COUNT-UNCERTAINTY |
| PHASES_NOT_COMPARABLE | KK-METHODS-NOT-INTERCHANGEABLE (HUD) |

The engine code is in `lib/integrity/` and has no framework or database imports, so it can move into
the RestoreAssist engine (UNI-3607) unchanged.

## Uncertainty methods

- Raw counts: exact (Garwood) Poisson 95% interval (KK-POISSON-INTERVAL).
- Concentration: raw count divided by (share of the sample counted x volume in cubic metres), with the count interval divided by the same amount. The share of a spore-trap trace read must be stated by the lab (`results.analysedFraction`); it is never assumed. A culturable plate counts as the whole sample, and positive-hole correction is not applied. Only counting uncertainty is included: flow, volume and collection-efficiency errors are not.
- Indoor/outdoor rate ratio: exact conditional (Clopper-Pearson) interval for the ratio of two Poisson rates (KK-RATE-RATIO-INTERVAL). Not calculated across methods or days. When the outdoor count is zero there is no single value and no finite upper bound, and the note says so.

## Changelog

- 0.2.0 (18/12/2026): adds `chronology` and `uncertainty`, `job.notificationDate` and `samples[].results.analysedFraction`. Known-knowns library 2026-12-18.1 adds KK-CHRONOLOGY-ANCHORS, KK-BASELINE, KK-POISSON-INTERVAL and KK-RATE-RATIO-INTERVAL.
- 0.1.0 (17/12/2026): first version: samples, known unknowns, descriptive statistics and the known-knowns library.
