// Known knowns (UNI-3607): the published facts and plain derivations the integrity checks rest on.
// Every entry names its source. Paid standards are cited by number and clause only; their text is
// never copied here. Bump KNOWN_KNOWNS_VERSION whenever an entry changes, so every export records
// which version of this library it was checked against.

export type KnownKnown = {
  id: string
  statement: string
  source: { kind: 'published' | 'derivation'; title: string; url?: string; section?: string; accessed: string }
}

export const KNOWN_KNOWNS_VERSION = '2026-12-18.1'

const ACCESSED = '2026-12-17'
const ACCESSED_18 = '2026-12-18'
const AIHA = { kind: 'published' as const, title: 'AIHA, FAQs about spore trap air sampling for mold for direct microscopical examination', url: 'https://www.aiha.org/education/guidance-documents/faqs-about-spore-trap-air-sampling-for-mold-for-direct-microscopical-examination', accessed: ACCESSED }
const HUD = { kind: 'published' as const, title: 'US HUD, Mold paper (2012)', url: 'https://www.hud.gov/sites/dfiles/HH/documents/HUD_Mold_Paper_Final_11-20-12.pdf', accessed: ACCESSED }
const derivation = (title: string) => ({ kind: 'derivation' as const, title, accessed: ACCESSED })

export const KNOWN_KNOWNS: KnownKnown[] = [
  { id: 'KK-NO-HEALTH-THRESHOLD', statement: 'No quantitative health-based guideline values exist for airborne mould, so a count cannot be read as a health finding.', source: { ...HUD, section: '2.4 and 3.1' } },
  { id: 'KK-OUTDOOR-CONTROL', statement: 'Indoor air samples are compared with contemporaneous outdoor samples taken by the same method.', source: { ...AIHA } },
  { id: 'KK-SINGLE-SAMPLE', statement: 'A single air sample cannot be taken as representative of an area; concentrations vary from room to room and over short periods.', source: { ...AIHA } },
  { id: 'KK-SPORE-TRAP-DURATION', statement: 'A typical spore-trap sample is collected for 5 to 15 minutes.', source: { ...AIHA } },
  { id: 'KK-IMPACTION-DURATION', statement: 'ISO 16000-18 covers short-term culturable sampling by impaction over 1 to 10 minutes.', source: { kind: 'published', title: 'ISO 16000-18:2011, Indoor air, Part 18: Detection and enumeration of moulds, Sampling by impaction (scope)', url: 'https://www.iso.org/standard/44325.html', accessed: ACCESSED } },
  { id: 'KK-VOLUME-ARITHMETIC', statement: 'Air volume sampled equals flow rate multiplied by sampling time.', source: derivation('Arithmetic: litres = litres per minute x minutes') },
  { id: 'KK-FLOW-CHECK', statement: 'The volume, and so any concentration, depends on the actual flow; a flow measured before and after sampling is the record of it.', source: derivation('Arithmetic on recorded flow; without a measured flow the volume is an assumption') },
  { id: 'KK-CONDITIONS', statement: 'Conditions to record at sampling time include HVAC operation, doors and windows open or closed, and activity near the sampler before and during sampling.', source: { ...AIHA } },
  { id: 'KK-DISTURBANCE', statement: 'Spore release usually depends on mechanical disturbance, and release from carpets and walls is a major source of variability in air samples.', source: { ...HUD, section: '1.0 and 2.4' } },
  { id: 'KK-FREEZING', statement: 'Spore-trap sampling for direct examination should not be used in freezing temperatures.', source: { ...AIHA } },
  { id: 'KK-CUSTODY', statement: 'A testing laboratory records the receipt and handling of each item it tests; an unbroken record from collector to laboratory links the result to the sample taken.', source: { kind: 'published', title: 'ISO/IEC 17025:2017, clause 7.4 (handling of test or calibration items), as applied by NATA', url: 'https://nata.com.au/files/2026/02/ISOIEC-17025-Application-Document-Effective-May26.pdf', accessed: ACCESSED } },
  { id: 'KK-ACCREDITATION', statement: 'Laboratory accreditation to ISO/IEC 17025 is granted per method; the scope of accreditation lists the methods covered.', source: { kind: 'published', title: 'NATA, ISO/IEC 17025 application document (effective May 2026)', url: 'https://nata.com.au/files/2026/02/ISOIEC-17025-Application-Document-Effective-May26.pdf', accessed: ACCESSED } },
  { id: 'KK-PHASE-TIMING', statement: 'Whether a sample is before, during or after work is set by when it was taken relative to the recorded work dates.', source: derivation('Comparison of the sample time with the job\'s recorded work start and completion times') },
  { id: 'KK-INCIDENT-WINDOW', statement: 'A sample taken before the reported incident date may relate to an earlier event.', source: derivation('Comparison of the sample date with the job\'s incident date') },
  { id: 'KK-RAW-OVERLOAD', statement: 'Raw counts above 500 are likely to involve extrapolation, and reported counts above 1,000,000 spores per cubic metre are interpreted with caution.', source: { kind: 'published', title: 'EMSL, Spore trap analysis; AIHA spore trap FAQ', url: 'https://www.emsl.com/PDFDocuments/Spore%20Trap%20Analysis.pdf', accessed: ACCESSED } },
  { id: 'KK-COUNT-UNCERTAINTY', statement: 'Counted particles follow counting statistics: the relative uncertainty of a raw count n is about 1 divided by the square root of n.', source: derivation('Poisson counting statistics') },
  { id: 'KK-METHODS-NOT-INTERCHANGEABLE', statement: 'No air sampler is a reference method, and results from different methods or laboratories are not interchangeable.', source: { ...HUD, section: '2.2 and 2.4' } },
  { id: 'KK-INDOOR-OUTDOOR-TYPES', statement: 'In buildings without mould problems, the types of mould found indoors are similar to those found outdoors.', source: { ...HUD, section: '2.4' } },
  { id: 'KK-CHRONOLOGY-ANCHORS', statement: 'A record can only be placed before, during or after an event when both the record and the event have a recorded date and, on the same day, a recorded time.', source: { kind: 'derivation', title: 'Comparison of each record\'s recorded date and time with the job\'s recorded incident, notification, work start and work completion dates', accessed: ACCESSED_18 } },
  { id: 'KK-BASELINE', statement: 'A comparison of conditions before and after work needs at least one record from before work started.', source: { kind: 'derivation', title: 'A before-and-after comparison has nothing to compare with when no record from before exists', accessed: ACCESSED_18 } },
  { id: 'KK-POISSON-INTERVAL', statement: 'The exact 95% interval for a Poisson count n runs from half the 2.5th percentile of chi-squared with 2n degrees of freedom to half the 97.5th percentile with 2n + 2 degrees of freedom.', source: { kind: 'published', title: 'F. Garwood, Fiducial limits for the Poisson distribution, Biometrika 28 (1936) 437-442', url: 'https://jhanley.biostat.mcgill.ca/bios601/Intensity-Rate/Garwood1936.pdf', accessed: ACCESSED_18 } },
  { id: 'KK-RATE-RATIO-INTERVAL', statement: 'An exact interval for the ratio of two Poisson rates comes from the binomial distribution of one count given the total, with a Clopper-Pearson interval for the proportion.', source: { kind: 'published', title: 'N. E. Breslow and N. E. Day, Statistical Methods in Cancer Research, Vol. II, The design and analysis of cohort studies, IARC Scientific Publications No. 82; C. J. Clopper and E. S. Pearson, Biometrika 26 (1934) 404-413', url: 'https://pubmed.ncbi.nlm.nih.gov/3329634/', accessed: ACCESSED_18 } },
]

export const knownKnown = (id: string) => {
  const kk = KNOWN_KNOWNS.find(k => k.id === id)
  if (!kk) throw new Error(`Unknown known-known id ${id}`)
  return kk
}
