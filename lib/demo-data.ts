// Sample data and pricing for the Colosseum demo.
// Everything here is a fictional training case. Nothing is a real job, person or result.

export type Job = {
  id: string
  name: string
  address: string
  client: string
  incidentDate: string
  assigned: string
  description: string
  status: string
  updated: string
}

export type RecordEvent = { title: string; text: string; tag: string }

export type RecordItem = {
  id: string
  jobId: string
  name: string
  type: string
  date: string
  size: string
  status: string
  excerpt?: string
  event?: RecordEvent
  // Session-only preview of an uploaded file. Never persisted.
  fileUrl?: string
  mime?: string
}

export type Finding = {
  id: string
  jobId: string
  title: string
  body: string
  status: string
  support: string[]
  conflict: string[]
  gap: string
  question: string
  holder: string
}

export type LedgerEntry = {
  id: string
  date: string
  kind: 'purchase' | 'export' | 'addon' | 'refund'
  label: string
  credits: number
  amount?: number
}

export type ReportExport = {
  id: string
  jobId: string
  jobName: string
  date: string
  mode: 'professional' | 'free'
}

export type Profile = { organization: string; name: string; role: string; state?: string }

export const FINDING_STATUSES = ['Not reviewed', 'Under review', 'Verified against source', 'Needs clarification', 'Conflicting evidence']

export const initialJobs: Job[] = [
  { id: 'CL-2025-041', name: 'Riverside Apartments', address: '18 Riverside Walk, Bulimba QLD 4171', client: 'Harbourside Strata Management', incidentDate: '08 Nov 2025', assigned: 'Alex Morgan', description: 'Mould and indoor-air review after reported water ingress in unit 2B. Organise the leak, moisture, sampling and work records into one evidence report.', status: 'In review', updated: 'Today, 10:42 am' },
  { id: 'CL-2025-038', name: 'Hawthorn House', address: '42 Hawthorn Road, Kew VIC 3101', client: 'M. Ellison (owner-occupier)', incidentDate: '19 Nov 2025', assigned: 'Alex Morgan', description: 'Visible mould reported in the rear bedroom. Organise the submitted inspection and remediation records.', status: 'Evidence gathering', updated: 'Yesterday' },
  { id: 'CL-2025-035', name: 'Unit 4, Mill Works', address: '7 Mill Lane, Alexandria NSW 2015', client: 'Mill Works Property Co.', incidentDate: '03 Nov 2025', assigned: 'Alex Morgan', description: 'Indoor-air complaint from office staff. Prepare a source-linked evidence report from the available records.', status: 'Report draft', updated: '20 Nov 2025' },
]

export const initialRecords: RecordItem[] = [
  { id: 'DOC-021', jobId: 'CL-2025-041', name: 'Post-work microscopy worksheet', type: 'Laboratory results', date: '15 Nov 2025 · 09:05', size: '512 KB', status: 'Needs review', excerpt: 'FICTIONAL TRAINING RECORD\nSample A (living room): 9 raw counted structures\nSample B (bedroom): 4\nOutdoor: 2\nMethod reference: not stated', event: { title: 'After-work samples counted', text: 'Worksheet lists raw counts for the living room, bedroom and outdoor samples taken after work was recorded complete.', tag: 'Recorded measurement' } },
  { id: 'DOC-020', jobId: 'CL-2025-041', name: 'During-work microscopy worksheet', type: 'Laboratory results', date: '12 Nov 2025 · 10:05', size: '498 KB', status: 'Needs review', excerpt: 'FICTIONAL TRAINING RECORD\nSample A (living room): 80 raw counted structures\nSample B (bedroom): 15\nOutdoor: 4\nNote: trades on site during sampling', event: { title: 'During-work samples counted', text: 'Worksheet notes trades were on site while samples were taken. Raw counts recorded for three locations.', tag: 'Recorded measurement' } },
  { id: 'DOC-019', jobId: 'CL-2025-041', name: 'Pre-work air sampling worksheet', type: 'Laboratory results', date: '11 Nov 2025 · 09:05', size: '476 KB', status: 'Reviewed', excerpt: 'FICTIONAL TRAINING RECORD\nSample A (living room): 40 raw counted structures\nSample B (bedroom): 6\nOutdoor: 3\nOccupancy: ceased 10 Nov', event: { title: 'Before-work samples counted', text: 'Worksheet records raw counts before remediation started. Occupancy recorded as ceased the previous day.', tag: 'Recorded measurement' } },
  { id: 'DOC-018', jobId: 'CL-2025-041', name: 'Moisture survey — ground floor', type: 'Moisture readings', date: '14 Nov 2025 · 10:18', size: '2.4 MB', status: 'Reviewed', excerpt: 'Living room — north wall\nPoint 1: 24.8   Point 2: 22.1   Point 3: 19.6\nInstrument: stated, calibration not stated', event: { title: 'Moisture survey completed', text: 'Readings recorded at three points along the living room north wall.', tag: 'Recorded measurement' } },
  { id: 'DOC-017', jobId: 'CL-2025-041', name: 'Air sample laboratory certificate', type: 'Laboratory results', date: '13 Nov 2025 · 16:42', size: '846 KB', status: 'Reviewed', excerpt: 'Certificate of analysis\nSamples received: 2 (labelled "living room", "bedroom")\nCollection method: not included', event: { title: 'Laboratory certificate received', text: 'Analysis certificate received for two air samples. Collection method is not included.', tag: 'Record received' } },
  { id: 'DOC-016', jobId: 'CL-2025-041', name: 'Site attendance notes', type: 'Inspection notes', date: '12 Nov 2025 · 14:05', size: '124 KB', status: 'Needs review', excerpt: 'Living room north wall observed. Surface described as "dry to touch" at time of attendance. No instrument readings taken.', event: { title: 'Site attendance and visual inspection', text: 'Attendance notes describe the living room north wall as "dry to touch".', tag: 'Site observation' } },
  { id: 'DOC-015', jobId: 'CL-2025-041', name: 'Leak report — unit 2B', type: 'Incident report', date: '08 Nov 2025 · 09:30', size: '1.1 MB', status: 'Reviewed', excerpt: 'Occupant reports water ingress to kitchen and adjoining living room. Source attributed to failed connection beneath sink.', event: { title: 'Leak incident reported', text: 'Occupant report describes water ingress to the kitchen and adjoining living room.', tag: 'Reported event' } },
  { id: 'DOC-014', jobId: 'CL-2025-041', name: 'Drying equipment log', type: 'Work diary', date: '07 Nov 2025 · 17:10', size: '392 KB', status: 'Needs review', excerpt: 'Dehumidifier 1 — start 07 Nov 17:10\nOperating hours recorded daily\nNote: start date precedes reported leak date', event: { title: 'Drying equipment log started', text: 'Log start date is one day before the leak report. Kept as recorded, not corrected.', tag: 'Work record' } },
  { id: 'DOC-013', jobId: 'CL-2025-041', name: 'Living room north wall photographs', type: 'Photographs', date: 'Date not recorded', size: '3.8 MB', status: 'Reviewed', excerpt: '14 images received.\nCapture date not present in file metadata or covering note.', event: { title: 'Photographs of north wall', text: 'Images received without a recorded capture date. Their place in the chronology is unknown.', tag: 'Date incomplete' } },
  { id: 'DOC-031', jobId: 'CL-2025-038', name: 'Initial mould inspection report', type: 'Inspection notes', date: '20 Nov 2025 · 11:00', size: '1.6 MB', status: 'Needs review', excerpt: 'Visible growth noted on rear bedroom external wall, approx. 0.5 m². Window frame condensation observed.', event: { title: 'Initial inspection', text: 'Visible growth recorded on the rear bedroom external wall.', tag: 'Site observation' } },
  { id: 'DOC-030', jobId: 'CL-2025-038', name: 'Occupant complaint email', type: 'Incident report', date: '19 Nov 2025 · 08:12', size: '64 KB', status: 'Reviewed', excerpt: 'Occupant reports black marks behind wardrobe and a musty smell.', event: { title: 'Occupant complaint received', text: 'Occupant reports marks behind the wardrobe and a musty smell.', tag: 'Reported event' } },
  { id: 'DOC-029', jobId: 'CL-2025-038', name: 'Rear bedroom photographs', type: 'Photographs', date: '20 Nov 2025 · 11:20', size: '5.2 MB', status: 'Reviewed', excerpt: '9 images, capture date in metadata.', event: { title: 'Photographs taken', text: 'Nine images with capture dates in the file metadata.', tag: 'Site observation' } },
  { id: 'DOC-042', jobId: 'CL-2025-035', name: 'Staff indoor-air complaint log', type: 'Incident report', date: '03 Nov 2025 · 09:00', size: '88 KB', status: 'Reviewed', excerpt: 'Four staff report stuffiness and odour in the open-plan office, afternoons only.', event: { title: 'Complaints logged', text: 'Four staff complaints logged about odour and stuffiness.', tag: 'Reported event' } },
  { id: 'DOC-041', jobId: 'CL-2025-035', name: 'HVAC service record', type: 'Work diary', date: '28 Oct 2025 · 14:30', size: '210 KB', status: 'Needs review', excerpt: 'Filter change completed. Fresh-air damper position: not recorded.', event: { title: 'HVAC service visit', text: 'Filter change recorded. Damper position not recorded.', tag: 'Work record' } },
  { id: 'DOC-040', jobId: 'CL-2025-035', name: 'CO₂ and humidity logger export', type: 'Moisture readings', date: '06 Nov 2025 · 17:00', size: '1.2 MB', status: 'Reviewed', excerpt: 'Logger export, 5-minute intervals, 3 days. Logger location: "office". Calibration certificate not attached.', event: { title: 'Logger data exported', text: 'Three days of readings exported. Logger location only described as "office".', tag: 'Recorded measurement' } },
]

export const initialFindings: Finding[] = [
  { id: 'F-01', jobId: 'CL-2025-041', title: 'Water ingress was reported in unit 2B', body: 'The leak report records water affecting the kitchen and adjoining living room. It attributes the source to a failed connection beneath the sink. That attribution is recorded as reported, not independently confirmed.', status: 'Verified against source', support: ['DOC-015 · Leak report, p. 1', 'DOC-016 · Attendance notes, p. 2'], conflict: ['DOC-014 · Drying log starts the day before the reported leak'], gap: 'No plumber invoice or repair confirmation is present in the records received.', question: 'Was a repair completed, and is a contractor record available?', holder: 'Strata manager · plumbing contractor' },
  { id: 'F-02', jobId: 'CL-2025-041', title: 'Elevated readings were recorded at the north wall', body: 'The moisture survey lists readings at three points along the living room north wall. The calibration details are not stated in the submitted record.', status: 'Under review', support: ['DOC-018 · Moisture survey, table 2'], conflict: ['DOC-016 · Attendance notes describe the surface as "dry to touch"'], gap: 'No baseline or unaffected-area readings were supplied for comparison.', question: 'Are reference readings available from an unaffected area?', holder: 'Moisture surveyor' },
  { id: 'F-03', jobId: 'CL-2025-041', title: 'Raw counts changed across before, during and after work', body: 'The three worksheets record raw counted structures before, during and after work. The worksheets do not state a sampling method or controls, so the counts are not compared with any threshold and the change is not attributed to a cause.', status: 'Needs clarification', support: ['DOC-019 · Pre-work worksheet', 'DOC-020 · During-work worksheet', 'DOC-021 · Post-work worksheet'], conflict: ['DOC-020 · Trades on site during sampling'], gap: 'No authenticated method, control or outdoor sample detail, blank, detection limit or recovery data.', question: 'Can the method, chain of custody, flow checks, raw sheets and uncertainty be supplied?', holder: 'Laboratory and sampling custodian' },
  { id: 'F-04', jobId: 'CL-2025-041', title: 'Laboratory certificate covers two labelled samples', body: 'The certificate reports results for samples labelled "living room" and "bedroom". The collection method and exact locations are not included.', status: 'Not reviewed', support: ['DOC-017 · Laboratory certificate, p. 1–2'], conflict: [], gap: 'Chain-of-custody and field sampling notes were not included.', question: 'Can the sampling sheet or chain-of-custody form be provided?', holder: 'Sampling technician' },
  { id: 'F-05', jobId: 'CL-2025-038', title: 'Visible growth recorded on the rear bedroom wall', body: 'The inspection report records visible growth of roughly half a square metre on the external wall, with window condensation noted.', status: 'Under review', support: ['DOC-031 · Inspection report, p. 1', 'DOC-029 · Photographs'], conflict: [], gap: 'No moisture readings or ventilation history for the room.', question: 'Were moisture readings taken, and how is the room ventilated?', holder: 'Inspector · occupant' },
  { id: 'F-06', jobId: 'CL-2025-035', title: 'Complaints cluster in the afternoons', body: 'The complaint log records four staff reporting odour and stuffiness, all in the afternoon.', status: 'Verified against source', support: ['DOC-042 · Complaint log'], conflict: [], gap: 'Occupancy numbers per afternoon are not recorded.', question: 'Can headcount or booking data be supplied for the complaint dates?', holder: 'Facilities manager' },
  { id: 'F-07', jobId: 'CL-2025-035', title: 'Fresh-air damper position was not recorded', body: 'The HVAC service record confirms a filter change but leaves the damper position blank.', status: 'Needs clarification', support: ['DOC-041 · HVAC service record'], conflict: [], gap: 'Damper position and supply rates after service are unknown.', question: 'Can the HVAC contractor confirm settings left after the visit?', holder: 'HVAC contractor' },
]

// Fictional sampling series for the before / during / after chart (Riverside only).
export const samplingPhases = [
  { key: 'before', label: 'Before work', date: '11 Nov · 09:05', record: 'DOC-019' },
  { key: 'during', label: 'During work', date: '12 Nov · 10:05', record: 'DOC-020' },
  { key: 'after', label: 'After work', date: '15 Nov · 09:05', record: 'DOC-021' },
] as const

export const samplingSeries = [
  { key: 'a', label: 'Sample A · living room', values: [40, 80, 9], tone: 'terracotta' },
  { key: 'b', label: 'Sample B · bedroom', values: [6, 15, 4], tone: 'olive' },
  { key: 'o', label: 'Outdoor reference', values: [3, 4, 2], tone: 'slate' },
] as const

// ---- Pricing ----
// Legacy catalogue. billing.ts still reads these ids and numbers; nothing here is displayed or open for purchase (UNI-3892).
// Displayed pricing copy lives in lib/copy.ts.
export const PRO_PACK = { id: 'pack-50', name: 'Report exports', credits: 50, price: 99 }
export const TOP_UPS = [
  { id: 'topup-10', name: '10 report credits', credits: 10, price: 25 },
  { id: 'topup-25', name: '25 report credits', credits: 25, price: 55 },
]
export const ADD_ONS = [
  { id: 'branding', name: 'Your branding on reports', detail: 'Your logo, organisation name and colours on every exported report instead of Colosseum branding.', price: 49, cadence: 'one-time' },
  { id: 'seat', name: 'Extra team seat', detail: 'Another person in your workspace, sharing the same jobs.', price: 12, cadence: 'per month' },
  { id: 'onboarding', name: 'Assisted first job', detail: 'A 60-minute call where your first real job is set up with you, start to draft report.', price: 79, cadence: 'one-time' },
  { id: 'priority', name: 'Priority support', detail: 'Next-business-day replies (AEST) by email, plus help reviewing report structure.', price: 19, cadence: 'per month' },
]

export const formatMoney = (value: number) => `A$${value.toLocaleString('en-AU', { minimumFractionDigits: value % 1 ? 2 : 0, maximumFractionDigits: 2 })}`

export const todayStamp = () => {
  const now = new Date()
  return `${now.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })} · ${now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`
}

// Sort key for record dates like "14 Nov 2025 · 10:18". Undated records sort last.
export const recordTime = (date: string) => {
  const parsed = Date.parse(date.replace(' · ', ' '))
  return Number.isNaN(parsed) ? -Infinity : parsed
}
