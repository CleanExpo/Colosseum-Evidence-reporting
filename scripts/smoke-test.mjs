// End-to-end smoke test for the Colosseum API. Runs against a running server and a real database.
//
//   pnpm dev                       (in one terminal)
//   pnpm test:api                  (in another; defaults to http://localhost:3000)
//   pnpm test:api https://staging.example.com.au
//
// It creates a throwaway account, exercises every main route, then deletes the account again.
// Registration is limited to 10 per hour per IP, so run it a few times an hour at most.
import 'dotenv/config'
import Stripe from 'stripe'

const BASE = (process.argv[2] || process.env.SMOKE_URL || 'http://localhost:3000').replace(/\/$/, '')
const results = []
let cookie = ''
let failed = 0

const green = s => `\x1b[32m${s}\x1b[0m`, red = s => `\x1b[31m${s}\x1b[0m`, dim = s => `\x1b[2m${s}\x1b[0m`
function check(name, pass, detail = '') {
  results.push({ name, pass })
  if (!pass) failed++
  console.log(`${pass ? green('PASS') : red('FAIL')}  ${name}${detail ? dim(`  ${detail}`) : ''}`)
}
function skip(name, why) { console.log(`${dim('SKIP')}  ${name}${dim(`  ${why}`)}`) }

async function call(path, { method = 'GET', json, form, headers = {} } = {}) {
  const res = await fetch(BASE + path, {
    method, redirect: 'manual',
    headers: { origin: BASE, ...(json ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { cookie } : {}), ...headers },
    body: json ? JSON.stringify(json) : form,
  })
  const setCookie = res.headers.get('set-cookie')
  if (setCookie) cookie = setCookie.split(';')[0]
  const text = await res.text()
  let data = null; try { data = JSON.parse(text) } catch { /* not json */ }
  return { status: res.status, data, text, headers: res.headers }
}

const email = `smoke+${Date.now()}@example.com`
const password = 'smoke test harbour 7'

async function main() {
  console.log(`\nColosseum smoke test → ${BASE}\n`)

  // Health
  let r = await call('/api/health').catch(e => { console.log(red(`Can't reach ${BASE}. Is the server running?`)); throw e })
  check('health: config and database ok', r.status === 200 && r.data?.status === 'ok', JSON.stringify(r.data?.checks))
  const features = r.data?.features ?? {}
  check('security headers present', r.headers.get('x-frame-options') === 'DENY' && r.headers.get('x-content-type-options') === 'nosniff')

  // Auth guard and error shape
  r = await call('/api/workspace')
  check('signed out: 401 with error, code and requestId', r.status === 401 && r.data?.code === 'unauthenticated' && !!r.data?.requestId && r.headers.get('x-request-id') === r.data.requestId)
  r = await call('/dashboard')
  check('dashboard redirects to login when signed out', [307, 308].includes(r.status) && (r.headers.get('location') ?? '').includes('/login'))
  r = await call('/app')
  check('old /app redirects to /dashboard', r.status === 308 && (r.headers.get('location') ?? '').endsWith('/dashboard'))

  // Register
  r = await call('/api/auth/register', { method: 'POST', json: { name: 'Smoke Test', email, password: 'short', organisation: 'Smoke Co' } })
  check('register: short password rejected with field error', r.status === 422 && !!r.data?.fields?.password, r.data?.error)
  r = await call('/api/auth/register', { method: 'POST', json: { name: 'Smoke Test', email, password: 'password123', organisation: 'Smoke Co' } })
  check('register: common password rejected', r.status === 422 && r.data?.code === 'weak_password')
  r = await call('/api/auth/register', { method: 'POST', json: { name: 'Smoke Test', email, password, organisation: 'Smoke Restoration', state: 'NSW' } })
  check('register: account created and signed in', r.status === 201 && cookie.startsWith('colosseum_session='), r.data?.error)
  if (r.status !== 201) throw new Error(`Registration failed: ${r.data?.error ?? r.status}`)
  const savedCookie = cookie
  cookie = ''
  r = await call('/api/auth/register', { method: 'POST', json: { name: 'Smoke Test', email, password, organisation: 'Again' } })
  check('register: duplicate email gives 409', r.status === 409 && r.data?.code === 'email_taken')
  cookie = savedCookie

  // Cross-site protection
  r = await call('/api/account', { method: 'PATCH', json: { organization: 'Evil', name: 'Evil', role: '' }, headers: { origin: 'https://evil.example' } })
  check('cross-site request blocked', r.status === 403)

  // Workspace
  r = await call('/api/auth/me')
  check('me: returns the user', r.status === 200 && JSON.stringify(r.data).includes(email))
  r = await call('/api/workspace')
  const store = r.data?.store
  check('workspace: loads with the sample job', r.status === 200 && store?.jobs?.length > 0)
  const jobRef = store?.jobs?.[0]?.id
  r = await call('/api/account', { method: 'PATCH', json: { organization: 'Smoke Restoration Pty Ltd', name: 'Smoke Tester', role: 'Technician', state: 'VIC' } })
  check('account: profile updated', r.status === 200)
  r = await call('/api/workspace/sync', { method: 'PUT', json: { settings: { onboarded: true } } })
  check('workspace sync: saves changes', r.status === 200, r.data?.error)

  // Files. The upload route fills a record the save already created (UNI-3904), so save the records first.
  const smokeRecord = ref => ({ id: ref, jobId: jobRef, name: 'smoke-lab.pdf', type: 'Laboratory results', date: '06 Dec 2026', size: '1 KB', status: 'Needs review' })
  r = await call('/api/workspace/sync', { method: 'PUT', json: { records: { create: [smokeRecord('DOC-900'), smokeRecord('DOC-901')] } } })
  check('workspace sync: records saved before upload', r.status === 200, r.data?.error)
  const keys = r.data?.uploadKeys ?? {}
  check('workspace sync: upload keys returned', typeof keys['DOC-900'] === 'string' && typeof keys['DOC-901'] === 'string')
  const pdf = new FormData()
  pdf.append('file', new Blob(['%PDF-1.4\n% smoke test\n'], { type: 'application/pdf' }), 'smoke-lab.pdf')
  pdf.append('ref', 'DOC-900'); pdf.append('key', keys['DOC-900'] ?? ''); pdf.append('jobRef', jobRef); pdf.append('type', 'Laboratory results'); pdf.append('date', '06 Dec 2026')
  r = await call('/api/files', { method: 'POST', form: pdf })
  check('upload: PDF accepted', r.status === 201, r.data?.error)
  r = await call('/api/files/DOC-900')
  check('download: own file returned', r.status === 200 && r.text.startsWith('%PDF'))
  const fake = new FormData()
  fake.append('file', new Blob(['MZ this is not a pdf'], { type: 'application/pdf' }), 'invoice.pdf')
  fake.append('ref', 'DOC-901'); fake.append('key', keys['DOC-901'] ?? ''); fake.append('jobRef', jobRef); fake.append('type', 'x'); fake.append('date', 'x')
  r = await call('/api/files', { method: 'POST', form: fake })
  check('upload: renamed non-PDF rejected', r.status === 415 && r.data?.code === 'content_mismatch')

  // Reports
  r = await call('/api/reports/export', { method: 'POST', json: { jobRef, mode: 'professional' } })
  check('export: professional blocked without credits', r.status === 402 && r.data?.code === 'no_credits')
  r = await call('/api/reports/export', { method: 'POST', json: { jobRef, mode: 'free' } })
  check('export: free draft recorded', r.status === 200)
  r = await call('/api/report-draft', { method: 'POST', json: { job: { id: jobRef, name: 'Smoke job', address: '1 Test St', client: 'Owner', incidentDate: '01 Dec 2026', description: '' }, records: [{ id: 'DOC-900', name: 'smoke-lab.pdf', type: 'Laboratory results', date: '06 Dec 2026', status: 'Needs review' }], findings: [] } })
  check(`report draft: ${features.ai ? 'AI' : 'template'} draft returned`, r.status === 200 && !!r.data?.draft?.executiveSummary, r.data?.note ?? r.data?.draft?.source)

  // Billing
  r = await call('/api/billing')
  check('billing: balance and history load', r.status === 200 && typeof r.data?.billing?.credits === 'number')
  // SALES_OPEN here must match the server under test (CI starts it with SALES_OPEN unset, so closed).
  // Each branch asserts the behaviour of its own state, so a mismatch between this script and the server fails.
  const salesOpen = process.env.SALES_OPEN === 'true'
  r = await call('/api/billing/checkout', { method: 'POST', json: { itemId: 'pack-50' } })
  const confirm = await call('/api/billing/confirm?session_id=cs_smoke_unknown')
  if (!salesOpen) {
    check('checkout: closed until release authority (403 sales_closed)', r.status === 403 && r.data?.code === 'sales_closed', `${r.status} ${r.data?.code}`)
    check('confirm: closed until release authority (403 sales_closed)', confirm.status === 403 && confirm.data?.code === 'sales_closed', `${confirm.status} ${confirm.data?.code}`)
    skip('checkout: unknown item 404', 'sales are closed (SALES_OPEN is not true)')
    skip('checkout: Stripe Checkout link created', 'sales are closed (SALES_OPEN is not true)')
  } else {
    check('checkout: open (not refused as sales_closed)', r.data?.code !== 'sales_closed', `${r.status} ${r.data?.code}`)
    check('confirm: open (unknown session is 404, not sales_closed)', confirm.status === 404, `${confirm.status} ${confirm.data?.code}`)
    r = await call('/api/billing/checkout', { method: 'POST', json: { itemId: 'nope' } })
    check('checkout: unknown item 404', r.status === 404, `${r.status} ${r.data?.code}`)
    if (features.payments) {
      r = await call('/api/billing/checkout', { method: 'POST', json: { itemId: 'pack-50' } })
      const url = r.data?.url ?? ''
      check('checkout: Stripe Checkout link created', r.status === 200 && url.startsWith('https://checkout.stripe.com/'), r.data?.error ?? url.slice(0, 60))
    } else skip('checkout: Stripe Checkout link created', 'STRIPE_SECRET_KEY not set')
  }

  const whsec = process.env.STRIPE_WEBHOOK_SECRET
  r = await call('/api/billing/webhook', { method: 'POST', json: { id: 'evt_x' }, headers: { 'stripe-signature': 't=1,v1=bad' } })
  check('webhook: bad signature rejected', r.status === 400 || (!whsec && r.status === 503))
  if (whsec && features.payments) {
    const payload = JSON.stringify({ id: `evt_smoke_${Date.now()}`, object: 'event', type: 'customer.created', data: { object: { id: 'cus_smoke', object: 'customer' } } })
    const sig = Stripe.webhooks.generateTestHeaderString({ payload, secret: whsec })
    r = await fetch(`${BASE}/api/billing/webhook`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'stripe-signature': sig }, body: payload }).then(async x => ({ status: x.status, data: await x.json().catch(() => null) }))
    check('webhook: signed event accepted', r.status === 200 && r.data?.received === true)
    r = await fetch(`${BASE}/api/billing/webhook`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'stripe-signature': Stripe.webhooks.generateTestHeaderString({ payload, secret: whsec }) }, body: payload }).then(async x => ({ status: x.status, data: await x.json().catch(() => null) }))
    check('webhook: same event twice is skipped', r.status === 200 && r.data?.duplicate === true)
  } else skip('webhook: signed event accepted', 'STRIPE_WEBHOOK_SECRET not set')

  // Audit log
  r = await call('/api/account/activity')
  const actions = new Set((r.data?.events ?? []).map(e => e.action))
  check('activity log: records register, upload and export', ['auth.register', 'file.uploaded', 'report.exported'].every(a => actions.has(a)), [...actions].join(', '))

  // Password change, logout, login
  r = await call('/api/account', { method: 'POST', json: { currentPassword: 'wrong one', newPassword: 'another harbour 8' } })
  check('password change: wrong current password rejected', r.status === 403 && r.data?.code === 'wrong_password')
  r = await call('/api/account', { method: 'POST', json: { currentPassword: password, newPassword: 'another harbour 8' } })
  check('password change: works', r.status === 200)
  r = await call('/api/auth/logout', { method: 'POST', json: {} })
  r = await call('/api/workspace')
  check('logout: session ended', r.status === 401)
  r = await call('/api/auth/login', { method: 'POST', json: { email, password } })
  check('login: old password refused', r.status === 401 && r.data?.code === 'bad_credentials')
  r = await call('/api/auth/login', { method: 'POST', json: { email: email.toUpperCase(), password: 'another harbour 8' } })
  check('login: new password works (email not case sensitive)', r.status === 200)

  // Password reset
  const keep = cookie; cookie = ''
  r = await call('/api/auth/forgot-password', { method: 'POST', json: { email: `nobody+${Date.now()}@example.com` } })
  check('forgot password: same answer for unknown email', r.status === 200 && r.data?.ok === true)
  r = await call('/api/auth/forgot-password', { method: 'POST', json: { email } })
  check('forgot password: link requested for real account', r.status === 200)
  r = await call('/api/auth/reset-password?token=not-a-real-token-123456789')
  check('reset password: bad link rejected', r.status === 410 && r.data?.code === 'reset_link_invalid')
  cookie = keep

  // Clean up
  r = await call('/api/account', { method: 'DELETE', json: { password: 'another harbour 8', confirm: 'DELETE' } })
  check('cleanup: test account deleted', r.status === 200)
  r = await call('/api/workspace')
  check('cleanup: signed out after delete', r.status === 401)

  console.log(`\n${failed ? red(`${failed} failed`) : green('All passed')}, ${results.length} checks\n`)
  process.exit(failed ? 1 : 0)
}

main().catch(error => { console.error(red(`\nSmoke test stopped: ${error.message}\n`)); process.exit(1) })
