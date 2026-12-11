// Email bodies. Pure (no imports) so unit tests can run them.
const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

// Plain, table-free layout that renders well in Gmail, Outlook and Apple Mail.
export function resetPasswordEmail(name: string, link: string) {
  const first = name.split(' ')[0] || 'there'
  return {
    subject: 'Reset your Colosseum password',
    text: `Hi ${first},\n\nSomeone (hopefully you) asked to reset the password for your Colosseum account.\n\nReset it here (the link works once and expires in 1 hour):\n${link}\n\nIf you didn't ask for this, you can ignore this email. Your password won't change.\n\nColosseum`,
    html: `<div style="font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;max-width:520px;margin:0 auto;padding:32px 24px;color:#0f172a">
  <p style="font-size:18px;font-weight:600;margin:0 0 20px">Colosseum</p>
  <p style="font-size:15px;line-height:1.6;margin:0 0 12px">Hi ${esc(first)},</p>
  <p style="font-size:15px;line-height:1.6;margin:0 0 24px">Someone (hopefully you) asked to reset the password for your Colosseum account.</p>
  <p style="margin:0 0 24px"><a href="${esc(link)}" style="display:inline-block;background:#4f46e5;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:12px 22px;border-radius:10px">Reset password</a></p>
  <p style="font-size:13px;line-height:1.6;color:#475569;margin:0 0 8px">The link works once and expires in 1 hour.</p>
  <p style="font-size:13px;line-height:1.6;color:#475569;margin:0">If you didn't ask for this, ignore this email. Your password won't change.</p>
</div>`,
  }
}
