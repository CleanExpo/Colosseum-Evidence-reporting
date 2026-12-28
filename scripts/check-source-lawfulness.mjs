// UNI-4342. An inventory audit can verify custody. Only the release command admits use.
import { createHash } from 'node:crypto'
import { lstatSync, readFileSync, readdirSync, realpathSync } from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'
import { fileURLToPath, domainToUnicode } from 'node:url'
import { isDeepStrictEqual, parseArgs } from 'node:util'
import { spawnSync } from 'node:child_process'
import Ajv from 'ajv/dist/2020.js'
import formats from 'ajv-formats'

const repo = fileURLToPath(new URL('../', import.meta.url))
const hash = data => createHash('sha256').update(data).digest('hex')
const name = /^[a-zA-Z0-9_-]+$/
const identifier = /^[a-zA-Z0-9_-]+\/[a-zA-Z0-9_-]+$/
const kinds = ['cite','atom','thesis','corpus','embed','train','export']
const findings = []
let count = 0
let archived = 0
function reject(reason, id = '', receipt = '', operation = '', work = '') {
  findings.push({ id, work, receipt, operation, reason, exit: 1 })
}
function requireThat(ok, reason) {
  if (!ok) throw new Error(reason)
}
function regular(path) {
  const st = lstatSync(path)
  requireThat(st.isFile() && realpathSync(path) === resolve(path), 'non-regular input')
  return readFileSync(path)
}
function json(bytes) {
  const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  const value = JSON.parse(text)
  const canonical = JSON.stringify(value, null, 2)
  requireThat(text === canonical || text === canonical+'\n', 'noncanonical or repeated key')
  return value
}
function list(dir, optional = false) {
  try {
    requireThat(lstatSync(dir).isDirectory() && realpathSync(dir) === resolve(dir), 'unexpected directory')
  } catch (e) {
    if (optional && e.code === 'ENOENT') return []
    throw e
  }
  return readdirSync(dir, {withFileTypes:true}).flatMap(entry => {
    if (entry.isDirectory()) return list(join(dir, entry.name)).map(x => entry.name+'/'+x)
    requireThat(entry.isFile(), 'non-regular inventory member')
    return [entry.name]
  }).sort()
}
const channels = new Map([
  ['PMC',['pmc.ncbi.nlm.nih.gov','europepmc.org']],
  ['NCBI-Bookshelf',['www.ncbi.nlm.nih.gov']],
  ['WHO-IRIS',['iris.who.int']], ['UCL',['discovery.ucl.ac.uk','journals.uclpress.co.uk']],
  ['standards-body',['www.iso.org','store.astm.org','iicrc.org','webstore.ansi.org']],
  ['publisher',['onlinelibrary.wiley.com','link.springer.com']],
  ['institution',['compass.astm.org','store.standards.org.au']],
  ['OA-repository',['discovery.ucl.ac.uk','europepmc.org']]
])
const hosts = new Set([...channels.values()].flat())
function clean(text) {
  let s = text
  for (let i=0; i<4 && /%[a-f0-9]{2}/i.test(s); i++) s = decodeURIComponent(s)
  return !s.includes('%') && !/annas?archive|scihub|libgen|librarygenesis|pilimi|zlib(?:rary)?|books3/.test(
    s.normalize('NFKC').toLowerCase().replace(/[^a-z0-9]/g,''))
}
function host(raw) {
  const u = new URL(raw)
  requireThat(u.protocol==='https:' && !u.username && !u.password && !u.port &&
    clean(raw) && clean(domainToUnicode(u.hostname)) && !u.search && !u.hash, 'ambiguous origin')
  if (u.hostname==='www.ncbi.nlm.nih.gov')
    requireThat(/^\/books\/NBK[0-9]+\/?$/.test(u.pathname),'Bookshelf record required')
  return u.hostname
}
function verifyArchive(folder) {
  const index = regular(join(folder,'inventory.json'))
  requireThat(hash(index)==='8fbee0c8bc242c8f71ff41ca898513ca865bb0f642a695e8acc2d23969aa8e86','archive index changed')
  const files = json(index)
  requireThat(isDeepStrictEqual(list(folder), [...Object.keys(files),'inventory.json'].sort()), 'archive membership')
  for (const [path,digest] of Object.entries(files))
    requireThat(hash(regular(join(folder,path)))===digest,'archive drift')
  runOriginalChecks(folder)
  archived = 6
}
function runOriginalChecks(folder) {
  for (const gate of ['evidence','receipts']) {
    const path = gate==='evidence' ? join(folder,'ip-evidence') : folder
    const r = spawnSync(process.execPath,[join(repo,'scripts/check-ip-'+gate+'.mjs'),'--root',path])
    requireThat(r.status===0, 'primary check failed')
  }
}
function rights(path, root) {
  if (!path) return null
  try {
    const target = realpathSync(path)
    requireThat(lstatSync(path).isFile(), 'linked register')
    const rel = relative(root,target)
    requireThat(rel.startsWith('..'+sep),'register inside candidate')
    const rows = json(regular(target))
    const index = new Map()
    for (const row of rows) {
      requireThat(typeof row.review==='string' && !index.has(row.review),'ambiguous approval')
      index.set(row.review,row)
    }
    return index
  } catch (e) {
    if (e.code==='ENOENT') return null
    throw e
  }
}
function validReceipt(r) {
  const today = new Date().toISOString().slice(0,10)
  if ([r.license,r.edition,r.method,r.review].some(s=>
    /\b(unknown|undetermined|pending|unverified|unspecified|none|null|tbd|n\/a)\b/i.test(s))) return false
  return r.scope!=='metadata' && r.date<=today && (!r.expires || r.expires>=today) &&
    channels.get(r.channel)?.includes(host(r.origin)) &&
    r.upstream.every(u=>hosts.has(host(u))) && clean(JSON.stringify(r)) &&
    (r.channel!=='NCBI-Bookshelf' || new URL(r.origin).pathname.startsWith('/books/'))
}
function check(root, register, inventory) {
  const folder = join(root,'source-lawfulness')
  const ajv = new Ajv({allowUnionTypes:true,strictRequired:false})
  formats(ajv)
  const validate = ajv.compile(json(regular(join(repo,'source-lawfulness/receipt.v1.schema.json'))))
  if (inventory) {
    verifyArchive(join(folder,'review'))
    const pack = json(regular(join(folder,'foundation.v1.json')))
    requireThat(pack.records.length===4 && pack.records.every(({snapshot,receipt}) =>
      validate(receipt) && receipt.scope==='metadata' && hash(snapshot)===receipt.copy_sha256),
      'discovery pack changed')
  }
  const rows = json(regular(join(folder,'manifest.json')))
  requireThat(Array.isArray(rows),'invalid manifest')
  const manifest = new Map()
  for (const row of rows) {
    requireThat(typeof row.id==='string' && identifier.test(row.id),'invalid id')
    if (manifest.has(row.id)) reject('duplicate output',row.id)
    manifest.set(row.id,row)
  }
  const items = new Map()
  function collect(base, type) {
    for (const path of list(join(root,base),true)) {
      if (base==='ip-evidence' && (['README.md','schema.json'].includes(path) || path.startsWith('_fixtures/'))) continue
      const id = path.slice(0,-5)
      if (!path.endsWith('.json') || !identifier.test(id) || items.has(id)) {
        reject('invalid inventory member')
        continue
      }
      const bytes = regular(join(root,base,path))
      items.set(id,{type, data:json(bytes), digest:hash(bytes)})
    }
  }
  collect('ip-evidence','evidence')
  for (const type of kinds) collect('source-lawfulness/outputs/'+type,type)
  for (const path of list(join(folder,'outputs'),true))
    if (!kinds.includes(path.split('/')[0])) reject('unknown output type')
  count = items.size
  for (const id of manifest.keys()) if (!items.has(id)) reject('missing output',id)
  for (const path of list(join(root,'ip-evidence-receipts'),true)) {
    if (path.startsWith('dropped/')) {
      if (!/^dropped\/[a-z0-9-]+\.json$/.test(path)) { reject('invalid exclusion path'); continue }
      try {
        const record=json(regular(join(root,'ip-evidence-receipts',path)))
        if (!record || Array.isArray(record) || typeof record!=='object' ||
            record.item!==path.slice('dropped/'.length,-5)) reject('invalid exclusion')
      } catch { reject('invalid exclusion') }
    } else if ((!path.endsWith('.json') ||
        items.get(path.slice(0,-5))?.type!=='evidence')) reject('orphan model receipt')
  }
  const receipts = new Map()
  for (const path of list(join(folder,'receipts'),true)) {
    if (!/^v1\/[a-zA-Z0-9_-]+\.json$/.test(path)) { reject('invalid receipt path'); continue }
    const raw = regular(join(folder,'receipts',path))
    const r = json(raw)
    try {
      if (!validate(r) || path!=='v1/'+r.receipt+'.json' || !validReceipt(r)) reject('invalid acquisition')
      else receipts.set(r.receipt,{r, digest:hash(raw)})
    } catch { reject('unrecognised origin') }
  }
  if (!count) {
    if (receipts.size) reject('unbound receipt')
    return inventory && archived>0 ? 0 : 2
  }
  const approvals = rights(register,root)
  const visited = new Set()
  const resolved = new Map()
  function lineage(id, stack = new Set()) {
    if (resolved.has(id)) return resolved.get(id)
    const row = manifest.get(id)
    requireThat(row && items.has(id) && !stack.has(id),'broken lineage')
    requireThat(Array.isArray(row.parents) && Array.isArray(row.receipts),'missing lineage')
    stack.add(id)
    const ids = new Set(row.receipts)
    for (const parent of row.parents) for (const ref of lineage(parent,stack)) ids.add(ref)
    stack.delete(id)
    requireThat(ids.size>0,'unreceipted leaf')
    resolved.set(id,ids)
    return ids
  }
  for (const [id,{type,data,digest}] of items) {
    const row = manifest.get(id)
    if (!row) { reject('unlisted output',id); continue }
    try {
      requireThat(digest===row.sha256 && kinds.includes(row.use) && ['internal','public'].includes(row.audience),'invalid output')
      const refs = lineage(id)
      if (type==='evidence') {
        requireThat(row.parents.length===0 && ['atom','cite'].includes(row.use) && data.topic+'/'+data.id===id &&
          row.receipts.length===1 && clean(JSON.stringify(data.source)), 'unbound evidence')
        const e = json(regular(join(root,'ip-evidence-receipts',id+'.json')))
        const r = receipts.get(row.receipts[0])?.r
        requireThat(Object.keys(e).every(k=>['item','checked_sha256','source','source_file','checks','baseline_probes'].includes(k)) &&
          r && (['doi','pmid'].includes(data.source.type) || data.source.url===r.origin) &&
          isDeepStrictEqual(data.source,e.source) && data.source.id===r.work &&
          e.source_file.sha256===r.copy_sha256 && clean(JSON.stringify(e.source_file)) &&
          Object.keys(e.source_file).every(k=>['sha256','what','origin','url','upstream'].includes(k)) &&
          ['origin','url'].every(k=>!(k in e.source_file) || e.source_file[k]===r.origin) &&
          (!('upstream' in e.source_file) || isDeepStrictEqual(e.source_file.upstream,r.upstream)) &&
          (!('what' in e.source_file) || (typeof e.source_file.what==='string' && !e.source_file.what.includes('://'))) &&
          ['doi.org','pubmed.ncbi.nlm.nih.gov',...hosts].includes(host(data.source.url)),'source mismatch')
      } else {
        const expected = [...refs].sort().map(ref=>{
          const {r,digest:sha256}=receipts.get(ref)
          const {receipt,work,channel,date,method,license}=r
          return {receipt,work,channel,date,method,license,sha256}
        })
        requireThat(isDeepStrictEqual(data.SOURCE,expected) &&
          isDeepStrictEqual(data.parent_sha256,row.parents.map(p=>items.get(p).digest)) &&
          Object.keys(data).every(k=>['id','parents','receipts','audience','parent_sha256','SOURCE','payload'].includes(k)) &&
          (!('payload' in data) || typeof data.payload==='string'),'stale derivative')
        requireThat(type===row.use && data.id===id && isDeepStrictEqual(row.parents,data.parents) &&
          isDeepStrictEqual(row.receipts,data.receipts) && data.audience===row.audience,'unbound derivative')
      }
      for (const ref of refs) {
        const entry = receipts.get(ref)
        requireThat(entry,'missing acquisition')
        visited.add(ref)
        const {r,digest:receiptHash} = entry
        const a = approvals?.get(r.review)
        if (!r.uses.includes(row.use) || (approvals && !(a && a.status==='approved' &&
            a.obligations_met===true && a.receipt_sha256===receiptHash &&
            a.copy_sha256===r.copy_sha256 && a.terms_sha256===r.terms_sha256 &&
            Array.isArray(a.uses) && a.uses.includes(row.use) && a.audience===row.audience)))
          reject('use denied',id,ref,row.use,hash(r.work))
      }
    } catch { reject('invalid binding or ancestry',id) }
  }
  for (const ref of receipts.keys()) if (!visited.has(ref)) reject('unbound acquisition','',ref)
  if ([...items.values()].some(x=>x.type==='evidence')) runOriginalChecks(root)
  return approvals ? 0 : 2
}

let exit = 2
let mode = 'publish'
try {
  const {values} = parseArgs({ options: {root:{type:'string'}, register:{type:'string'}, inventory:{type:'boolean'}} })
  if (values.inventory) mode='inventory'
  if (values.register) requireThat(values.root && realpathSync(values.root)!==realpathSync(repo),
    'use the independently provisioned register for this repository')
  exit = check(realpathSync(values.root || repo),values.register || process.env.CARSI_RIGHTS_REGISTER,values.inventory)
} catch (error) {
  if (error.code!=='ENOENT' && !(error instanceof SyntaxError)) reject('invalid input or archive')
}
if (findings.length) exit=1
if (exit===2) findings.push({reason:'empty scope or unavailable evidence',exit})
findings.sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b),'en'))
console.log(JSON.stringify({mode,archived,count,exit,findings}))
process.exitCode=exit
