// Colosseum colours guard (UNI-3947). The theme said "warm paper, terracotta" but every value was blue, even the
// token named --terracotta, from the initial commit until this change. The approved palette comes from the
// original Colosseum demo app (style.css in the founder's Drive, 27/11/2026) and matches the client video in
// public/: canvas #fff9f3, panel #fffdfa, ink #191714, muted #6f6560, orange #c94c06, apricot #ffead9,
// line #ead9ce. #b84606 is derived: the same hue as #c94c06, darkened until small text on canvas, panel and
// apricot clears 4.5:1 (the orange itself gives 4.45:1 on canvas, just under).
// This test fails when a blue, indigo, violet or cyan colour comes back anywhere the app or its emails draw,
// when a brand token stops matching the source, or when a text colour pair drops under WCAG AA.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('../../', import.meta.url))
const HEX = /(?<![\w&])#([0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3})(?![\w-])/g
const RGB = /\brgba?\(\s*(\d{1,3})(?:\s*,\s*|\s+)(\d{1,3})(?:\s*,\s*|\s+)(\d{1,3})/g

function walk(dir, keep, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) walk(p, keep, out)
    else if (keep.test(name)) out.push(p)
  }
  return out
}

function hueAndChroma(r, g, b) {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), c = max - min
  if (c === 0) return { hue: 0, chroma: 0 }
  let h = max === r ? ((g - b) / c) % 6 : max === g ? (b - r) / c + 2 : (r - g) / c + 4
  h *= 60
  if (h < 0) h += 360
  return { hue: h, chroma: c }
}

// Cool = blue, indigo, violet or cyan. Greens (hue under 172) stay: they mean "saved" and "ok".
export function isCool(r, g, b) {
  const { hue, chroma } = hueAndChroma(r, g, b)
  return chroma >= 6 && hue >= 172 && hue < 335
}

export function coolColoursIn(text) {
  const hits = []
  text.split('\n').forEach((line, i) => {
    for (const m of line.matchAll(HEX)) {
      const v = m[1].length === 3 ? [...m[1]].map(c => c + c).join('') : m[1]
      const [r, g, b] = [0, 2, 4].map(k => parseInt(v.slice(k, k + 2), 16))
      if (isCool(r, g, b)) hits.push(`${i + 1}: ${m[0]}`)
    }
    for (const m of line.matchAll(RGB)) {
      if (isCool(+m[1], +m[2], +m[3])) hits.push(`${i + 1}: ${m[0]}`)
    }
  })
  return hits
}

function lin(c) {
  c /= 255
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}
function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map(k => parseInt(hex.slice(k, k + 2), 16))
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
}
export function contrast(a, b) {
  const [lo, hi] = [luminance(a), luminance(b)].sort((x, y) => x - y)
  return (hi + 0.05) / (lo + 0.05)
}

// Custom properties as the browser sees them: :root blocks in the order app/layout.tsx imports the
// stylesheets, later files winning. The .cx block holds the customer site's own set.
export function effectiveTokens(root = ROOT) {
  const order = [...readFileSync(join(root, 'app/layout.tsx'), 'utf8').matchAll(/import '\.\/([\w-]+\.css)'/g)].map(m => m[1])
  const tokens = {}
  for (const file of order) {
    const css = readFileSync(join(root, 'app', file), 'utf8')
    for (const block of css.matchAll(/(:root|\.cx)\s*\{([^}]*)\}/g)) {
      for (const d of block[2].matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) tokens[d[1]] = d[2].trim().toLowerCase()
    }
  }
  return { order, tokens }
}

const SOURCE = {
  '--background': '#fff9f3', '--foreground': '#191714', '--card': '#fffdfa', '--ink': '#191714',
  '--muted-foreground': '#6f6560', '--primary': '#c94c06', '--ring': '#c94c06', '--brand': '#c94c06',
  '--terracotta': '#c94c06', '--terracotta-deep': '#b84606', '--terracotta-soft': '#ffead9',
  '--line': '#ead9ce', '--border': '#ead9ce', '--paper': '#fffdfa', '--accent': '#ffead9',
  '--accent-foreground': '#b84606', '--primary-foreground': '#ffffff',
  '--cx-t': '#c94c06', '--cx-t-deep': '#b84606', '--cx-t-soft': '#ffead9', '--cx-paper': '#fff9f3',
  '--cx-card': '#fffdfa', '--cx-ink': '#191714', '--cx-muted': '#6f6560', '--cx-line': '#ead9ce',
}

test('no blue, indigo, violet or cyan colour is left in the styles, components, emails or icons', () => {
  const files = [
    ...walk(join(ROOT, 'app'), /\.(css|tsx?)$/),
    ...walk(join(ROOT, 'components'), /\.tsx?$/),
    ...walk(join(ROOT, 'lib'), /\.(tsx?|mjs)$/),
    ...readdirSync(join(ROOT, 'public')).filter(n => n.endsWith('.svg')).map(n => join(ROOT, 'public', n)),
  ]
  assert.ok(files.length > 20, `scanned only ${files.length} files`)
  const found = files.flatMap(f => coolColoursIn(readFileSync(f, 'utf8')).map(h => `${relative(ROOT, f)}:${h}`))
  assert.deepEqual(found, [], `cool colours found:\n${found.join('\n')}`)
})

test('the brand tokens the browser applies equal the Colosseum source values', () => {
  const { order, tokens } = effectiveTokens()
  assert.ok(order.length >= 5 && order.includes('theme.css') && order.includes('gradient.css'), `stylesheet order not read: ${order}`)
  const wrong = Object.entries(SOURCE).filter(([k, v]) => tokens[k] !== v).map(([k, v]) => `${k}: ${tokens[k]} (want ${v})`)
  assert.deepEqual(wrong, [])
})

test('text colour pairs meet WCAG AA', () => {
  const { tokens: t } = effectiveTokens()
  const pairs = [
    ['--ink', '--background', 4.5], ['--ink', '--card', 4.5], ['--ink', '--terracotta-soft', 4.5],
    ['--muted-foreground', '--background', 4.5], ['--muted-foreground', '--card', 4.5], ['--muted-foreground', '--terracotta-soft', 4.5],
    ['--primary-foreground', '--primary', 4.5], ['--accent-foreground', '--accent', 4.5],
    ['--terracotta-deep', '--background', 4.5], ['--terracotta-deep', '--card', 4.5], ['--terracotta-deep', '--terracotta-soft', 4.5],
    ['--terracotta', '--background', 3], ['--ring', '--background', 3],
    ['--cx-ink', '--cx-paper', 4.5], ['--cx-muted', '--cx-paper', 4.5], ['--cx-muted', '--cx-card', 4.5],
    ['--cx-t-deep', '--cx-paper', 4.5], ['--cx-t-deep', '--cx-card', 4.5], ['--cx-t-deep', '--cx-t-soft', 4.5],
  ]
  const low = pairs.filter(([fg, bg, min]) => contrast(t[fg], t[bg]) < min)
    .map(([fg, bg, min]) => `${fg} ${t[fg]} on ${bg} ${t[bg]}: ${contrast(t[fg], t[bg]).toFixed(2)} < ${min}`)
  assert.deepEqual(low, [])
})

test('small text uses the deep terracotta, never the brand orange itself', () => {
  // #c94c06 on #fff9f3 is 4.45:1, under AA for small text, so text goes through --terracotta-deep / --cx-t-deep.
  const used = walk(join(ROOT, 'app'), /\.css$/).flatMap(f =>
    readFileSync(f, 'utf8').split('\n').flatMap((line, i) =>
      [...line.matchAll(/(?<![-\w])color:\s*var\(--(terracotta|cx-t|primary|brand)\)/g)].map(m => `${relative(ROOT, f)}:${i + 1}: ${m[0]}`)))
  assert.deepEqual(used, [])
})

test('the checks above can fail', () => {
  assert.deepEqual(coolColoursIn('a { color: #251cc6; background: rgb(6 182 212 / 30%); }'), ['1: #251cc6', '1: rgb(6 182 212'])
  assert.deepEqual(coolColoursIn('a { color: #c94c06; border: #059669; background: #ffffff; }'), [])
  assert.ok(contrast('#c94c06', '#fff9f3') < 4.5)
  assert.ok(contrast('#b84606', '#fff9f3') >= 4.5)
})
