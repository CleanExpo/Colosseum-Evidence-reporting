# Evidence map: foundations

Ticket UNI-3607, promise PM-104. Code: `lib/evidence-map/`. Tests: `tests/unit/evidence-map.test.mjs`.

An evidence map holds what the records say, where they disagree, what they do not show, and the questions asked of them. This module is the part that does not need an AI: it holds the map, checks it, and refuses it when a rule is broken.

**Nothing in the app uses it yet.** There is no screen, route or stored data. No client uses it until the method passes on three new made-up jobs.

## What it does

| Step | File | What it does |
|---|---|---|
| Read | `records.ts` | Splits extracted text into pages and numbered lines. A page with no text is reported, so a scan is not mistaken for a blank page. |
| Map | `types.ts`, `links.ts` | Statements, sums, conflicts, gaps, explanations, questions, answers and attempts to steer the reader. Links are worked out from these. |
| Check | `check.ts`, `arithmetic.ts` | Refuses a quote that is not in the record, a wrong page or line, a wrong sum, a one-sided conflict, an answer with nothing behind it and a gap with no question. |
| Expect | `expected.ts` | Lists evidence each kind of work should leave behind. The map must show it or name it as missing. |
| Connect | `connect.ts` | Runs the evidence factory's checks on samples in the map and adds the results. |
| Show | `mermaid.ts`, `export.ts` | Draws disputes, gaps and checks. Writes a JSON file for a client's own AI. |

## Errors and review items

An **error** stops the map from being used. A **review item** is a sentence a person or a second AI must read beside its source, for example where a record says "could" and the statement does not. The program can see that risk but cannot judge it, so review items are listed in the export and never cleared by code.

## What it cannot do

- It does not read records and write findings. Something else must fill the map. In the trials an AI did that.
- It does not read PDFs. It takes text, with a form feed between pages. PDF reading is meant to come from the existing private engine, not a second copy.
- It cannot tell whether a gap marked as covering an expected item really does. A reader must.
- It cannot tell whether a sample was left out of the map. The checks treat a sample that is not mapped as not recorded, so every export with samples carries a review item saying so.
- The expected-evidence list comes from general trade knowledge and cites no source. Its entries are prompts for questions and must not be shown as facts or as requirements of any standard.

## What the tests show

The fixtures are the three made-up jobs from the research trials of 29 December 2026, with the maps the trials produced. On those maps every quote, line and sum holds. The expected-evidence step names five points the trial maps left out, including the missing outdoor air sample in the third job. The connected checks find the volume errors in jobs two and three.

The list was written after those trials were scored. This shows the step works as built. It is not a new trial result, and only new jobs can show whether the method now finds what it missed.
