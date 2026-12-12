// Shared helpers for the integration tests. The app runs for real; these helpers talk to it over HTTP
// the way a browser would, and read the database directly only to set up or check payment rows.
import pg from 'pg'
import Stripe from 'stripe'
import { randomBytes } from 'node:crypto'

export const BASE = process.env.TEST_BASE_URL
if (!BASE) throw new Error('Run through npm run test:integration (TEST_BASE_URL is not set)')
// The same build and database, started with SALES_OPEN=false. Used only by the closed-sales tests.
export const BASE_CLOSED = process.env.TEST_BASE_URL_CLOSED
export function closedBase() {
  if (!BASE_CLOSED) throw new Error('TEST_BASE_URL_CLOSED is not set; run through npm run test:integration')
  return BASE_CLOSED
}
const stripeLib = new Stripe('sk_test_fictional_signing_only')

export const uid = () => randomBytes(5).toString('hex')
// Fresh ids in the one format (lib/ids.ts): a record id and a job id no seeded row uses.
const digits = () => String(100000000 + (randomBytes(4).readUInt32BE(0) % 900000000))
export const docRef = () => `DOC-${digits()}`
export const newJobRef = () => `CL-9999-${digits()}`

export class Client {
  constructor(base = BASE) { this.base = base; this.cookie = ''; this.ip = `10.${rand()}.${rand()}.${rand()}` }
  async call(path, { method = 'GET', json, form, headers = {}, origin = this.base } = {}) {
    const res = await fetch(this.base + path, {
      method, redirect: 'manual',
      headers: { ...(origin ? { origin } : {}), 'x-forwarded-for': this.ip, ...(json ? { 'content-type': 'application/json' } : {}), ...(this.cookie ? { cookie: this.cookie } : {}), ...headers },
      body: json ? JSON.stringify(json) : form,
    })
    const set = res.headers.get('set-cookie')
    if (set) this.cookie = set.split(';')[0]
    const buf = Buffer.from(await res.arrayBuffer())
    let data = null; try { data = JSON.parse(buf.toString('utf8')) } catch { /* binary or text */ }
    return { status: res.status, data, buf, headers: res.headers }
  }
}
const rand = () => 1 + Math.floor(Math.random() * 250)

export const PASSWORD = 'harbour lantern quietly 42'

export const closedClient = () => new Client(closedBase())

export async function register(client = new Client(), extra = {}) {
  const email = `it-${uid()}@example.test`
  const r = await client.call('/api/auth/register', { method: 'POST', json: { name: 'Fictional Tester', email, password: PASSWORD, organisation: `Fictional Co ${uid()}`, ...extra } })
  if (r.status !== 201) throw new Error(`register failed ${r.status} ${JSON.stringify(r.data)}`)
  return { client, email, user: r.data.user }
}

export async function workspace(client) {
  const r = await client.call('/api/workspace')
  if (r.status !== 200) throw new Error(`workspace ${r.status}`)
  return r.data
}

// The upload route only fills a record row that already exists, and only the row whose server-made upload key the
// upload carries (UNI-3904). By default the record is saved first, as the app does, and the key from that save is
// used. A test that saved the record itself gets the key this client was given, or the newest row in that job.
const keysByClient = new WeakMap()
export const rememberKeys = (client, reply) => { const m = keysByClient.get(client) ?? new Map(); for (const [ref, key] of Object.entries(reply?.data?.uploadKeys ?? {})) m.set(ref, key); keysByClient.set(client, m); return reply }
export async function upload(client, { ref = docRef(), jobRef = 'CL-2025-041', name = 'evidence.png', type = 'image/png', bytes = PNG, kind = 'Photographs', withRecord = true, key } = {}) {
  if (withRecord) rememberKeys(client, await client.call('/api/workspace/sync', { method: 'PUT', json: { records: { create: [{ id: ref, jobId: jobRef, name, type: kind, date: '01 Dec 2026', size: '1 KB', status: 'Needs review' }] } } }).catch(() => null))
  if (key === undefined && withRecord) key = keysByClient.get(client)?.get(ref) ?? (await db().query('SELECT id FROM "Record" WHERE ref = $1 AND "jobRef" = $2 ORDER BY "createdAt" DESC LIMIT 1', [ref, jobRef])).rows[0]?.id
  const form = new FormData()
  form.set('file', new File([bytes], name, { type }))
  form.set('ref', ref); form.set('jobRef', jobRef); form.set('type', kind); form.set('date', '01 Dec 2026')
  if (key !== undefined) form.set('key', key)
  return client.call('/api/files', { method: 'POST', form }).then(r => ({ ...r, ref }))
}

// A real 1x1 PNG.
export const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAwS2OUAAAAABJRU5ErkJggg==', 'base64')

// ---- database (payment fixtures only) ----
let pool
export function db() { pool ??= new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL, max: 4 }); return pool }
export async function closeDb() { if (pool) { await pool.end(); pool = null } }

export async function orgIdOf(email) {
  const r = await db().query('SELECT "organisationId" FROM "User" WHERE email = $1', [email])
  return r.rows[0].organisationId
}
export async function credits(orgId) {
  return (await db().query('SELECT credits FROM "Organisation" WHERE id = $1', [orgId])).rows[0].credits
}
// What /api/billing/checkout would have stored before sending the buyer to Stripe.
export async function pendingPayment(orgId, { itemId = 'pack-50', itemName = 'Professional report pack', credits: c = 50, amountCents = 9900 } = {}) {
  const sessionId = `cs_test_fictional_${uid()}`
  await db().query('INSERT INTO "Payment" (id, "organisationId", "stripeSessionId", "itemId", "itemName", credits, "amountCents", currency, status) VALUES ($1,$2,$3,$4,$5,$6,$7,\'aud\',\'pending\')', [`pay_${uid()}`, orgId, sessionId, itemId, itemName, c, amountCents])
  return sessionId
}
export async function paymentCount(orgId) {
  return (await db().query('SELECT count(*)::int AS n FROM "Payment" WHERE "organisationId" = $1', [orgId])).rows[0].n
}
export async function payment(sessionId) {
  return (await db().query('SELECT * FROM "Payment" WHERE "stripeSessionId" = $1', [sessionId])).rows[0]
}

// ---- Stripe webhook events, signed with the test secret the harness gave the app ----
export function signedEvent(type, object, id = `evt_test_${uid()}`) {
  const payload = JSON.stringify({ id, object: 'event', type, api_version: '2025-01-01', created: Math.floor(Date.now() / 1000), data: { object } })
  const header = stripeLib.webhooks.generateTestHeaderString({ payload, secret: process.env.TEST_WEBHOOK_SECRET })
  return { id, payload, header }
}
export function sendWebhook({ payload, header }, base = BASE) {
  return fetch(`${base}/api/billing/webhook`, { method: 'POST', headers: { 'stripe-signature': header, 'content-type': 'application/json' }, body: payload })
    .then(async r => ({ status: r.status, data: await r.json().catch(() => null) }))
}
export const sendWebhookClosed = ev => sendWebhook(ev, closedBase())
export const completedSession = (sessionId, extra = {}) => ({ id: sessionId, object: 'checkout.session', payment_status: 'paid', amount_total: 9900, currency: 'aud', payment_intent: `pi_test_fictional_${uid()}`, subscription: null, ...extra })
