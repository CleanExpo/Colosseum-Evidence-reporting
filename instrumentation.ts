// Runs once when the server starts. The checks live in a Node-only module so the Edge bundle never sees them.
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { checkStartup } = await import('./lib/server/startup')
    checkStartup()
  }
}
