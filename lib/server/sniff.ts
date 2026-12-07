import 'server-only'

// Checks the first bytes of an upload against what the browser claims it is.
// Browsers guess the type from the file name, so a renamed .exe would otherwise pass as a PDF.
const starts = (b: Uint8Array, sig: number[], at = 0) => sig.every((v, i) => b[at + i] === v)
const ascii = (b: Uint8Array, from: number, to: number) => String.fromCharCode(...b.subarray(from, to))

export function sniff(bytes: Uint8Array): string | null {
  if (starts(bytes, [0x25, 0x50, 0x44, 0x46])) return 'application/pdf'
  if (starts(bytes, [0x89, 0x50, 0x4e, 0x47])) return 'image/png'
  if (starts(bytes, [0xff, 0xd8, 0xff])) return 'image/jpeg'
  if (ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 12) === 'WEBP') return 'image/webp'
  if (ascii(bytes, 0, 4) === 'GIF8') return 'image/gif'
  if (ascii(bytes, 4, 8) === 'ftyp' && /^(heic|heix|hevc|mif1|msf1|heif)$/.test(ascii(bytes, 8, 12))) return 'image/heic'
  if (starts(bytes, [0x50, 0x4b, 0x03, 0x04])) return 'application/zip' // docx, xlsx
  if (starts(bytes, [0xd0, 0xcf, 0x11, 0xe0])) return 'application/x-ole' // doc, xls, msg
  return null
}

// Text-like types have no signature. Accept them if they look like text (no NUL bytes in the first 4 KB).
const looksLikeText = (bytes: Uint8Array) => !bytes.subarray(0, 4096).includes(0)

export function contentMatches(claimed: string, bytes: Uint8Array) {
  const found = sniff(bytes)
  if (/^text\/|^message\/rfc822$/.test(claimed)) return found === null && looksLikeText(bytes)
  if (claimed === 'image/heif') return found === 'image/heic'
  if (/openxmlformats/.test(claimed)) return found === 'application/zip'
  if (/^application\/(msword|vnd\.ms-excel|vnd\.ms-outlook)$/.test(claimed)) return found === 'application/x-ole'
  return found === claimed
}

// Keeps the name readable on reports while dropping path parts and control characters.
export function safeFileName(name: string) {
  const base = name.split(/[\\/]/).pop() ?? 'file'
  const clean = base.replace(/[\u0000-\u001f\u007f<>:"|?*]/g, '').replace(/\s+/g, ' ').trim()
  return (clean || 'file').slice(0, 240)
}
