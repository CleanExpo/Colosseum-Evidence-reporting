import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, readFileSync, cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const guard = fileURLToPath(new URL('../../scripts/check-source-lawfulness.mjs', import.meta.url));
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const json = value => JSON.stringify(value, null, 2) + '\n';
const origin = 'https://pmc.ncbi.nlm.nih.gov/articles/PMC12345/';

function fixture(t, change) {
  const dir = mkdtempSync(join(tmpdir(), 'lawfulness-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const root = join(dir, 'project');
  const register = join(dir, 'outside.json');
  const source = { type: 'doi', title: 'Fictional sample', year: 2020, access: 'open', id: '10.1234/test', url: 'https://doi.org/10.1234/test' };
  const item = { topic: 'topic', id: 'item', source, kind: 'finding', statement: 'A synthetic test item.',
    jurisdiction: 'AU', in_model_baseline: false, verified_at: '2026-01-01',
    verified_by: [{ family: 'human', model: 'reviewer', at: '2026-01-01' }] };
  const copy = sha('synthetic copy');
  const terms = sha('synthetic terms');
  const evidence = { item: 'item', checked_sha256: sha(JSON.stringify({
    id: item.id, kind: item.kind, statement: item.statement, quantitative: null,
  })), source: { ...source }, source_file: { sha256: copy } };
  const receipt = {
    version: 1, receipt: 'r1', work: source.id, edition: '1', channel: 'PMC',
    origin, upstream: [origin], date: '2026-01-01', method: 'download',
    license: 'CC BY 4.0', terms_sha256: terms, copy_sha256: copy,
    scope: 'full', uses: ['atom'], expires: null, review: 'approval-1',
  };
  const approval = {
    review: receipt.review, copy_sha256: copy, terms_sha256: terms,
    uses: ['atom'], audience: 'internal', status: 'approved', obligations_met: true,
  };
  const output = {
    id: 'topic/item', parents: [], receipts: ['r1'], use: 'atom', audience: 'internal',
  };
  const manifest = [output];
  const state = { item, evidence, receipt, approval, output, manifest };
  change(state);
  // Bind the actual fixture bytes after each mutation unless testing digest drift.
  output.sha256 ??= sha(json(item));
  approval.receipt_sha256 ??= sha(json(receipt));
  function put(name, value) {
    const path = join(root, name);
    mkdirSync(dirname(path), { recursive: true });
    if (value !== undefined) writeFileSync(path, json(value));
  }
  put('ip-evidence/topic/item.json', state.item);
  put('ip-evidence-receipts/topic/item.json', state.evidence);
  put('source-lawfulness/manifest.json', manifest);
  put('source-lawfulness/receipts/v1/r1.json', state.receipt);
  for (const [file, value] of Object.entries(state.extra || {})) put(file, value);
  if (state.approval) writeFileSync(register, json([approval]));
  return spawnSync(process.execPath, [guard, '--root', root, '--register', register],
    { encoding: 'utf8', timeout: 15000 });
}

function check(name, expected, change = () => {}) {
  test(name, t => {
    const result = fixture(t, change);
    assert.ifError(result.error);
    assert.equal(result.status, expected, result.stdout + result.stderr);
    // A Node startup error also exits with 1. Require the guard's JSON report.
    const report = JSON.parse(result.stdout);
    assert.equal(report.exit, expected);
    if (expected) assert.ok(report.findings.length);
  });
}

check('approved atom with matching evidence', 0);
check('approved citation', 0, ({ output, receipt, approval }) => {
  output.use = 'cite';
  receipt.uses = ['cite'];
  approval.uses = ['cite'];
});
check('unavailable external register', 2, s => { delete s.approval; });
check('empty inventory and manifest', 2, s => {
  delete s.item;
  delete s.evidence;
  delete s.receipt;
  s.manifest.length = 0;
});

const violations = {
  'unlisted output': s => {
    // Leave the acquisition bound independently, so no orphan can hide an omission.
    derive(s,'cite',true);
    const data = Object.values(s.extra)[0];
    data.parents = [];
    data.parent_sha256 = [];
    data.receipts = ['r1'];
    s.manifest.splice(0,1);
    Object.assign(s.manifest[0], {parents:[], receipts:['r1'], sha256:sha(json(data))});
  },
  'duplicate manifest ID': s => s.manifest.push(s.output),
  'missing acquisition receipt': s => { delete s.receipt; },
  'derivative leaf with no receipts': s => {
    // No leftover receipt, evidence item or parent can cause a second rejection.
    const leaf = {id:'leaf/one',parents:[],receipts:[],audience:'internal',
      parent_sha256:[],SOURCE:[],payload:'Synthetic research note.'};
    s.manifest.splice(0,1,{id:leaf.id,parents:[],receipts:[],audience:'internal',
      use:'export',sha256:sha(json(leaf))});
    s.extra = {'source-lawfulness/outputs/export/leaf/one.json':leaf};
    delete s.item;
    delete s.evidence;
    delete s.receipt;
  },
  'dangling parent': s => s.output.parents.push('topic/absent'),
  'lineage cycle': s => s.output.parents.push(s.output.id),
  'different source URL': s => { s.evidence.source.url += '-other'; },
  'wrong receipt work': s => { s.receipt.work = '10.1234/other'; },
  'stale output digest': s => { s.output.sha256 = sha('old item'); },
  'stale receipt approval': s => { s.approval.receipt_sha256 = sha('old receipt'); },
  'changed evidence copy': s => { s.evidence.source_file.sha256 = sha('other copy'); },
  'different approved copy': s => { s.approval.copy_sha256 = sha('old copy'); },
  'different approved terms': s => { s.approval.terms_sha256 = sha('old terms'); },
  'revoked approval': s => { s.approval.status = 'revoked'; },
  'unmet obligations': s => { s.approval.obligations_met = false; },
  'unauthorised audience': s => { s.output.audience = 'public'; },
  'approval allows citation only': s => { s.approval.uses = ['cite']; },
  'receipt allows citation only': s => { s.receipt.uses = ['cite']; },
  'citation-only embedding': s => {
    s.output.use = 'cite';
    s.approval.uses = ['cite'];
    s.receipt.uses = ['cite'];
    derive(s,'embed',false);
  },
  'discovery metadata': s => { s.receipt.scope = 'metadata'; },
  'expired grant': s => { s.receipt.expires = '2026-01-02'; },
  'future acquisition': s => { s.receipt.date = '2999-01-01'; },
  'invalid calendar date': s => { s.receipt.date = '2025-02-29'; },
  'unknown receipt field': s => { s.receipt.extra = true; },
  'unapproved origin host': s => { s.receipt.origin = 'https://unknown.invalid/'; },
  'reversed PMC host': s => { s.receipt.origin = 'https://gov.nih.nlm.ncbi.pmc/'; },
  'unknown upstream host': s => s.receipt.upstream.push('https://unknown.invalid/'),
  'indirect shadow source': s => s.receipt.upstream.push(origin + 'Library-Genesis'),
  'encoded shadow source on approved host': s =>
    s.receipt.upstream.push(origin + 'via/%53ci%2DHub'),
  'Unicode shadow source on approved host': s =>
    s.receipt.upstream.push(origin + 'via/Ｂｏｏｋｓ３'),
};
for (const [name, change] of Object.entries(violations)) check(name, 1, change);

function derive(s, kind, grant) {
  if (grant) {
    s.approval.uses.push(kind);
    s.receipt.uses.push(kind);
  }
  const { receipt, work, channel, date, method, license } = s.receipt;
  const data = { id: 'derived/one', parents: [s.output.id], receipts: [], audience: 'internal',
    parent_sha256: [sha(json(s.item))],
    SOURCE: [{ receipt, work, channel, date, method, license, sha256: sha(json(s.receipt)) }] };
  s.extra = { [`source-lawfulness/outputs/${kind}/derived/one.json`]: data };
  s.manifest.push({ id: data.id, parents: data.parents, receipts: [], audience: data.audience, use: kind, sha256: sha(json(data)) });
}
for (const kind of ['cite','thesis','corpus','embed','train','export']) {
  check(`allowed derivative: ${kind}`, 0, s => derive(s, kind, true));
  check(`ancestor lacks ${kind} permission`, 1, s => derive(s, kind, false));
}
check('undeclared derivative', 1, s => {
  derive(s, 'export', true);
  s.manifest.pop();
});
check('unknown output category', 1, s => {
  s.extra = { 'source-lawfulness/outputs/unknown/topic/a.json': {} };
});
check('extra active model receipt', 1, s => {
  s.extra = { 'ip-evidence-receipts/topic/extra.json': s.evidence };
});
for (const label of ["Anna's Archive", "Sci-Hub", "LibGen", "PiLiMi", "Z-Library", "Books3"]) {
  check('reject upstream ' + label, 1, s => { s.receipt.method = 'via ' + label; });
}
check('unknown terms cannot grant rights', 1, s => { s.receipt.license = 'Unknown terms'; });
check('Bookshelf path restricted upstream', 1, s => {
  s.receipt.upstream.push('https://www.ncbi.nlm.nih.gov/pubmed/123');
});
check('unrecognised copy location', 1, s => {
  s.evidence.source_file.origin = 'https://unlisted.invalid/copy';
});
check('root must check statement binding', 1, s => { s.item.statement = 'The synthetic observation changed after the check.'; });
check('root must check model runs', 1, s => {
  s.item.verified_by = ['claude','gpt'].map(family => ({family,model:'test',at:'2026-01-01'}));
});
check('root must check dropped history', 1, s => {
  s.extra = {'ip-evidence-receipts/dropped/item.json': {item:'item'}};
});
check('invalid excluded record', 1, s => {
  s.extra = {'ip-evidence-receipts/dropped/history.json': null};
});
check('old export cannot inherit a changed source', 1, s => {
  derive(s,'export',true);
  s.receipt.edition = '2';
});
check('old export cannot inherit a changed parent', 1, s => {
  derive(s,'export',true);
  s.item.jurisdiction = 'NZ';
});
check('conflicting citation source', 1, s => {
  derive(s,'cite',true);
  const data = Object.values(s.extra)[0];
  data.SOURCE[0].work = 'different';
  s.manifest[1].sha256 = sha(json(data));
});
for (const side of ['approval','receipt']) {
  check('ancestor needs export on ' + side, 1, s => {
    s[side==='approval'?'receipt':'approval'].uses.push('export');
    derive(s,'export',false);
  });
}
function chain(s, omit) {
  for (const [key, grant] of Object.entries({receipt:s.receipt,approval:s.approval})) {
    grant.uses.push('corpus','embed');
    if (key!==omit) grant.uses.push('export');
  }
  derive(s,'corpus',false);
  const first = Object.values(s.extra)[0];
  let parent = first;
  for (const kind of ['embed','export']) {
    const id = 'derived/' + kind;
    const node = { ...first, id, parents:[parent.id], parent_sha256:[sha(json(parent))] };
    s.extra['source-lawfulness/outputs/'+kind+'/'+id+'.json'] = node;
    s.manifest.push({ id, use:kind, audience:'internal', receipts:[], parents:node.parents, sha256:sha(json(node)) });
    parent = node;
  }
}
check('all grants across four generations', 0, s => chain(s));
for (const side of ['receipt','approval'])
  check('four generations missing export on '+side, 1, s => chain(s,side));

test('inventory checks archived bytes and dropped history even without active inputs', t => {
  const root = mkdtempSync(join(tmpdir(), 'archive-custody-'));
  t.after(() => rmSync(root, {recursive:true, force:true}));
  const project = dirname(dirname(guard));
  for (const part of ['review','foundation.v1.json'])
    cpSync(join(project,'source-lawfulness',part),join(root,'source-lawfulness',part),{recursive:true});
  writeFileSync(join(root,'source-lawfulness/manifest.json'),'[]\n');
  const dropped = join(root,'ip-evidence-receipts/dropped');
  mkdirSync(dropped,{recursive:true});
  function audit(code, reason) {
    const result = spawnSync(process.execPath,[guard,'--root',root,'--inventory'],{encoding:'utf8'});
    assert.equal(result.status,code,result.stdout);
    const report = JSON.parse(result.stdout);
    assert.equal(report.mode,'inventory');
    if (reason) assert.equal(report.findings[0].reason,reason);
    else assert.equal(report.archived,6);
  }
  audit(0);
  writeFileSync(join(dropped,'bad.json'),'{');
  audit(1,'invalid exclusion');
  rmSync(join(dropped,'bad.json'));
  const orphan = join(dropped,'../unexpected');
  mkdirSync(orphan);
  writeFileSync(join(orphan,'one.json'),'{}');
  audit(1,'orphan model receipt');
  rmSync(orphan,{recursive:true});
  const archive = join(root,'source-lawfulness/review');
  const index = join(archive,'inventory.json');
  const body = JSON.parse(readFileSync(index));
  const file = join(archive,Object.keys(body)[0]);
  const bytes = readFileSync(file);
  appendFileSync(file,' ');
  audit(1,'invalid input or archive');
  writeFileSync(file,bytes);
  writeFileSync(join(archive,'extra.json'),'{}');
  audit(1,'invalid input or archive');
  rmSync(join(archive,'extra.json'));
  audit(0);
  // Reverse key order only: valid canonical JSON, same member hashes, different pinned index.
  writeFileSync(index,json(Object.fromEntries(Object.entries(body).reverse())));
  audit(1,'invalid input or archive');
});
check('reject conflicting top-level model upstream',1,s=>{s.evidence.upstream=['via LibGen'];});
check('reject conflicting top-level model origin',1,s=>{s.evidence.origin='https://unlisted.invalid/paper';});
check('renamed rejection is not a new identity',1,s=>{
  s.extra={'ip-evidence-receipts/dropped/item-old.json':{item:'item'}};
});
function report(s,which) {
  const url='https://iris.who.int/handle/REPORT-1';
  Object.assign(s.receipt,{work:'REPORT-1',channel:'WHO-IRIS',origin:url,upstream:[url]});
  Object.assign(s.item.source,{type:'gov-report',id:'REPORT-1',url:'https://iris.who.int/handle/REPORT-'+which});
  s.evidence.source={...s.item.source};
}
check('report matches acquired location',0,s=>report(s,1));
check('same host but different report',1,s=>report(s,2));
check('evidence items are acquisition roots only',1,s=>{
  const second={...s.item,id:'second',statement:'Another distinct synthetic observation.'};
  const model={...s.evidence,item:'second',checked_sha256:sha(JSON.stringify({
    id:second.id,kind:second.kind,statement:second.statement,quantitative:null
  }))};
  s.extra={'ip-evidence/topic/second.json':second,'ip-evidence-receipts/topic/second.json':model};
  s.manifest.push({...s.output,id:'topic/second',parents:['topic/item'],sha256:sha(json(second))});
});
