// Evidence factory (UNI-3607), slice 1: the evidence atoms.
//
// Each atom is one check on sampling evidence, in Colosseum's own words, resting on at least one primary
// source in sources.ts that was fetched and read. The wording is neutral: an atom says whether the record is
// consistent with what the method expects, departs from it, or cannot be determined from this evidence. It
// never says anything about the building, the work, a person's health or a standard being met.
//
// Numbers appear only where a fetched source gives them (ISO 16000-18's 1 to 10 minutes) or where they are
// arithmetic (whole-litre rounding, three shared taxa for a rank correlation). Everything else is qualitative,
// or is stated as a known unknown.
import type { Condition, EvidenceAtom } from './types'

const BOTH = ['AU', 'NZ'] as const
const indoorAir: Condition = { all: [{ fact: 'sample.isAir', op: 'eq', value: true }, { fact: 'sample.setting', op: 'eq', value: 'indoor' }] }
const anyAir: Condition = { fact: 'sample.isAir', op: 'eq', value: true }
const surface: Condition = { fact: 'sample.isSurface', op: 'eq', value: true }
const jobHasSamples: Condition = { fact: 'job.hasSamples', op: 'eq', value: true }
const jobHasAir: Condition = { fact: 'job.hasAirSamples', op: 'eq', value: true }
const always: Condition = { fact: 'sample.type', op: 'known' }

export const ATOMS: readonly EvidenceAtom[] = [
  // ---------------------------------------------------------------- air sample validity
  {
    id: 'air.outdoor-reference@1', area: 'air-validity', scope: 'sample', jurisdictions: BOTH, weight: 'core',
    title: 'Indoor air sample has a same-day outdoor reference by the same method',
    appliesWhen: indoorAir,
    check: { fact: 'air.outdoorReferenceSameDayMethod', op: 'eq', value: true },
    says: {
      consistent: 'An outdoor sample by the same method on the same day is recorded, so this indoor result has a reference to be read beside.',
      inconsistent: 'No outdoor sample by the same method on the same day is recorded, so this indoor result has nothing contemporaneous to be read beside.',
      undetermined: 'Whether an outdoor reference was taken cannot be determined from this evidence.',
    },
    mechanism: 'Outdoor air is the usual source of most indoor spores, and outdoor levels move with season and weather. An indoor figure only means something beside outdoor air taken the same way at the same time; a figure from another day or another sampler reflects different air.',
    verification: { method: 'Find an outdoor sample in the record with the same method and the same recorded day.', criterion: 'An outdoor sample, by the same method, on the same recorded day, with its own volume and conditions recorded.' },
    sources: ['hud-mold-2011', 'macintosh-2006'],
  },
  {
    id: 'air.volume-inputs@1', area: 'air-validity', scope: 'sample', jurisdictions: BOTH, weight: 'core',
    title: 'Flow rate and sampling time are recorded',
    appliesWhen: anyAir,
    check: { all: [{ fact: 'air.flowLpm', op: 'gt', value: 0 }, { fact: 'air.durationMin', op: 'gt', value: 0 }] },
    says: {
      consistent: 'Flow rate and sampling time are recorded, so the sampled volume can be worked out from the record.',
      inconsistent: 'A flow rate or sampling time of zero or less is recorded, which cannot describe a sample that was collected.',
      undetermined: 'The sampled volume cannot be worked out, because the flow rate or the sampling time is not recorded.',
    },
    mechanism: 'Every air concentration is a count divided by a volume, and the volume is flow multiplied by time. Sampler design and flow rate change what is collected, so without both figures the concentration rests on an assumption.',
    verification: { method: 'Read the flow rate and the run time from the field sheet or laboratory request.', criterion: 'Both recorded for the sample, in units that can be multiplied.' },
    sources: ['hud-mold-2011', 'iso-16000-18'],
  },
  {
    id: 'air.volume-arithmetic@1', area: 'air-validity', scope: 'sample', jurisdictions: BOTH, weight: 'core',
    title: 'Recorded volume agrees with flow rate multiplied by sampling time',
    appliesWhen: { all: [anyAir, { fact: 'air.flowLpm', op: 'known' }, { fact: 'air.durationMin', op: 'known' }] },
    check: { fact: 'air.volumeArithmeticMatches', op: 'eq', value: true },
    says: {
      consistent: 'The recorded volume agrees with flow rate multiplied by sampling time, to the nearest litre.',
      inconsistent: 'The recorded volume does not agree with flow rate multiplied by sampling time, so either a figure was written down wrongly or the sample ran differently from the record.',
      undetermined: 'No volume is recorded to compare with flow rate multiplied by sampling time.',
    },
    mechanism: 'A laboratory converts a count to a concentration with the volume it is given. If the given volume and the field figures disagree, the reported concentration is scaled by whichever figure is wrong.',
    verification: { method: 'Multiply the recorded flow rate by the recorded time and compare with the volume on the laboratory report.', criterion: 'The two agree to the nearest whole litre; any other difference is explained in the record.' },
    sources: ['hud-mold-2011', 'nata-17025-life-sciences-2026'],
  },
  {
    id: 'air.flow-check@1', area: 'air-validity', scope: 'sample', jurisdictions: BOTH, weight: 'supporting',
    title: 'Flow was measured before and after sampling',
    appliesWhen: anyAir,
    check: { all: [{ fact: 'air.flowCheckPre', op: 'known' }, { fact: 'air.flowCheckPost', op: 'known' }] },
    says: {
      consistent: 'A measured flow before and after sampling is recorded.',
      undetermined: 'No measured flow before and after sampling is recorded, so the flow used for the volume is a setting, not a measurement.',
    },
    mechanism: 'A pump setting is not the flow it delivers. A flow measured before and after sampling is the only record of what actually went through the sampler, and a change between the two shows the flow drifted during the run.',
    verification: { method: 'Look for pre- and post-sampling flow readings and the device used to take them.', criterion: 'Both readings recorded for the sample.' },
    sources: ['hud-mold-2011', 'nata-17025-life-sciences-2026'],
  },
  {
    id: 'air.impaction-duration@1', area: 'air-validity', scope: 'sample', jurisdictions: BOTH, weight: 'supporting',
    title: 'Culturable impaction sample ran within the period the method describes',
    appliesWhen: { fact: 'sample.type', op: 'eq', value: 'air-culturable-impaction' },
    check: { all: [{ fact: 'air.durationMin', op: 'gte', value: 1 }, { fact: 'air.durationMin', op: 'lte', value: 10 }] },
    says: {
      consistent: 'The sampling time is within the 1 to 10 minutes the impaction method describes.',
      inconsistent: 'The sampling time is outside the 1 to 10 minutes the impaction method describes, so the result was not collected the way the method expects.',
      undetermined: 'The sampling time is not recorded, so it cannot be compared with the method.',
    },
    mechanism: 'Impaction onto agar is designed as short-term sampling. Run too long, the agar dries and colonies crowd and merge; run too short, little is collected. Either way the count no longer reflects the method.',
    verification: { method: 'Compare the recorded run time with the period in the method scope.', criterion: 'Run time recorded and within 1 to 10 minutes.' },
    sources: ['iso-16000-18'],
  },
  {
    id: 'air.conditions-recorded@1', area: 'air-validity', scope: 'sample', jurisdictions: BOTH, weight: 'core',
    title: 'Conditions at sampling time are recorded',
    appliesWhen: anyAir,
    check: { all: [
      { fact: 'air.hvacOperating', op: 'known' }, { fact: 'air.doorsWindows', op: 'known' },
      { fact: 'air.activityNearSampler', op: 'known' }, { fact: 'air.airFiltrationRunning', op: 'known' },
    ] },
    says: {
      consistent: 'Ventilation, doors and windows, activity near the sampler and air filtration are all recorded.',
      undetermined: 'Some conditions at sampling time are not recorded, so it cannot be determined what the air was doing when the sample was taken.',
    },
    mechanism: 'Ventilation, open doors and windows, people moving and air filtration all change how many particles are airborne at a moment. Without them on record, two samples cannot be compared and a high or low figure has no context.',
    verification: { method: 'Read the field sheet for each condition.', criterion: 'Each of the four conditions recorded for the sample.' },
    sources: ['hospodsky-2015', 'hud-mold-2011'],
  },
  {
    id: 'air.undisturbed@1', area: 'air-validity', scope: 'sample', jurisdictions: BOTH, weight: 'supporting',
    title: 'No activity near the sampler is recorded',
    appliesWhen: { all: [anyAir, { fact: 'air.activityNearSampler', op: 'known' }] },
    check: { fact: 'air.activityNone', op: 'eq', value: true },
    says: {
      consistent: 'The record states there was no activity near the sampler.',
      inconsistent: 'Activity near the sampler is recorded, so the result reflects disturbed air and is not directly comparable with samples taken undisturbed.',
    },
    mechanism: 'Occupancy and disturbance re-suspend settled particles and release spores from carpets and walls. A disturbed sample measures the disturbance as much as the room.',
    verification: { method: 'Read the activity entry on the field sheet.', criterion: 'Activity recorded as none, or the disturbance described so the result is read as a disturbed sample.' },
    sources: ['hospodsky-2015', 'hud-mold-2011'],
  },
  {
    id: 'air.replicate@1', area: 'air-validity', scope: 'sample', jurisdictions: BOTH, weight: 'supporting',
    title: 'More than one sample at the location that day by the same method',
    appliesWhen: indoorAir,
    check: { fact: 'air.replicatesAtLocationSameDay', op: 'gte', value: 2 },
    says: {
      consistent: 'More than one sample by this method is recorded at this location on this day.',
      inconsistent: 'This is the only sample by this method at this location on this day, so its result cannot be told apart from short-term variation.',
    },
    mechanism: 'Airborne concentrations differ from room to room and over short periods. One sample is one moment; a second at the same place shows how much the figure moves on its own.',
    verification: { method: 'Count samples in the record with the same location, method and day.', criterion: 'Two or more.' },
    sources: ['hud-mold-2011', 'wa-health-mould-2024'],
  },
  {
    id: 'air.phase-comparable@1', area: 'air-validity', scope: 'sample', jurisdictions: BOTH, weight: 'core',
    title: 'Samples from other phases at this location used the same method, laboratory and analysis',
    appliesWhen: { all: [anyAir, { fact: 'air.otherPhaseSamplesAtLocation', op: 'gte', value: 1 }] },
    check: { fact: 'air.otherPhaseSameMethodAndLab', op: 'eq', value: true },
    says: {
      consistent: 'Samples at this location in other phases used the same method, laboratory and analysis method, so a before-and-after comparison is like with like.',
      inconsistent: 'Samples at this location in other phases differ in method, laboratory or analysis method, so their results are not directly comparable with this one.',
      undetermined: 'The laboratory or analysis method is not recorded for every sample at this location, so it cannot be determined whether the phases are comparable.',
    },
    mechanism: 'No air sampler is a reference method, and culture, microscopy and PCR results often disagree. A change between phases measured by different methods or laboratories may be a change in method, not in the air.',
    verification: { method: 'Compare method, laboratory and analysis method across the phases at the location.', criterion: 'All three match across the phases being compared.' },
    sources: ['hud-mold-2011', 'spicer-2008'],
  },

  // ---------------------------------------------------------------- laboratory
  {
    id: 'lab.accreditation-au@1', area: 'laboratory', scope: 'sample', jurisdictions: ['AU'], weight: 'core',
    title: 'Laboratory is accredited by NATA or another ILAC signatory (Australia)',
    appliesWhen: always,
    check: { fact: 'lab.accreditationBodyRecognised', op: 'eq', value: true },
    says: {
      consistent: 'The laboratory is recorded as accredited by NATA, or by another signatory to the ILAC arrangement.',
      inconsistent: 'The accreditation body recorded for the laboratory is not NATA and is not shown to be an ILAC signatory.',
      undetermined: 'No accreditation body is recorded for the laboratory.',
    },
    mechanism: "NATA's authority to accredit laboratories is recognised by the Australian Government, and state health guidance asks for NATA-accredited analysis. Signatories to the ILAC arrangement accept each other's accredited results, so an overseas laboratory accredited by a signatory is in the same position.",
    verification: { method: "Search the laboratory in NATA's organisation search, or the accrediting body in the ILAC signatory search.", criterion: 'The laboratory is listed by NATA or by an ILAC signatory body.' },
    sources: ['au-industry-nata', 'wa-health-mould-2024', 'ilac-mra'],
  },
  {
    id: 'lab.accreditation-nz@1', area: 'laboratory', scope: 'sample', jurisdictions: ['NZ'], weight: 'core',
    title: 'Laboratory is accredited by IANZ or another ILAC signatory (New Zealand)',
    appliesWhen: always,
    check: { fact: 'lab.accreditationBodyRecognised', op: 'eq', value: true },
    says: {
      consistent: 'The laboratory is recorded as accredited by IANZ, or by another signatory to the ILAC arrangement.',
      inconsistent: 'The accreditation body recorded for the laboratory is not IANZ and is not shown to be an ILAC signatory.',
      undetermined: 'No accreditation body is recorded for the laboratory.',
    },
    mechanism: "IANZ is the accreditation service of New Zealand's statutory Accreditation Council. Signatories to the ILAC arrangement accept each other's accredited results, so a laboratory accredited by another signatory, such as NATA, is in the same position.",
    verification: { method: 'Look for the IANZ symbol on the laboratory report, or the accrediting body in the ILAC signatory search.', criterion: 'The laboratory is accredited by IANZ or by an ILAC signatory body.' },
    sources: ['ianz-about', 'ilac-mra'],
  },
  {
    id: 'lab.method-on-scope@1', area: 'laboratory', scope: 'sample', jurisdictions: BOTH, weight: 'core',
    title: "The analysis method is on the laboratory's scope of accreditation",
    appliesWhen: always,
    check: { fact: 'lab.methodOnScope', op: 'eq', value: 'yes' },
    says: {
      consistent: "The analysis method is recorded as listed on the laboratory's scope of accreditation.",
      inconsistent: "The analysis method is recorded as not listed on the laboratory's scope of accreditation, so this result sits outside the accreditation.",
      undetermined: "The record does not show whether this analysis method is on the laboratory's scope of accreditation.",
    },
    mechanism: 'Accreditation is granted method by method, not to a laboratory as a whole. An accredited laboratory can still report a method it is not accredited for, and NATA criteria restrict reporting a concentration to determinants on the scope.',
    verification: { method: "Read the laboratory's published scope and find the method used for this sample.", criterion: 'The method appears on the scope current at the analysis date.' },
    sources: ['nata-17025', 'nata-17025-life-sciences-2026', 'iso-iec-17025', 'ianz-directory'],
  },
  {
    id: 'lab.method-named@1', area: 'laboratory', scope: 'sample', jurisdictions: BOTH, weight: 'supporting',
    title: 'The analysis method is named on the result',
    appliesWhen: always,
    check: { fact: 'lab.analysisMethod', op: 'known' },
    says: {
      consistent: 'The analysis method is named.',
      undetermined: 'The analysis method is not named, so the result cannot be placed beside results from other methods.',
    },
    mechanism: 'Culture counts only what grows on the medium used, microscopy counts spores whether alive or not, and PCR measures DNA. The same air gives different numbers by each, so a number without its method cannot be compared with anything.',
    verification: { method: 'Read the method line on the laboratory report.', criterion: 'Method named for the sample.' },
    sources: ['hud-mold-2011'],
  },

  // ---------------------------------------------------------------- custody
  {
    id: 'custody.complete@1', area: 'custody', scope: 'sample', jurisdictions: BOTH, weight: 'core',
    title: 'Chain of custody names the collector, hand-over, receiving laboratory and receipt time',
    appliesWhen: always,
    check: { all: [
      { fact: 'custody.collector', op: 'known' }, { fact: 'custody.relinquishedAt', op: 'known' },
      { fact: 'custody.receivedByLab', op: 'known' }, { fact: 'custody.receivedAt', op: 'known' },
    ] },
    says: {
      consistent: 'The chain of custody records the collector, the hand-over time, the receiving laboratory and the receipt time.',
      undetermined: 'The chain of custody has gaps, so the result cannot be linked with certainty to the sample that was taken.',
    },
    mechanism: 'A result is only as good as the link between the sample taken and the sample tested. Laboratory accreditation criteria ask collectors to record date, time, location, labelling and transport, so each hand-over is on paper.',
    verification: { method: 'Read the chain-of-custody form and the laboratory receipt record.', criterion: 'All four entries present for the sample.' },
    sources: ['nata-17025-life-sciences-2026', 'iso-iec-17025'],
  },
  {
    id: 'custody.time-order@1', area: 'custody', scope: 'sample', jurisdictions: BOTH, weight: 'core',
    title: 'Collection, hand-over and receipt are in time order',
    appliesWhen: always,
    check: { fact: 'custody.inTimeOrder', op: 'eq', value: true },
    says: {
      consistent: 'Collection, hand-over and laboratory receipt are recorded in that order.',
      inconsistent: 'The recorded times are out of order (a sample handed over or received before it was collected or handed over), so at least one entry is wrong.',
      undetermined: 'Not all three times are recorded, so their order cannot be checked.',
    },
    mechanism: 'Times that run backwards cannot describe one physical sample moving from site to laboratory. It points to a transcription error, a mislabelled sample or a record written after the event.',
    verification: { method: 'Compare the collection, hand-over and receipt times.', criterion: 'Each time is at or after the one before it.' },
    sources: ['nata-17025-life-sciences-2026', 'iso-iec-17025'],
  },

  // ---------------------------------------------------------------- surface sampling
  {
    id: 'surface.purpose@1', area: 'surface', scope: 'sample', jurisdictions: BOTH, weight: 'core',
    title: 'The purpose of the surface sample is recorded',
    appliesWhen: surface,
    check: { fact: 'surface.purpose', op: 'known' },
    says: {
      consistent: 'The question this surface sample was meant to answer is recorded.',
      undetermined: 'The purpose of this surface sample is not recorded, so its result cannot be read against the question it was taken to answer.',
    },
    mechanism: 'A surface sample answers a narrow question about one spot: is this growth, or did cleaning remove it. Read without its question, the same result can be made to support opposite stories.',
    verification: { method: 'Read the sampling plan or field note for the sample.', criterion: 'A stated purpose for the sample.' },
    sources: ['wa-health-mould-2024', 'us-epa-mold-testing'],
  },
  {
    id: 'surface.inspection-linked@1', area: 'surface', scope: 'sample', jurisdictions: BOTH, weight: 'supporting',
    title: 'The surface sample is linked to an inspection record',
    appliesWhen: surface,
    check: { fact: 'surface.inspectionRecordLinked', op: 'eq', value: true },
    says: {
      consistent: 'The surface sample is linked to an inspection record of what was sampled.',
      inconsistent: 'The surface sample is not linked to any inspection record, so what was sampled cannot be seen.',
      undetermined: 'The record does not show whether the surface sample is linked to an inspection record.',
    },
    mechanism: 'Government guidance puts inspection of surfaces first and sampling second, and mould is not always visible, so the record of what was looked at matters as much as the result. A photo and location of the sampled spot lets anyone see what the result describes.',
    verification: { method: 'Find the photo and location record for the sample.', criterion: 'A linked photo or inspection entry naming the sampled spot.' },
    sources: ['nsw-health-mould-2022', 'wa-health-mould-2024', 'us-epa-mold-testing', 'worksafe-nz-mould-2024'],
  },
  {
    id: 'surface.not-air@1', area: 'surface', scope: 'sample', jurisdictions: BOTH, weight: 'supporting',
    title: 'A surface or dust result does not describe the air',
    appliesWhen: surface,
    says: { limitation: 'This surface or dust result describes the sampled spot. It cannot show what was in the air, because surface, dust and air samples show different moulds and correlate weakly.' },
    mechanism: 'What settles or grows on a surface is not what stays airborne. Collection from dust also depends on the surface type and humidity, so a surface figure cannot be converted into an air figure.',
    verification: { method: 'Check that no air conclusion is drawn from this sample.', criterion: 'The result is reported for the spot sampled only.' },
    sources: ['hud-mold-2011'],
  },

  // ---------------------------------------------------------------- moisture context
  {
    id: 'moisture.readings@1', area: 'moisture', scope: 'job', jurisdictions: BOTH, weight: 'core',
    title: 'Moisture readings of the affected materials are in the record',
    appliesWhen: jobHasSamples,
    check: { fact: 'moisture.readingsRecorded', op: 'eq', value: true },
    says: {
      consistent: 'Moisture readings of the affected materials are in the record.',
      inconsistent: 'No moisture readings are in the record, so the samples have no moisture context.',
      undetermined: 'The record does not show whether moisture readings were taken.',
    },
    mechanism: 'Mould grows where there is moisture. A sample result without the moisture picture cannot be linked to a cause, and the guidance from both countries uses moisture readings to find and confirm dampness.',
    verification: { method: 'Find the moisture readings, with locations and the meter used.', criterion: 'Readings of the affected materials in the record.' },
    sources: ['wa-health-mould-2024', 'worksafe-nz-mould-2024', 'who-dampness-mould-2009'],
  },
  {
    id: 'moisture.parameter@1', area: 'moisture', scope: 'job', jurisdictions: BOTH, weight: 'supporting',
    title: 'The moisture readings say what they measure',
    appliesWhen: { all: [jobHasSamples, { fact: 'moisture.readingsRecorded', op: 'eq', value: true }] },
    check: { fact: 'moisture.parameterKind', op: 'in', value: ['material', 'surface', 'air-relative-humidity', 'equilibrium-relative-humidity'] },
    says: {
      consistent: 'The moisture readings state what they measure.',
      inconsistent: 'The moisture readings mix different kinds of measurement, so they cannot be read on one scale.',
      undetermined: 'The record does not say whether the readings measure moisture in the material, at the surface or in the air.',
    },
    mechanism: 'Moisture in the air, at a surface and within a material are different quantities and are not equivalent, and published critical values disagree. A reading means little until the record says which one it is.',
    verification: { method: 'Read the meter type and mode recorded with each reading.', criterion: 'Each reading names the quantity measured.' },
    sources: ['dedesko-2015'],
  },
  {
    id: 'moisture.reference@1', area: 'moisture', scope: 'job', jurisdictions: BOTH, weight: 'core',
    title: 'A reading from unaffected material of the same kind is recorded',
    appliesWhen: { all: [jobHasSamples, { fact: 'moisture.readingsRecorded', op: 'eq', value: true }] },
    check: { fact: 'moisture.referenceReadingRecorded', op: 'eq', value: true },
    says: {
      consistent: 'A reading from unaffected material of the same kind is recorded, so affected readings can be compared with what is normal here.',
      inconsistent: 'No reading from unaffected material is recorded, so it cannot be shown whether the affected readings are above normal for this material in this place.',
      undetermined: 'The record does not show whether an unaffected reference reading was taken.',
    },
    mechanism: 'What counts as a normal reading depends on the material and the climate; humid and coastal areas read higher. Moisture meters measure different quantities and there is no single agreed scale, so comparing with the same material in an unaffected part of the building, with the same meter, is the record-based way to show a reading is elevated or that a material is dry.',
    verification: { method: 'Find a reading labelled as unaffected or reference, on the same material.', criterion: 'At least one reference reading on each material compared.' },
    sources: ['wa-health-mould-2024', 'worksafe-nz-mould-2024', 'dedesko-2015'],
  },
  {
    id: 'moisture.source@1', area: 'moisture', scope: 'job', jurisdictions: BOTH, weight: 'core',
    title: 'The moisture source is identified in the record',
    appliesWhen: jobHasSamples,
    check: { fact: 'moisture.sourceIdentified', op: 'eq', value: true },
    says: {
      consistent: 'The source of the moisture is identified in the record.',
      inconsistent: 'The record states the moisture source has not been identified.',
      undetermined: 'The record does not say whether the moisture source was identified.',
    },
    mechanism: 'Mould returns while its moisture source remains, and government guidance in both countries ties mould to leaks, rising damp, condensation and weather. Without the source on record, sample results after the work have nothing to explain them.',
    verification: { method: 'Find the recorded cause (leak, rising damp, condensation, weather) and its location.', criterion: 'A named source, or a record of the investigation that looked for one.' },
    sources: ['wa-health-mould-2024', 'nsw-health-mould-2022', 'mbie-building-mould'],
  },

  // ---------------------------------------------------------------- interpretation and known unknowns
  {
    id: 'interp.rank-order-basis@1', area: 'interpretation', scope: 'job', jurisdictions: BOTH, weight: 'supporting',
    title: 'A rank-order comparison rests on more than one indoor sample',
    appliesWhen: { fact: 'job.indoorOutdoorPairs', op: 'gte', value: 1 },
    check: { fact: 'job.maxIndoorAirSamplesSameDay', op: 'gte', value: 2 },
    says: {
      consistent: 'More than one indoor sample by one method was taken on a sampling day, so taxa rank order can be read across the set rather than from one pair.',
      inconsistent: 'Each indoor-outdoor comparison rests on a single indoor sample; rank order between one pair of samples was weakly correlated even in buildings studied as typical.',
    },
    mechanism: 'Comparing which spore types lead indoors and outdoors is a common reading. In a 44-building study, single pairs agreed only weakly while aggregated samples from a building agreed better, so the basis of a rank-order reading matters. A rank correlation also needs at least three shared taxa, because two always give plus or minus one.',
    verification: { method: 'Count indoor samples per day and method, and the taxa shared with the outdoor sample.', criterion: 'Two or more indoor samples on the day, and three or more shared taxa in each pair compared.' },
    sources: ['macintosh-2006'],
  },
  {
    id: 'known-unknown.no-numeric-limit@1', area: 'interpretation', scope: 'job', jurisdictions: BOTH, weight: 'core',
    title: 'No health-based numeric limit exists for airborne mould',
    appliesWhen: jobHasAir,
    says: { limitation: 'No government in Australia, New Zealand or elsewhere in these sources sets a health-based numeric limit for airborne mould, and fixed numeric criteria and indoor/outdoor ratios were found unreliable for characterising a building. A count from this job cannot be read as a health or building finding.' },
    mechanism: 'Without an agreed dose-response relationship there is no number for a count to be measured against. Any threshold in a report comes from the report writer, and a reader can ask where it came from.',
    verification: { method: 'Check every numeric comparison in a report for its source.', criterion: 'No count is compared with a limit that is not sourced.' },
    sources: ['wa-health-mould-2024', 'hud-mold-2011', 'us-epa-mold-testing', 'who-dampness-mould-2009', 'spicer-2008'],
  },
  {
    id: 'known-unknown.snapshot@1', area: 'interpretation', scope: 'job', jurisdictions: BOTH, weight: 'supporting',
    title: 'Air samples describe minutes on one day',
    appliesWhen: jobHasAir,
    says: { limitation: 'Each air sample describes the minutes it ran. Results vary widely over short periods and between rooms, so they cannot show conditions at other times or in rooms not sampled.' },
    mechanism: 'Concentrations change with outdoor levels, occupancy and disturbance, hour by hour. A short sample is a snapshot, and the record should not be read as describing the whole building over time.',
    verification: { method: 'Check that statements about the building are limited to the rooms and times sampled.', criterion: 'No result is extended beyond its room and time.' },
    sources: ['hud-mold-2011', 'wa-health-mould-2024'],
  },
  {
    id: 'known-unknown.hidden-growth@1', area: 'interpretation', scope: 'job', jurisdictions: BOTH, weight: 'supporting',
    title: 'Samples cannot rule out growth in cavities',
    appliesWhen: jobHasSamples,
    says: { limitation: 'Mould can grow hidden in wall cavities and ceilings. Low air counts or clean surface results cannot show that there is no growth where nothing was sampled or opened.' },
    mechanism: 'Growth sealed inside a cavity may release little to the room until the cavity is opened, so room air and visible surfaces can look unremarkable while growth is present behind them.',
    verification: { method: 'Check which cavities were inspected or opened.', criterion: 'The record states which concealed spaces were and were not inspected.' },
    sources: ['mbie-building-mould', 'nsw-health-mould-2022'],
  },
  {
    id: 'known-unknown.qpcr-index-region@1', area: 'interpretation', scope: 'job', jurisdictions: BOTH, weight: 'supporting',
    title: 'A dust qPCR mould index has no Australian or New Zealand reference scale in these sources',
    appliesWhen: { fact: 'job.anyQpcrIndexReported', op: 'eq', value: true },
    says: { limitation: 'The ERMI scale was built from US homes, and a Finnish study found it did not carry across without being rebuilt for local conditions. No Australian or New Zealand reference scale is in the sources this library has read, so where this result sits on a local scale cannot be determined.' },
    mechanism: 'An index ranks a home against the homes used to build it. Climate and building stock change which moulds are common, so a rank against US homes is not a rank against local ones.',
    verification: { method: 'Check which reference population the reported index uses.', criterion: 'The report names its reference population and does not present it as local.' },
    sources: ['vesper-2025-ermi', 'taubel-2016-ermi'],
  },
]
