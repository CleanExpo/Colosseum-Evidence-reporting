// Wording guard (UNI-3892, UNI-3897). Colosseum reports are neutral evidence reports. findHits reports
// phrases that overclaim. A match is allowed only when a negation before it, in the same clause, governs
// it (not / never / no / without / cannot / nor / n't), e.g. "It is not a final report". This is the one copy of the rules: the copy scan in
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
const NEGATION = /\b(not|never|no|without|cannot|nor)\b|n[’']t\b/gi

// A segment is the text between sentence ends, line ends, JSX/HTML tags, braces and string quotes, so a
// negation never excuses a banned phrase in a neighbouring element or string.
// An apostrophe between letters (isn't) is a contraction, not a quote.
// A clause mark also ends a segment (UNI-3897): a semicolon, a colon, or a dash with a space on each
// side, so "No fee; your final report is ready" is two segments. A hyphen inside a word is not a break.
// A sentence end with no space after it ("No fee.Your final report") is also a break.
const SEGMENT_BREAK = /<[^<>]*>|[{}"`;:]|(?<![A-Za-z])'|'(?![A-Za-z])|(?<=[.!?])\s+|(?<=[a-z]{2}[.!?])(?=[A-Z])|\s[-–—]\s/

// Negation scope (UNI-3900, UNI-3931). A negation excuses only a banned phrase that comes AFTER it in the
// same clause. The earlier rule let any negation anywhere in the segment excuse every phrase in it, so each
// review found one more way round it ("No fee, your final report is ready"; "No clearance was documented,
// but the property is safe to reoccupy"). Now the check fails closed:
// - a contrast word (but, however, yet, although, though, whereas, while, so, because, unless, except)
//   between the negation and the phrase ends the scope;
// - a comma, "and" or "or" keeps the scope open only inside a real list: an "and" or "or" joins it, every
//   item between the negation's item and the phrase's item is short (LIST_ITEM_WORDS words or fewer), and
//   the phrase starts its own item (only "a", "an" or "any" may come before it). So the house disclaimer
//   "never a final report, health, clearance or compliance finding" stays excused, and "No fee, your final
//   report is ready" (no list word, and "your" before the phrase) does not.
const CONTRAST = /\b(but|however|yet|although|though|whereas|while|so|because|unless|except)\b/i
const LIST_SEP = /,|\s(?:and|or)\s/i
const LIST_ITEM_WORDS = 3
const LIST_WORD = /\s(?:and|or)\s/i
const ITEM_START = /^\s*(?:(?:a|an|any)\s+)?$/i
const words = s => s.trim().split(/\s+/).filter(Boolean).length

function negated(piece, start, end) {
  let last = null
  for (const m of piece.slice(0, start).matchAll(NEGATION)) last = m
  if (!last) return false
  const between = piece.slice(last.index + last[0].length, start)
  if (CONTRAST.test(between)) return false
  const parts = between.split(LIST_SEP)
  if (parts.length === 1) return true
  if (!LIST_WORD.test(piece.slice(last.index))) return false
  if (!parts.slice(1, -1).every(item => words(item) <= LIST_ITEM_WORDS)) return false
  return ITEM_START.test(parts[parts.length - 1])
}

export function findHits(text, file = '') {
  const hits = []
  text.split(/\r?\n/).forEach((line, i) => {
    for (const piece of line.split(SEGMENT_BREAK)) {
      if (!piece || ALLOWED_SEGMENTS.some(([f, t]) => f === file && piece.trim() === t)) continue
      for (const re of BANNED) {
        const all = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g')
        for (const m of piece.matchAll(all)) {
          if (negated(piece, m.index, m.index + m[0].length)) continue
          hits.push(`${file}:${i + 1}: [${re.source}] ${piece.trim().slice(0, 110)}`)
          break
        }
      }
    }
  })
  return hits
}

// Generated text, such as an AI draft (UNI-3900): a negation never excuses a banned phrase here. The rule above guesses
// what a negation governs, and review kept finding phrasings that get past a guess ("No clearance was documented,
// and compliance is confirmed."). So for text we did not write, a segment with a banned phrase is allowed only when the
// WHOLE segment is one of these fixed disclaimer sentences. Anything else fails closed: the user gets the template draft.
const DISCLAIMED = String.raw`(?:a |an )?(?:final report|clearance|clearance report|compliance finding|health, clearance or compliance finding|certification|guarantee)`
export const DISCLAIMER_SENTENCE = new RegExp(
  String.raw`^(?:this|the) (?:draft|report|review) (?:is not|isn[’']t|is never|cannot be considered|can[’']t be considered) ${DISCLAIMED}(?:(?:,? and not|,? or|,? nor) ${DISCLAIMED})*[.!]?$`,
  'i',
)
export function findHitsInGeneratedText(text, source = 'generated') {
  const hits = []
  text.split(/\r?\n/).forEach((line, i) => {
    for (const piece of line.split(SEGMENT_BREAK)) {
      const trimmed = piece.trim()
      if (!trimmed || DISCLAIMER_SENTENCE.test(trimmed)) continue
      const re = BANNED.find(r => r.test(trimmed))
      if (re) hits.push(`${source}:${i + 1}: [${re.source}] ${trimmed.slice(0, 110)}`)
    }
  })
  return hits
}
