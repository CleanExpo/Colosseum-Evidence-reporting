// Evidence map (UNI-3607): evidence a careful reader would expect for each kind of work in the records.
//
// The research trials found every conflict but missed evidence that should have been there and was not. A record
// never announces what is absent, so this list asks. When the records mention a topic, the map must either point to
// the evidence or name it as missing (check.ts refuses the map until it does).
//
// These are prompts for questions, not findings. They come from general trade knowledge and cite no source, so they
// must never be shown as a fact about the job or as a requirement of any standard. Checks that rest on published
// sources live in lib/evidence-factory.
import type { EvidenceRecord } from './records'
import type { SourceRef } from './types'

export type ExpectedItem = {
  id: string
  /** The words in a record that bring the topic up. */
  when: RegExp
  expect: string
  ask: string
  holder: string
  withoutIt: string
}

export const EXPECTED_BASIS = 'General trade knowledge. A prompt for a question, not a finding about this job.'

export const EXPECTED: readonly ExpectedItem[] = [
  { id: 'event-start', when: /\b(leak\w*|drip\w*|burst|flood\w*|ingress|water (?:damage|entry|coming))\b/i, expect: 'when the water event began, as distinct from when it was noticed', ask: 'What shows when the water started, and when was the area last seen dry?', holder: 'the occupant or property manager', withoutIt: 'how long materials were wet' },
  { id: 'cause-basis', when: /\b(caus\w+|defect\w*|due to|result of)\b/i, expect: 'the inspection or test behind each stated cause', ask: 'What inspection or test supports the stated cause?', holder: 'the person who stated the cause', withoutIt: 'whether the stated cause is right' },
  { id: 'repair-test', when: /\b(repair\w*|resealed|new seal|reconnected|new cover)\b/i, expect: 'a test or inspection after the repair, with its result', ask: 'Was the repair tested or seen in use or in rain afterwards, and with what result?', holder: 'the repairer', withoutIt: 'whether the water entry has stopped' },
  { id: 'dry-target', when: /\b(drying|dehumidifiers?|moisture (?:readings?|content)|pin (?:meter|reading))\b/i, expect: 'the target reading for each wet material and what it was based on', ask: 'What reading was the target for each material, and who set it?', holder: 'the drying technician', withoutIt: 'whether a reading shows the material was dry' },
  { id: 'dry-final', when: /\b(drying|dehumidifiers?|moisture (?:readings?|content)|pin (?:meter|reading))\b/i, expect: 'a last reading for every material recorded as wet', ask: 'What was the last reading for each material that got wet, and when was it taken?', holder: 'the drying technician', withoutIt: 'the condition of materials that have no last reading' },
  { id: 'air-outdoor', when: /\b(air samples?|cassettes?|spore traps?)\b/i, expect: 'an outdoor air sample from each sampling visit', ask: 'Was an outdoor air sample taken on each sampling visit?', holder: 'the person who took the samples', withoutIt: 'what the outdoor air was like when each indoor sample was taken' },
  { id: 'power-restored', when: /\b(isolated? (?:the )?(?:[\w-]+ ){0,4}(?:circuit|power|sockets?|supply)|power[- ]?points?|breaker)\b/i, expect: 'an electrical check of wetted or isolated outlets before use', ask: 'Who checked the wetted or isolated outlets before use, when, and with what result?', holder: 'the electrician', withoutIt: 'the recorded state of those outlets when they went back into use' },
  { id: 'cost-decision', when: /\b(invoice\w*|billed)\b/i, expect: 'the payer’s decision on each cost claimed', ask: 'Which costs have been submitted, accepted, declined or paid?', holder: 'the insurer or whoever is asked to pay', withoutIt: 'which costs the payer has agreed to' },
  { id: 'cost-basis', when: /\b(invoice\w*|billed|\$\s?\d)/i, expect: 'papers behind each amount claimed, billed or valued', ask: 'What papers support each amount claimed, billed or valued?', holder: 'whoever stated the amount', withoutIt: 'whether each amount can be checked' },
  { id: 'who-is-responsible', when: /\b(strata|body corporate|owners corporation|landlord|tenant|lease|lot \d+)\b/i, expect: 'the plan, lease, by-law or agreement that says who is responsible for the affected part', ask: 'Which document says who is responsible for the affected part of the building?', holder: 'the property or body corporate manager', withoutIt: 'who is responsible for the affected part' },
  { id: 'scope-done', when: /\b(scope of work|work scope|remediation scope|scope issued)\b/i, expect: 'a completion record for each step in the scope', ask: 'Which record shows each step in the scope was done?', holder: 'the contractor', withoutIt: 'which steps in the scope were carried out' },
  { id: 'photos-supplied', when: /\b(photo\w*|camera)\b/i, expect: 'the photos themselves, with their times', ask: 'Can the photos named in the records be supplied, with their original times?', holder: 'the person who took them', withoutIt: 'what the photos show, beyond what the notes say about them' },
]

export type RaisedItem = ExpectedItem & { raisedAt: SourceRef; words: string }

/** The items these records bring up, each with the first place they do. */
export function expectedEvidence(records: readonly EvidenceRecord[], items: readonly ExpectedItem[] = EXPECTED): RaisedItem[] {
  return items.flatMap(item => {
    for (const r of records) for (const p of r.pages) for (let i = 0; i < p.lines.length; i++) {
      const m = p.lines[i].match(item.when)
      if (m) return [{ ...item, raisedAt: { record: r.ref, page: p.page, line: i + 1 }, words: m[0] }]
    }
    return []
  })
}
