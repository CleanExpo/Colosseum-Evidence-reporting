// Small structured logger. JSON lines in production (easy to ship to any log service), readable lines in development.
type Level = 'debug' | 'info' | 'warn' | 'error'
const ORDER: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 }

const threshold = () => ORDER[(process.env.LOG_LEVEL as Level) in ORDER ? (process.env.LOG_LEVEL as Level) : 'info']
const isProd = () => process.env.NODE_ENV === 'production'

// Keys that must never reach the logs, even by accident.
const SECRET = /pass(word)?|secret|token|authorization|cookie|api[-_]?key|card/i

function clean(value: unknown, depth = 0): unknown {
  if (value instanceof Error) return { name: value.name, message: value.message, ...(isProd() ? {} : { stack: value.stack?.split('\n').slice(0, 6).join('\n') }), ...('code' in value ? { code: (value as { code?: unknown }).code } : {}) }
  if (!value || typeof value !== 'object' || depth > 3) return value
  if (Array.isArray(value)) return value.slice(0, 20).map(v => clean(v, depth + 1))
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, SECRET.test(k) ? '[redacted]' : clean(v, depth + 1)]))
}

function write(level: Level, msg: string, fields: Record<string, unknown> = {}) {
  if (ORDER[level] < threshold()) return
  const data = clean(fields) as Record<string, unknown>
  const out = level === 'error' ? console.error : level === 'warn' ? console.warn : console.log
  if (isProd()) { out(JSON.stringify({ time: new Date().toISOString(), level, msg, ...data })); return }
  const extra = Object.keys(data).length ? ' ' + Object.entries(data).map(([k, v]) => `${k}=${typeof v === 'string' ? v : JSON.stringify(v)}`).join(' ') : ''
  out(`${new Date().toISOString().slice(11, 23)} ${level.toUpperCase().padEnd(5)} ${msg}${extra}`)
}

export const log = {
  debug: (msg: string, fields?: Record<string, unknown>) => write('debug', msg, fields),
  info: (msg: string, fields?: Record<string, unknown>) => write('info', msg, fields),
  warn: (msg: string, fields?: Record<string, unknown>) => write('warn', msg, fields),
  error: (msg: string, fields?: Record<string, unknown>) => write('error', msg, fields),
}
