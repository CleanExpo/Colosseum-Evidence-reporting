// Wording guard (UNI-3892, UNI-3897). Colosseum reports are neutral evidence reports. findHits reports
// phrases that overclaim. A match is allowed only when the same segment negates it (not / never / no /
// n't), e.g. "It is not a final report". This is the one copy of the rules: the copy scan in
// tests/unit/wording-guard.test.mjs and the screenshot check (scripts/capture-screens.mjs and
// tests/unit/screens-guard.test.mjs) call it. This file is .mjs, so the copy scan (.ts, .tsx, .md)
// does not read its own patterns as copy.

export const BANNED = [
  /professional evidence report/i,
  /final report/i,
  /issued\s*[·\-.·]\s*revision/i,
  /stand behind/i,
  /ready for (a |the )?(insurer|lawyer|adjusters?)/i,
  /clearance/i,
  /safe[\s-]to[\s-]reoccupy/i,
  /\bcertif(y|ies|ied|ication)\b/i,
  /professional (commentary|export|pdf|report)/i,
  /finished report/i,
  /issued to client/i,
  /holds up when|lawyer can follow/i,
  /\bproposed\b|credit pack|A\$\s?99\b|\$99\b|for 50 reports|No subscription|Pay once/i,
  /complian(t|ce)/i,
  /guarantee/i,
  /removes bias|eliminates bias|bias-free|taking away the bias/i,
]
// Exact segments that name a banned word only to disclaim it, where the disclaiming sits in a different
// element or string (a customer's question, a "what it won't do" heading and its explanation).
// Exact text only; a test fails if an entry stops matching real copy.
export const ALLOWED_SEGMENTS = [
  ['components/marketing-site.tsx', 'Is it IICRC S500 or S520 compliant?'],
  ['components/marketing-site.tsx', 'Clearance stays with the qualified assessor.'],
  ['components/marketing-site.tsx', 'Claim compliance'],
]
const NEGATION = /\b(not|never|no|without)\b|n[’']t\b/i

// A segment is the text between sentence ends, line ends, JSX/HTML tags, braces and string quotes, so a
// negation excuses only a banned phrase in its own segment, never one in a neighbouring element or string.
// An apostrophe between letters (isn't) is a contraction, not a quote.
// A clause mark also ends a segment (UNI-3897): a semicolon, a colon, or a dash with a space on each
// side, so "No fee; your final report is ready" is two segments. A hyphen inside a word is not a break.
// A sentence end with no space after it ("No fee.Your final report") is also a break. A comma is NOT a
// break: the house disclaimer is a comma list ("never a final report, health, clearance or compliance
// finding"), so one negation covers the whole list. Known limit: "No fee, your final report is ready"
// is excused (UNI-3897 review, tracked as a P2).
const SEGMENT_BREAK = /<[^<>]*>|[{}"`;:]|(?<![A-Za-z])'|'(?![A-Za-z])|(?<=[.!?])\s+|(?<=[a-z]{2}[.!?])(?=[A-Z])|\s[-\u2013\u2014]\s/

export function findHits(text, file = '') {
  const hits = []
  text.split(/\r?\n/).forEach((line, i) => {
    for (const piece of line.split(SEGMENT_BREAK)) {
      if (!piece || ALLOWED_SEGMENTS.some(([f, t]) => f === file && piece.trim() === t)) continue
      for (const re of BANNED) {
        if (re.test(piece) && !NEGATION.test(piece)) hits.push(`${file}:${i + 1}: [${re.source}] ${piece.trim().slice(0, 110)}`)
      }
    }
  })
  return hits
}
