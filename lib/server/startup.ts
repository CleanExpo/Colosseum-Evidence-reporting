// Node-only startup checks, loaded by instrumentation.ts. Stops a misconfigured
// production server early with a clear message instead of failing on the first request.
import { env, envSummary, EnvError } from '@/lib/server/env'
import { log } from '@/lib/server/log'

export function checkStartup() {
  try {
    env()
  } catch (error) {
    if (error instanceof EnvError) {
      console.error(`\n${error.message}\n`)
      if (process.env.NODE_ENV === 'production') process.exit(1)
      return
    }
    throw error
  }
  log.info('Colosseum server starting', envSummary())
}
