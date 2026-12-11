// Fake Mailtrap for the integration harness. Runs as its own process because the harness runs the test files
// with spawnSync, which blocks the harness's event loop and would starve an in-process server.
//
//   node scripts/unite/fake-mailtrap.mjs <port>
//
//   POST /api/send   records the request and answers like Mailtrap does ({ success, message_ids })
//   GET  /__sent     the recorded requests (the tests read it)
// A recipient whose address starts with "fail-" gets Mailtrap's documented error shape with HTTP 500.
// A recipient whose address starts with "slow-" is answered after 2 seconds (timing tests).
import { createServer } from 'node:http'

const port = Number(process.argv[2])
if (!Number.isInteger(port) || port < 1024) { console.error('usage: node fake-mailtrap.mjs <port>'); process.exit(2) }

const sent = []
createServer((req, res) => {
  let raw = ''
  req.on('data', c => { raw += c })
  req.on('end', () => {
    const send = (code, obj) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)) }
    if (req.method === 'GET' && req.url === '/__sent') return send(200, sent)
    if (req.method === 'POST' && req.url === '/api/send') {
      let body = null; try { body = JSON.parse(raw) } catch { /* recorded as null */ }
      sent.push({ authorization: req.headers.authorization ?? null, contentType: req.headers['content-type'] ?? null, body })
      if (body?.to?.[0]?.email?.startsWith('fail-')) return send(500, { success: false, errors: ['fake mailbox: forced failure'] })
      if (body?.to?.[0]?.email?.startsWith('slow-')) return void setTimeout(() => send(200, { success: true, message_ids: ['fake-slow'] }), 2000)
      return send(200, { success: true, message_ids: ['fake-1'] })
    }
    send(404, { success: false, errors: ['not found'] })
  })
}).listen(port, '127.0.0.1', () => console.log(`fake mailtrap on ${port}`))
