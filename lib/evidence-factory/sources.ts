// Evidence factory (UNI-3607), slice 1: the source register.
//
// Every entry here was fetched and read on the date in `retrieved`, by the tool in `via`, during the session
// that wrote it. `supports` paraphrases what this library takes from the source; nothing is copied from a
// standard. A source that could not be fetched is not listed. Numbers appear in an atom only when they are
// in `supports` here.
import type { Source } from './types'

const R = '2026-12-20'
const BOTH = ['AU', 'NZ'] as const

export const SOURCES: readonly Source[] = [
  // ---- Australian government
  {
    id: 'wa-health-mould-2024',
    title: 'Guidelines for managing mould and dampness related public health risks in buildings',
    publisher: 'Government of Western Australia, Department of Health, Environmental Health Directorate',
    year: 2024,
    url: 'https://smhs.health.wa.gov.au/~/media/Corp/Documents/Health-for/Mould/Guidelines-for-Managing-Mould-and-Dampness-Related-Public-Health-Risks-in-BuildingsV20.pdf',
    tier: 'government', jurisdictions: ['AU'], retrieved: R, via: 'web-fetch', section: 'Sections 3, 3.1, 3.3 to 3.5',
    supports: 'Air and surface sampling are not recommended for judging health risk and are for complex cases where the source or extent is unclear; there are no quantitative health-based exposure guidelines or established dose-response relationship; results vary widely over short periods, methods lack standardisation and comparability, and the purpose of sampling must be stated; laboratory work should be done by a NATA-accredited laboratory; moisture readings above the normal for a material indicate dampness, allowing for naturally higher readings in humid or coastal areas; moisture sources include leaks, rising damp, condensation and weather.',
  },
  {
    id: 'nsw-health-mould-2022',
    title: 'Mould fact sheet',
    publisher: 'NSW Government, NSW Health (Environmental Health)',
    year: 2022,
    url: 'https://www.health.nsw.gov.au/environment/factsheets/Pages/mould.aspx',
    tier: 'government', jurisdictions: ['AU'], retrieved: R, via: 'web-fetch',
    supports: 'Testing is usually unnecessary because most mould is visible, but growth can be hidden in wall cavities or ceilings; inspecting surfaces is the way to find the extent; mould needs moisture and is likely to return unless the moisture problem is fixed.',
  },
  {
    id: 'au-industry-nata',
    title: "Australia's standards and conformance infrastructure: National Association of Testing Authorities, Australia",
    publisher: 'Australian Government, Department of Industry, Science and Resources',
    url: 'https://www.industry.gov.au/publications/australias-standards-and-conformance-infrastructure-essential-foundation/national-association-testing-authorities-australia',
    tier: 'government', jurisdictions: ['AU'], retrieved: R, via: 'web-fetch',
    supports: "NATA's authority to accredit laboratories is recognised by the Australian Government under a memorandum of understanding; ISO/IEC 17025 is the main laboratory standard; NATA signed the ILAC mutual recognition arrangement in 2000.",
  },
  // ---- New Zealand government
  {
    id: 'mbie-building-mould',
    title: 'Mould (signs of a leaky home)',
    publisher: 'New Zealand Government, Ministry of Business, Innovation and Employment (building.govt.nz)',
    url: 'https://www.building.govt.nz/resolving-problems/resolution-options/weathertight-services/signs-of-a-leaky-home/mould',
    tier: 'government', jurisdictions: ['NZ'], retrieved: R, via: 'web-fetch',
    supports: 'Mould needs high humidity or condensation; formal identification of a mould is done by a laboratory; mould often grows inside wall cavities, so visible mould is not a complete guide; opening cavities can release spores.',
  },
  {
    id: 'worksafe-nz-mould-2024',
    title: 'Preventing and cleaning up mould after a natural event or emergency',
    publisher: 'WorkSafe New Zealand',
    year: 2024,
    url: 'https://www.worksafe.govt.nz/topic-and-industry/natural-events-and-emergencies/preventing-and-cleaning-up-mould-after-a-natural-event-or-emergency/',
    tier: 'government', jurisdictions: ['NZ'], retrieved: R, via: 'web-fetch',
    supports: 'Dry materials as soon as possible and use a moisture meter to check whether they are dry; remove what cannot be cleaned or dried; mould is not always visible; seek advice from a professional registered for mould assessment.',
  },
  // ---- Overseas government and intergovernmental (background for both jurisdictions)
  {
    id: 'hud-mold-2011',
    title: 'Healthy Homes Issues: Mold (version 4)',
    publisher: 'US Department of Housing and Urban Development, Office of Healthy Homes and Lead Hazard Control',
    year: 2011,
    url: 'https://www.hud.gov/sites/dfiles/HH/documents/HUD_Mold_Paper_Final_11-20-12.pdf',
    tier: 'government', jurisdictions: BOTH, retrieved: R, via: 'web-fetch', section: '1.1, 2.2, 2.3, 2.4, 3.1',
    supports: 'No quantitative health-based thresholds for microbial contamination; airborne concentrations differ between rooms and over short periods and follow outdoor seasonal levels; release from carpets and walls adds variation; no sampler is a reference method and sampler design and flow rate change results; culture and PCR results often do not agree; in homes without mould problems indoor types resemble outdoor types, though a mismatch does not on its own prove a moisture problem; dust and air samples show different moulds and correlate weakly; moisture is a main driver of growth.',
  },
  {
    id: 'us-epa-mold-testing',
    title: 'Mold testing or sampling',
    publisher: 'US Environmental Protection Agency',
    url: 'https://www.epa.gov/mold/mold-testing-or-sampling',
    tier: 'government', jurisdictions: BOTH, retrieved: R, via: 'web-fetch',
    supports: 'No federal limits exist for mould or spores, so sampling cannot show that a building meets a mould limit; surface sampling can help show whether an area was cleaned; sampling needs people experienced in designing protocols and interpreting results, with laboratory methods from recognised professional groups.',
  },
  {
    id: 'who-dampness-mould-2009',
    title: 'WHO guidelines for indoor air quality: dampness and mould',
    publisher: 'World Health Organization, Regional Office for Europe',
    year: 2009,
    url: 'https://www.who.int/publications/i/item/9789289041683',
    tier: 'government', jurisdictions: BOTH, retrieved: R, via: 'web-fetch',
    supports: 'Gives no quantitative guideline value for mould or microbial exposure; preventing or minimising persistent dampness and microbial growth on surfaces and in the structure is the main way to avoid health effects.',
  },
  // ---- Accreditation bodies and the arrangement they sign
  {
    id: 'nata-17025',
    title: 'ISO/IEC 17025 testing and calibration accreditation',
    publisher: 'National Association of Testing Authorities, Australia (NATA)',
    url: 'https://nata.com.au/accreditation/laboratory-accreditation-iso-iec-17025/',
    tier: 'accreditation_body', jurisdictions: ['AU'], retrieved: R, via: 'web-fetch',
    supports: 'NATA accredits laboratories to ISO/IEC 17025; accreditation covers the methods listed on each facility\'s scope; facilities and their scopes are found through NATA\'s organisation search.',
  },
  {
    id: 'nata-17025-life-sciences-2026',
    title: 'Specific Accreditation Criteria: ISO/IEC 17025 Application Document, Life Sciences appendix (effective May 2026)',
    publisher: 'National Association of Testing Authorities, Australia (NATA)',
    year: 2026,
    url: 'https://nata.com.au/files/2026/02/ISOIEC-17025-Application-Document-Effective-May26.pdf',
    tier: 'accreditation_body', jurisdictions: ['AU'], retrieved: R, via: 'web-fetch', section: '7.3.1, 7.4.2, 7.8.2.1, 7.8.5',
    supports: 'Where an outside party collects samples, the facility tells collectors what to record, including date, time and location, labelling, storage and transport conditions and holding time; containers are labelled on the body; a facility not accredited for air volume must not imply it is; a result is reported as a concentration only where the facility is accredited for that determinant.',
  },
  {
    id: 'ianz-about',
    title: 'About IANZ',
    publisher: 'International Accreditation New Zealand (Accreditation Council, Standards and Accreditation Act 2015)',
    url: 'https://ianz.govt.nz/about-us',
    tier: 'accreditation_body', jurisdictions: ['NZ'], retrieved: R, via: 'web-fetch',
    supports: 'IANZ is the accreditation service of the statutory Accreditation Council; it accredits testing laboratories against the international standard; it signed the ILAC mutual recognition arrangement in 2000; accredited reports carry the IANZ symbol.',
  },
  {
    id: 'ilac-mra',
    title: 'ILAC MRA and signatories',
    publisher: 'International Laboratory Accreditation Cooperation (ILAC)',
    url: 'https://ilac.org/ilac-mra-and-signatories/',
    tier: 'accreditation_body', jurisdictions: BOTH, retrieved: R, via: 'web-fetch',
    supports: 'Signatory accreditation bodies are peer-evaluated and accept each other\'s accredited test results; each signatory\'s recognised scope is listed in the ILAC signatory search.',
  },
  {
    id: 'ianz-directory',
    title: 'IANZ directory of accredited organisations',
    publisher: 'International Accreditation New Zealand (IANZ)',
    url: 'https://ianz.govt.nz/directory',
    tier: 'accreditation_body', jurisdictions: ['NZ'], retrieved: R, via: 'web-fetch',
    supports: 'IANZ runs laboratory accreditation programmes and publishes a search for accredited testing facilities, through which each facility\'s accreditation is looked up.',
  },
  // ---- Standards (scope pages only; standards text is never copied)
  {
    id: 'iso-iec-17025',
    title: 'ISO/IEC 17025:2017 General requirements for the competence of testing and calibration laboratories',
    publisher: 'International Organization for Standardization and International Electrotechnical Commission',
    year: 2017,
    url: 'https://www.iso.org/standard/66912.html',
    tier: 'standard', jurisdictions: BOTH, retrieved: R, via: 'web-fetch', section: 'Scope (abstract); clauses 7.3 and 7.4 as applied in NATA\'s application document',
    supports: 'Sets requirements for laboratories to show competence, impartiality and consistent operation so that results are reliable; accreditation bodies assess laboratories against it; confirmed current in 2023.',
  },
  {
    id: 'iso-16000-18',
    title: 'ISO 16000-18:2011 Indoor air, Part 18: Detection and enumeration of moulds, Sampling by impaction',
    publisher: 'International Organization for Standardization',
    year: 2011,
    url: 'https://www.iso.org/standard/44325.html',
    tier: 'standard', jurisdictions: BOTH, retrieved: R, via: 'web-fetch', section: 'Scope (abstract)',
    supports: 'Covers short-term sampling of indoor mould by impaction onto agar for 1 to 10 minutes, followed by cultivation under ISO 16000-17; confirmed current in 2022.',
  },
  // ---- Peer-reviewed literature (located through PubMed)
  {
    id: 'spicer-2008',
    title: 'Verifying interpretive criteria for bioaerosol data using (bootstrap) Monte Carlo techniques',
    publisher: 'Journal of Occupational and Environmental Hygiene 5(2):85-93 (Spicer RC, Gangloff H)',
    year: 2008, doi: '10.1080/15459620701804717', pmid: '18075881',
    url: 'https://pubmed.ncbi.nlm.nih.gov/18075881/',
    tier: 'peer_reviewed', jurisdictions: BOTH, retrieved: R, via: 'pubmed',
    supports: 'Bootstrap analysis of culturable and spore-trap data found fixed numerical criteria, dominance ratios and indoor/outdoor ratios unreliable for characterising an environment; outdoor air often showed the "dominance" pattern assumed to mark a problem building.',
  },
  {
    id: 'macintosh-2006',
    title: 'Airborne fungal spores in a cross-sectional study of office buildings',
    publisher: 'Journal of Occupational and Environmental Hygiene (MacIntosh DL et al.)',
    year: 2006, doi: '10.1080/10543400600760438', pmid: '16835164',
    url: 'https://pubmed.ncbi.nlm.nih.gov/16835164/',
    tier: 'peer_reviewed', jurisdictions: BOTH, retrieved: R, via: 'pubmed',
    supports: 'In 44 buildings, rank correlations of spore types between individual indoor-outdoor and indoor-indoor sample pairs were weak (about 0.2 on average) and improved when samples from the same building were aggregated; the building indoor/outdoor ratio was consistent across repeated measures.',
  },
  {
    id: 'hospodsky-2015',
    title: "Characterizing airborne fungal and bacterial concentrations and emission rates in six occupied children's classrooms",
    publisher: 'Indoor Air (Hospodsky D et al.)',
    year: 2015, doi: '10.1111/ina.12172', pmid: '25403276',
    url: 'https://pubmed.ncbi.nlm.nih.gov/25403276/',
    tier: 'peer_reviewed', jurisdictions: BOTH, retrieved: R, via: 'pubmed',
    supports: 'Occupancy raised airborne fungal concentrations well above vacant conditions, and occupied indoor/outdoor ratios exceeded vacant ones; people are an indoor source and re-suspend particles.',
  },
  {
    id: 'dedesko-2015',
    title: 'Moisture parameters and fungal communities associated with gypsum drywall in buildings',
    publisher: 'Microbiome (Dedesko S, Siegel JA)',
    year: 2015, doi: '10.1186/s40168-015-0137-y', pmid: '26642923',
    url: 'https://pubmed.ncbi.nlm.nih.gov/26642923/',
    tier: 'peer_reviewed', jurisdictions: BOTH, retrieved: R, via: 'pubmed',
    supports: 'Moisture measured in the air, at a surface and within a material are not equivalent; no consistent measurement approach is used; published critical moisture values disagree; surface moisture, especially liquid water, is the main factor in microbial change.',
  },
  {
    id: 'vesper-2025-ermi',
    title: 'The development and application of the Environmental Relative Moldiness Index (ERMI)',
    publisher: 'Critical Reviews in Microbiology (Vesper S et al.)',
    year: 2025, doi: '10.1080/1040841X.2024.2344112', pmid: '38651788',
    url: 'https://pubmed.ncbi.nlm.nih.gov/38651788/',
    tier: 'peer_reviewed', jurisdictions: BOTH, retrieved: R, via: 'pubmed',
    supports: 'The ERMI scale was built from qPCR results for 36 moulds in dust from a survey of representative US homes.',
  },
  {
    id: 'taubel-2016-ermi',
    title: 'Application of the Environmental Relative Moldiness Index in Finland',
    publisher: 'Applied and Environmental Microbiology (Täubel M et al.)',
    year: 2016, doi: '10.1128/AEM.02785-15', pmid: '26546428',
    url: 'https://pubmed.ncbi.nlm.nih.gov/26546428/',
    tier: 'peer_reviewed', jurisdictions: BOTH, retrieved: R, via: 'pubmed',
    supports: 'The US ERMI was not equally usable in Finnish homes; a locally remodelled index performed better, so the index depends on climate and region.',
  },
]

export const sourceById = (id: string): Source | undefined => SOURCES.find(s => s.id === id)

/** A one-line citation for an export or a report footnote. */
export function cite(s: Source): string {
  const where = s.doi ? `doi:${s.doi}` : s.url ?? ''
  return [s.publisher, s.year, s.title, s.section, where].filter(Boolean).join(', ')
}
