import { createHash, createHmac, timingSafeEqual } from 'node:crypto'

const TTL_MS = 15 * 60 * 1000

export type ImportPreviewClaims = {
  email: string
  syncMode: string
  payloadHash: string
  catalogVersion: string
  exp: number
}

function previewSecret(): string {
  return process.env.BELADONA_IMPORT_PREVIEW_KEY?.trim() || 'beladona-import-preview'
}

export function hashImportPayload(payload: unknown): string {
  return createHash('sha256').update(stableStringify(payload)).digest('hex')
}

function stableStringify(val: unknown): string {
  if (val === null || typeof val !== 'object') return JSON.stringify(val)
  if (Array.isArray(val)) return `[${val.map(stableStringify).join(',')}]`
  const entries = Object.entries(val as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => a.localeCompare(b))
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(',')}}`
}

export function signImportPreview(input: Omit<ImportPreviewClaims, 'exp'>): string {
  const claims: ImportPreviewClaims = { ...input, exp: Date.now() + TTL_MS }
  const body = Buffer.from(JSON.stringify(claims)).toString('base64url')
  const sig = createHmac('sha256', previewSecret()).update(body).digest('base64url')
  return `${body}.${sig}`
}

export function readImportPreview(token: string): ImportPreviewClaims | null {
  const [body, sig] = token.split('.')
  if (!body || !sig) return null
  const expected = createHmac('sha256', previewSecret()).update(body).digest('base64url')
  const left = Buffer.from(sig)
  const right = Buffer.from(expected)
  if (left.length !== right.length || !timingSafeEqual(left, right)) return null
  try {
    const claims = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as ImportPreviewClaims
    if (!claims?.email || !claims.payloadHash || !claims.catalogVersion || !claims.exp) return null
    if (claims.exp < Date.now()) return null
    return claims
  } catch {
    return null
  }
}
