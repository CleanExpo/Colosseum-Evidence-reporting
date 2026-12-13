// Colosseum colours guard (UNI-3947). The theme said "warm paper, terracotta" but every value was blue, even the
// token named --terracotta, from the initial commit until this change. The approved palette comes from the
// original Colosseum demo app (style.css in the founder's Drive, 27/11/2026) and matches the client video in
// public/: canvas #fff9f3, panel #fffdfa, ink #191714, muted #6f6560, orange #c94c06, orange-bright #e7640c,
// apricot #ffead9, line #ead9ce. #b84606 is derived: the same hue as #c94c06, darkened until small text on canvas,
// panel and apricot clears 4.5:1 (the orange itself gives 4.45:1 on canvas, just under).
// Fails when a blue, indigo, violet or cyan colour comes back in any spelling; when a brand token drifts from the
// source in the :root or .cx scope; when a var() names a property nothing defines; when a text colour pair, or a
// rule's own text-on-fill pair, drops under WCAG AA; or when small text uses the brand orange itself.
// Named limit: a text colour on a background set by a different rule (a parent) is not paired here; the token
// pairs and the page review cover that.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('../../', import.meta.url))
const HEX = /(?<![\w&])#([0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![\w-])/g
const RGB = /\brgba?\(\s*([\d.]+%?)(?:\s*,\s*|\s+)([\d.]+%?)(?:\s*,\s*|\s+)([\d.]+%?)/g
const HSL = /\bhsla?\(\s*([\d.]+)(deg)?[\s,]+([\d.]+)%[\s,]+([\d.]+)%/g
const KEYWORD = /(?<=[:\s,(])(blue|navy|indigo|violet|purple|cyan|aqua|teal|darkblue|mediumblue|royalblue|dodgerblue|deepskyblue|skyblue|lightblue|steelblue|slateblue|darkslateblue|mediumpurple|blueviolet|darkviolet|darkcyan|lightcyan|cornflowerblue|powderblue|aliceblue|lavender|midnightblue|cadetblue|turquoise|darkturquoise|mediumturquoise|magenta|fuchsia|orchid|plum)(?=\s*[;,)!}]|\s*$)/gi

function walk(dir, keep, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) walk(p, keep, out)
    else if (keep.test(name)) out.push(p)
  }
  return out
}

// Comments never render. Block comments keep their line breaks so reported line numbers stay right; a // comment
// counts only at the start of a line, so URLs inside strings are left alone.
export function stripComments(text) {
  return text.replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, ' ')).replace(/^\s*\/\/.*$/gm, '')
}

function hueAndChroma(r, g, b) {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), c = max - min
  if (c === 0) return { hue: 0, chroma: 0 }
  let h = max === r ? ((g - b) / c) % 6 : max === g ? (b - r) / c + 2 : (r - g) / c + 4
  h *= 60
  if (h < 0) h += 360
  return { hue: h, chroma: c }
}
const coolHue = h => h >= 172 && h < 335
// Cool = blue, indigo, violet or cyan. Greens (hue under 172) stay: they mean "saved" and "ok".
export function isCool(r, g, b) {
  const { hue, chroma } = hueAndChroma(r, g, b)
  return chroma >= 6 && coolHue(hue)
}
const channel = v => (v.endsWith('%') ? parseFloat(v) * 2.55 : parseFloat(v))
export function hexToRgb(v) {
  const full = v.length <= 4 ? [...v].map(c => c + c).join('') : v
  return [0, 2, 4].map(k => parseInt(full.slice(k, k + 2), 16))
}

export function coolColoursIn(text, { css = false } = {}) {
  const hits = []
  stripComments(text).split('\n').forEach((line, i) => {
    for (const m of line.matchAll(HEX)) if (isCool(...hexToRgb(m[1]))) hits.push(`${i + 1}: ${m[0]}`)
    for (const m of line.matchAll(RGB)) if (isCool(channel(m[1]), channel(m[2]), channel(m[3]))) hits.push(`${i + 1}: ${m[0]}`)
    for (const m of line.matchAll(HSL)) if (+m[3] >= 3 && coolHue(+m[1] % 360)) hits.push(`${i + 1}: ${m[0]}`)
    if (css) for (const m of line.matchAll(KEYWORD)) hits.push(`${i + 1}: ${m[0]}`)
  })
  return hits
}

function lin(c) {
  c /= 255
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}
function luminance(hex) {
  const [r, g, b] = hexToRgb(hex.replace('#', '').slice(0, 6))
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
}
export function contrast(a, b) {
  const [lo, hi] = [luminance(a), luminance(b)].sort((x, y) => x - y)
  return (hi + 0.05) / (lo + 0.05)
}

const CSS_ORDER = root => [...readFileSync(join(root, 'app/layout.tsx'), 'utf8').matchAll(/import '\.\/([\w-]+\.css)'/g)].map(m => m[1])
const declarations = body => [...stripComments(body).matchAll(/(--[\w-]+)\s*:\s*([^;}]+?)\s*(?:;|$)/g)].map(m => [m[1], m[2].trim().toLowerCase()])

// Custom properties as the browser sees them, per scope: :root blocks in the order app/layout.tsx imports the
// stylesheets, later files winning; the .cx scope inherits :root and adds its own.
export function effectiveTokens(root = ROOT) {
  const order = CSS_ORDER(root)
  const rootTokens = {}, cxTokens = {}
  for (const file of order) {
    const css = stripComments(readFileSync(join(root, 'app', file), 'utf8'))
    for (const block of css.matchAll(/(^|[}\s])(:root|\.cx)\s*\{([^}]*)\}/g)) {
      for (const [k, v] of declarations(block[3])) (block[2] === ':root' ? rootTokens : cxTokens)[k] = v
    }
  }
  return { order, root: rootTokens, cx: { ...rootTokens, ...cxTokens }, tokens: { ...rootTokens, ...cxTokens } }
}

const SOURCE_ROOT = {
  '--background': '#fff9f3', '--foreground': '#191714', '--card': '#fffdfa', '--ink': '#191714',
  '--muted-foreground': '#6f6560', '--primary': '#c94c06', '--ring': '#c94c06', '--brand': '#c94c06',
  '--terracotta': '#c94c06', '--terracotta-deep': '#b84606', '--terracotta-soft': '#ffead9',
  '--line': '#ead9ce', '--border': '#ead9ce', '--paper': '#fffdfa', '--accent': '#ffead9',
  '--accent-foreground': '#b84606', '--primary-foreground': '#ffffff',
  '--g-bright': '#e7640c', '--g-orange': '#c94c06', '--g-deep': '#b84606',
}
const SOURCE_CX = {
  '--cx-t': '#c94c06', '--cx-t-deep': '#b84606', '--cx-t-soft': '#ffead9', '--cx-paper': '#fff9f3',
  '--cx-card': '#fffdfa', '--cx-ink': '#191714', '--cx-muted': '#6f6560', '--cx-line': '#ead9ce',
}

const SCANNED = () => [
  ...walk(join(ROOT, 'app'), /\.(css|tsx?)$/),
  ...walk(join(ROOT, 'components'), /\.tsx?$/),
  ...walk(join(ROOT, 'lib'), /\.(tsx?|mjs)$/).filter(f => !f.includes(join('lib', 'generated'))),
  ...readdirSync(join(ROOT, 'public')).filter(n => n.endsWith('.svg')).map(n => join(ROOT, 'public', n)),
]

test('no blue, indigo, violet or cyan colour is left in the styles, components, emails or icons', () => {
  const files = SCANNED()
  assert.ok(files.length > 20, `scanned only ${files.length} files`)
  const found = files.flatMap(f => coolColoursIn(readFileSync(f, 'utf8'), { css: f.endsWith('.css') }).map(h => `${relative(ROOT, f)}:${h}`))
  assert.deepEqual(found, [], `cool colours found:\n${found.join('\n')}`)
})

test('the brand tokens the browser applies equal the Colosseum source values, in each scope', () => {
  const t = effectiveTokens()
  assert.ok(t.order.length >= 5 && t.order.includes('theme.css') && t.order.includes('gradient.css'), `stylesheet order not read: ${t.order}`)
  const wrong = [
    ...Object.entries(SOURCE_ROOT).filter(([k, v]) => t.root[k] !== v).map(([k, v]) => `:root ${k}: ${t.root[k]} (want ${v})`),
    ...Object.entries({ ...SOURCE_ROOT, ...SOURCE_CX }).filter(([k, v]) => t.cx[k] !== v).map(([k, v]) => `.cx ${k}: ${t.cx[k]} (want ${v})`),
  ]
  assert.deepEqual(wrong, [])
})

test('every var() reads a custom property that some stylesheet defines', () => {
  const defined = new Set()
  for (const f of walk(join(ROOT, 'app'), /\.css$/)) for (const m of stripComments(readFileSync(f, 'utf8')).matchAll(/(--[\w-]+)\s*:/g)) defined.add(m[1])
  for (const f of [...walk(join(ROOT, 'components'), /\.tsx$/), ...walk(join(ROOT, 'app'), /\.tsx$/)]) {
    for (const m of readFileSync(f, 'utf8').matchAll(/['"`](--[\w-]+)['"`](?:\s+as\s+\w+)?\]?\s*:/g)) defined.add(m[1])
  }
  // Only the colour token families this change owns; other names (layout, animation) are out of scope.
  const OWNED = /^--(g-|cx-|terracotta|brand|primary|secondary|ink|paper|line|muted|accent|background|foreground|card|border|ring|input|olive|slate|subtle|evidence-|colosseum-)/
  const missing = []
  for (const f of [...walk(join(ROOT, 'app'), /\.(css|tsx)$/), ...walk(join(ROOT, 'components'), /\.tsx$/)]) {
    stripComments(readFileSync(f, 'utf8')).split('\n').forEach((line, i) => {
      for (const m of line.matchAll(/var\(\s*(--[\w-]+)\s*([,)])/g)) {
        if (!defined.has(m[1]) && m[2] === ')' && OWNED.test(m[1])) missing.push(`${relative(ROOT, f)}:${i + 1}: ${m[1]}`)
      }
    })
  }
  assert.deepEqual(missing, [])
})

test('text colour token pairs meet WCAG AA', () => {
  const { root: r, cx } = effectiveTokens()
  const pairs = [
    [r, '--ink', '--background', 4.5], [r, '--ink', '--card', 4.5], [r, '--ink', '--terracotta-soft', 4.5],
    [r, '--muted-foreground', '--background', 4.5], [r, '--muted-foreground', '--card', 4.5], [r, '--muted-foreground', '--terracotta-soft', 4.5],
    [r, '--primary-foreground', '--primary', 4.5], [r, '--accent-foreground', '--accent', 4.5],
    [r, '--terracotta-deep', '--background', 4.5], [r, '--terracotta-deep', '--card', 4.5], [r, '--terracotta-deep', '--terracotta-soft', 4.5],
    [r, '--terracotta', '--background', 3], [r, '--ring', '--background', 3],
    [r, '--primary-foreground', '--g-orange', 4.5], [r, '--primary-foreground', '--g-deep', 4.5],
    [cx, '--cx-ink', '--cx-paper', 4.5], [cx, '--cx-muted', '--cx-paper', 4.5], [cx, '--cx-muted', '--cx-card', 4.5],
    [cx, '--cx-t-deep', '--cx-paper', 4.5], [cx, '--cx-t-deep', '--cx-card', 4.5], [cx, '--cx-t-deep', '--cx-t-soft', 4.5],
  ]
  const low = pairs.filter(([t, fg, bg, min]) => contrast(t[fg], t[bg]) < min)
    .map(([t, fg, bg, min]) => `${fg} ${t[fg]} on ${bg} ${t[bg]}: ${contrast(t[fg], t[bg]).toFixed(2)} < ${min}`)
  assert.deepEqual(low, [])
})

// A rule (CSS block, or inline style attribute in a component or email) that sets both a text colour and a solid
// or gradient fill must keep that pair readable: 4.5:1 for text, 3:1 when the rule styles an svg icon.
export function ownPairsUnderAA(text, file, tokens) {
  const resolve = v => {
    const m = v.match(/^var\(\s*(--[\w-]+)\s*\)$/)
    const out = m ? tokens[m[1]] : v
    return out && /^#[0-9a-f]{3,8}$/i.test(out) ? out : null
  }
  const stops = bg => {
    const g = bg.match(/^var\(\s*(--[\w-]+)\s*\)/)
    const src = g && tokens[g[1]]?.includes('gradient') ? tokens[g[1]] : bg
    return [...src.matchAll(/#[0-9a-f]{3,8}\b|var\(\s*--[\w-]+\s*\)/gi)].map(x => resolve(x[0])).filter(Boolean)
  }
  const low = []
  const check = (sel, body, at) => {
    const decl = Object.fromEntries([...body.matchAll(/(?:^|;)\s*(color|background|background-color)\s*:\s*([^;]+)/gi)].map(m => [m[1].toLowerCase(), m[2].trim()]))
    if (/padding-box|background-clip:\s*text|transparent/i.test(body)) return
    const fg = decl.color && resolve(decl.color)
    const bg = decl['background-color'] || decl.background
    if (!fg || !bg) return
    const min = /svg|::?before|::?after/.test(sel) ? 3 : 4.5
    for (const s of stops(bg)) if (contrast(fg, s) < min) low.push(`${file}:${at}: ${sel.trim().slice(0, 60)} ${fg} on ${s} ${contrast(fg, s).toFixed(2)} < ${min}`)
  }
  const clean = stripComments(text)
  for (const m of clean.matchAll(/([^{}]+)\{([^{}]*)\}/g)) check(m[1].trim().split('\n').pop(), m[2], clean.slice(0, m.index + m[1].trimEnd().length).split('\n').length)
  for (const m of clean.matchAll(/style="([^"]*)"/g)) check('style', m[1], clean.slice(0, m.index).split('\n').length)
  return low
}

test('every rule that sets its own text colour and fill keeps the pair readable', () => {
  const { tokens } = effectiveTokens()
  const files = [...walk(join(ROOT, 'app'), /\.css$/), join(ROOT, 'lib/server/email-templates.ts'), join(ROOT, 'lib/server/mailtrap.ts')]
  const low = files.flatMap(f => ownPairsUnderAA(readFileSync(f, 'utf8'), relative(ROOT, f), tokens))
  assert.deepEqual(low, [], low.join('\n'))
})

test('small text uses the deep terracotta, never the brand orange itself', () => {
  // #c94c06 on #fff9f3 is 4.45:1, under AA for small text, so text goes through --terracotta-deep / --cx-t-deep.
  const used = walk(join(ROOT, 'app'), /\.css$/).flatMap(f =>
    stripComments(readFileSync(f, 'utf8')).split('\n').flatMap((line, i) =>
      [...line.matchAll(/(?<![-\w])color\s*:\s*var\(\s*--(terracotta|cx-t|primary|brand)\s*[,)]/g)].map(m => `${relative(ROOT, f)}:${i + 1}: ${m[0]}`)))
  assert.deepEqual(used, [])
})

test('the checks above can fail', () => {
  assert.deepEqual(coolColoursIn('a { color: #251cc6; background: rgb(6 182 212 / 30%); }'), ['1: #251cc6', '1: rgb(6 182 212'])
  for (const v of ['#00f', '#00ff', 'rgb(0% 0% 100%)', 'hsl(240 100% 50%)', 'hsl(240deg, 100%, 50%)']) assert.equal(coolColoursIn(`a { color: ${v}; }`).length, 1, v)
  assert.equal(coolColoursIn('a { color: blue; }', { css: true }).length, 1)
  assert.deepEqual(coolColoursIn('a { color: #c94c06; border: #059669; background: #ffffff; }'), [])
  assert.deepEqual(coolColoursIn('/* color: #0000ff */\n// example #0000ff\na { color: #c94c06 }'), [])
  assert.deepEqual(declarations('--x: #ffffff; /* --x: #000000; */ --y: #c94c06'), [['--x', '#ffffff'], ['--y', '#c94c06']])
  assert.equal(ownPairsUnderAA('.b { background: linear-gradient(135deg, #f98949, #c94c06); color: #fff; }', 'x', {}).length, 1)
  assert.equal(ownPairsUnderAA('<a style="background:#ffead9;color:#ffffff">', 'x', {}).length, 1)
  assert.equal(ownPairsUnderAA('.b { background: var(--g-brand); color: #fff; }', 'x', { '--g-brand': 'linear-gradient(120deg, #c94c06 0%, #b84606 100%)' }).length, 0)
  assert.ok(contrast('#c94c06', '#fff9f3') < 4.5)
  assert.ok(contrast('#b84606', '#fff9f3') >= 4.5)
})
