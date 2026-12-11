// Copy that must read the same on every screen (UNI-3892). Change it here, not in a component.
// tests/unit/wording-guard.test.mjs checks the neutral line byte for byte.
export const NEUTRAL_REPORT_LINE = 'This is a neutral evidence report. It is not a final report, and it is not a health, clearance or compliance finding.'

export const PRICE_LINE = 'A$660 per report, or A$440 for RestoreAssist customers. Includes the first finalised report and five revisions.'
export const PRICING_STATUS = 'Pricing is not yet open for purchase.'
export const GST_NOTE = 'GST status to be confirmed.'
export const NOT_YET_OPEN = 'Not yet open'

// Founder messaging (DONE.md M1 to M4). M2 is the founder's experience, not a measured statistic.
export const MESSAGE = {
  who: 'Restoration contractors, loss adjusters, insurers, property and strata managers, and building owners who are handed expert reports and must act on them.',
  goal: 'Understand a report, see how it reached its conclusions, and turn it into the next task or a scope of works.',
  time: 'In our experience, reading a report and turning it into a scope of works can take anywhere from 2 to 40 hours. This is our industry experience, not a measured statistic.',
  gap: 'There is no clear method in the industry to check whether a report’s data is true, correct, right for the event, cross-referenced against known data, and not copied from an old report.',
  method: 'Every finding is checked against the records you provide, and shows its support, its conflicts and its gaps.',
} as const
