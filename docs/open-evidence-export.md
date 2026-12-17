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
