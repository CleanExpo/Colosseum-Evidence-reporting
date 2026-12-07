import { db } from '@/lib/server/db'
import { handle, HttpError, requireUser } from '@/lib/server/http'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export const GET = handle(async (_request: Request, ctx: { params: Promise<{ ref: string }> }) => {
  const user = await requireUser()
  const { ref } = await ctx.params
  const record = await db.record.findUnique({ where: { organisationId_ref: { organisationId: user.organisationId, ref } }, select: { name: true, mime: true, fileData: true } })
  if (!record?.fileData) throw new HttpError(404, 'File not found')
  const mime = record.mime ?? 'application/octet-stream'
  const inline = /^(image\/|application\/pdf$)/.test(mime)
  return new Response(Buffer.from(record.fileData), {
    headers: {
      'Content-Type': mime,
      'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(record.name)}`,
      'Cache-Control': 'private, max-age=300',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
    },
  })
})
