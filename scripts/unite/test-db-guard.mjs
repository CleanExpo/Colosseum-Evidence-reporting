// The integration suite creates and deletes rows. It may only ever point at a throwaway database:
// a local host and a database name ending in _test. Anything else is refused before migrations run.
const LOCAL = new Set(['localhost', '127.0.0.1', '[::1]', '::1'])
export function assertThrowawayDatabase(url) {
  let u
  try { u = new URL(url) } catch { throw new Error('DATABASE_URL is not a valid URL') }
  if (!/^postgres(ql)?:$/.test(u.protocol)) throw new Error(`DATABASE_URL must be postgresql://, got ${u.protocol}`)
  if (!LOCAL.has(u.hostname)) throw new Error(`refusing a non-local database host: ${u.hostname}`)
  const name = decodeURIComponent(u.pathname.replace(/^\//, ''))
  if (!/_test$/.test(name)) throw new Error(`refusing database "${name}": the name must end in _test`)
  return name
}
export function selectAreas(only, available) {
  const want = String(only || '').split(',').map(s => s.trim()).filter(Boolean)
  const unknown = want.filter(a => !available.includes(a))
  if (unknown.length) throw new Error(`unknown TEST_ONLY area(s): ${unknown.join(', ')}; known: ${available.join(', ')}`)
  const chosen = want.length ? available.filter(a => want.includes(a)) : available
  if (chosen.length === 0) throw new Error('no test files selected')
  return chosen
}
