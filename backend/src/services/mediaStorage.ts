import { createHash, randomUUID } from 'node:crypto'
import { PersistenceError, ValidationError } from './errors.js'
import { getSupabaseAdmin, isSharedDeploymentEnvironment } from './supabaseClient.js'

/** Foto e banner. O endereço público não leva o e-mail. */
export const PROFILE_BUCKET = 'perfil'

/** Loja, glossário e bestiário publicados. */
export const CATALOG_BUCKET = 'loja-glossario'

/** Mapas, pistas e downloads. O objeto não fica em URL pública. */
export const PRIVATE_BUCKET = 'revelacoes'

const MAX_BYTES = 2 * 1024 * 1024
const PRIVATE_PREFIX = 'private://'
const ALLOWED_PRIVATE_BUCKETS = new Set([PRIVATE_BUCKET])

type ParsedAsset = { buffer: Buffer; contentType: string; ext: string }

const ALLOWED_IMAGES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
const ALLOWED_DOWNLOADS = new Set([...ALLOWED_IMAGES, 'application/pdf'])

export function catalogImageFolder(input: { kind?: string; shopCategory?: string }): 'loja' | 'glossario' {
  if (input.kind === 'equipment' || input.kind === 'consumable' || input.shopCategory) return 'loja'
  return 'glossario'
}

export function catalogImageIsPrivate(input: { kind?: string }) {
  return input.kind === 'download'
}

function toSafeSlug(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

export function downloadStorageFolder(input: {
  downloadCategory?: string
  clan?: string
  sheetType?: string
}): string | undefined {
  if (input.downloadCategory === 'sheets') {
    const typeSlug = input.sheetType ? toSafeSlug(input.sheetType) : input.clan ? toSafeSlug(input.clan) : ''
    return `fichas/${typeSlug || 'geral'}`
  }
  if (input.downloadCategory === 'handouts') return 'acontecimentos'
  if (input.downloadCategory === 'rules') {
    const clanSlug = input.clan ? toSafeSlug(input.clan) : ''
    return `compendio/${clanSlug || 'geral'}`
  }
  return undefined
}

function matchesMagic(contentType: string, buffer: Buffer) {
  if (contentType === 'image/jpeg') return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff
  if (contentType === 'image/png') return buffer.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))
  if (contentType === 'image/gif') return buffer.subarray(0, 4).toString('ascii') === 'GIF8'
  if (contentType === 'image/webp') {
    return buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  }
  if (contentType === 'application/pdf') {
    return buffer.subarray(0, 5).toString('ascii') === '%PDF-'
  }
  return false
}

export function inspectImage(dataUrl: string): ParsedAsset {
  const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/.exec(dataUrl)
  if (!match) throw new ValidationError('Imagem inválida. Use JPEG, PNG, WebP ou GIF.')
  const contentType = match[1].toLowerCase()
  if (!ALLOWED_IMAGES.has(contentType)) throw new ValidationError('Imagem inválida. Use JPEG, PNG, WebP ou GIF.')
  const buffer = Buffer.from(match[2].replace(/\s/g, ''), 'base64')
  if (buffer.length === 0 || buffer.length > MAX_BYTES) {
    throw new ValidationError('Imagem inválida. O arquivo precisa ter até 2 MB.')
  }
  if (!matchesMagic(contentType, buffer)) {
    throw new ValidationError('Imagem inválida. O conteúdo não corresponde ao formato.')
  }
  const ext =
    contentType === 'image/png'
      ? 'png'
      : contentType === 'image/webp'
        ? 'webp'
        : contentType === 'image/gif'
          ? 'gif'
          : 'jpg'
  return { buffer, contentType, ext }
}

export function inspectDownloadAsset(dataUrl: string): ParsedAsset {
  const match = /^data:([a-zA-Z0-9.+/-]+);base64,([A-Za-z0-9+/=\s]+)$/.exec(dataUrl)
  if (!match) throw new ValidationError('Arquivo inválido. Use PDF, JPEG, PNG, WebP ou GIF.')
  const contentType = match[1].toLowerCase()
  if (!ALLOWED_DOWNLOADS.has(contentType)) {
    throw new ValidationError('Tipo de arquivo não permitido. Use PDF, JPEG, PNG, WebP ou GIF.')
  }
  const buffer = Buffer.from(match[2].replace(/\s/g, ''), 'base64')
  if (buffer.length === 0 || buffer.length > MAX_BYTES) {
    throw new ValidationError('Arquivo acima do limite de 2 MB.')
  }
  if (!matchesMagic(contentType, buffer)) {
    throw new ValidationError('Arquivo inválido. O conteúdo não corresponde ao formato informado.')
  }
  const ext =
    contentType === 'application/pdf'
      ? 'pdf'
      : contentType === 'image/png'
        ? 'png'
        : contentType === 'image/webp'
          ? 'webp'
          : contentType === 'image/gif'
            ? 'gif'
            : 'jpg'
  return { buffer, contentType, ext }
}

function isPrivateIpv4(host: string): boolean {
  const parts = host.split('.').map((p) => Number(p))
  if (parts.length !== 4 || !parts.every((n) => Number.isInteger(n) && n >= 0 && n <= 255)) return false
  const [a, b] = parts
  if (a === 10 || a === 127 || a === 0) return true
  if (a === 169 && b === 254) return true
  if (a === 192 && b === 168) return true
  if (a === 172 && b >= 16 && b <= 31) return true
  if (a === 100 && b >= 64 && b <= 127) return true
  return false
}

function isPrivateOrLocalHostname(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '')
  if (!host) return true
  if (
    host === 'localhost' ||
    host === '::1' ||
    host === '::' ||
    host === '0:0:0:0:0:0:0:1' ||
    host === '0:0:0:0:0:0:0:0' ||
    host === '0.0.0.0' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return true
  }
  if (isPrivateIpv4(host)) return true
  if (host.includes(':')) {
    // IPv4-mapped IPv6 (ex.: ::ffff:127.0.0.1 ou ::ffff:7f00:1)
    if (host.startsWith('::ffff:')) {
      const mapped = host.slice('::ffff:'.length)
      if (isPrivateIpv4(mapped)) return true
      const hex = /^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(mapped)
      if (hex) {
        const hi = Number.parseInt(hex[1], 16)
        const lo = Number.parseInt(hex[2], 16)
        const v4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`
        if (isPrivateIpv4(v4)) return true
      }
    }
    // Unique-local (fc00::/7) e link-local (fe80::/10)
    if (/^f[cd][0-9a-f]{2}:/.test(host) || /^fe[89ab][0-9a-f]:/.test(host)) {
      return true
    }
  }
  return false
}

export function isSafePublicMediaUrl(url: string): boolean {
  const trimmed = url.trim()
  if (!trimmed) return false
  if (trimmed.startsWith(PRIVATE_PREFIX)) return false
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false
    return !isPrivateOrLocalHostname(parsed.hostname)
  } catch {
    return false
  }
}

export function parsePrivateObjectRef(url: string): { bucket: string; path: string } | null {
  if (!url || !url.startsWith(PRIVATE_PREFIX)) return null
  const rest = url.slice(PRIVATE_PREFIX.length)
  const slash = rest.indexOf('/')
  if (slash <= 0) return null
  const bucket = rest.slice(0, slash)
  const path = rest.slice(slash + 1)
  if (!ALLOWED_PRIVATE_BUCKETS.has(bucket)) return null
  if (!path || path.includes('..') || path.startsWith('/') || path.includes('\\') || /[?#]/.test(path)) {
    return null
  }
  if (!/^[A-Za-z0-9/_.-]+$/.test(path)) return null
  return { bucket, path }
}

const MANAGED_BUCKETS = new Set([PROFILE_BUCKET, CATALOG_BUCKET, PRIVATE_BUCKET])

export function parseManagedStorageRef(url: string): { bucket: string; path: string } | null {
  const trimmed = url.trim()
  if (!trimmed) return null
  const privateRef = parsePrivateObjectRef(trimmed)
  if (privateRef) return privateRef
  if (!trimmed.startsWith('http://') && !trimmed.startsWith('https://')) return null
  try {
    const parsed = new URL(trimmed)
    const configuredUrl = process.env.SUPABASE_URL?.trim()
    if (configuredUrl) {
      const expectedHost = new URL(configuredUrl).host
      if (parsed.host !== expectedHost) return null
    }
    const marker = '/storage/v1/object/public/'
    const idx = parsed.pathname.indexOf(marker)
    if (idx < 0) return null
    const rest = parsed.pathname.slice(idx + marker.length)
    const slash = rest.indexOf('/')
    if (slash <= 0) return null
    const bucket = decodeURIComponent(rest.slice(0, slash))
    const path = decodeURIComponent(rest.slice(slash + 1))
    if (!MANAGED_BUCKETS.has(bucket)) return null
    if (!path || path.includes('..') || path.startsWith('/') || path.includes('\\')) return null
    return { bucket, path }
  } catch {
    return null
  }
}

export function profileOwnerPrefix(ownerEmail: string) {
  const hash = createHash('sha256').update(ownerEmail.trim().toLowerCase()).digest('hex').slice(0, 16)
  return `u-${hash}`
}

type DeleteMediaHook = (url: string) => Promise<void>
let testDeleteMediaHook: DeleteMediaHook | null = null

export function setDeleteStoredMediaForTests(hook: DeleteMediaHook | null) {
  if (process.env.NODE_ENV !== 'test') {
    throw new Error('setDeleteStoredMediaForTests só pode ser usado em testes.')
  }
  testDeleteMediaHook = hook
}

export async function deleteStoredMedia(
  url?: string | null,
  options?: { allowedBuckets?: readonly string[]; ownerEmail?: string; allowLegacyPath?: boolean; strict?: boolean },
): Promise<void> {
  if (!url) return
  if (testDeleteMediaHook) {
    try {
      await testDeleteMediaHook(url)
    } catch (err) {
      if (options?.strict) throw err
      console.warn('[storage] remove hook falhou:', err instanceof Error ? err.message : err)
    }
    return
  }
  const ref = parseManagedStorageRef(url)
  if (!ref) return
  if (options?.allowedBuckets && !options.allowedBuckets.includes(ref.bucket)) return
  if (options?.ownerEmail && ref.bucket === PROFILE_BUCKET) {
    const expectedPrefix = `${profileOwnerPrefix(options.ownerEmail)}/`
    if (ref.path.startsWith('u-')) {
      if (!ref.path.startsWith(expectedPrefix)) return
    } else if (!options.allowLegacyPath) {
      return
    }
  }
  const sb = getSupabaseAdmin()
  if (!sb) return
  try {
    const { error } = await sb.storage.from(ref.bucket).remove([ref.path])
    if (error) {
      console.warn(`[storage] remove ${ref.bucket}/${ref.path}:`, error.message)
      if (options?.strict && !/not found|no such/i.test(error.message)) {
        throw new PersistenceError(`Falha ao remover mídia ${ref.bucket}/${ref.path}: ${error.message}`, error)
      }
    }
  } catch (err) {
    if (err instanceof PersistenceError) throw err
    console.warn(`[storage] remove ${ref.bucket}/${ref.path}:`, err instanceof Error ? err.message : err)
    if (options?.strict) {
      throw new PersistenceError(`Falha de rede ao remover mídia ${ref.bucket}/${ref.path}.`, err)
    }
  }
}

export function profileObjectPath(slot: 'avatar' | 'banner', ext: string, ownerEmail?: string) {
  if (ownerEmail) {
    return `${profileOwnerPrefix(ownerEmail)}/${randomUUID()}/${slot}.${ext}`
  }
  return `${randomUUID()}/${slot}.${ext}`
}

let bucketsChecked = false

export async function ensureMediaBuckets() {
  if (bucketsChecked) return
  const sb = getSupabaseAdmin()
  if (!sb) return
  const requiredBuckets = [
    { id: PROFILE_BUCKET, isPublic: true, mimes: [...ALLOWED_IMAGES] },
    { id: CATALOG_BUCKET, isPublic: true, mimes: [...ALLOWED_IMAGES] },
    { id: PRIVATE_BUCKET, isPublic: false, mimes: [...ALLOWED_DOWNLOADS] },
  ]
  try {
    const { data: existing, error: listError } = await sb.storage.listBuckets()
    const existingById = new Map((existing ?? []).map((b) => [b.id, b]))
    for (const bucket of requiredBuckets) {
      const found = existingById.get(bucket.id)
      if (found) {
        if (bucket.id === PRIVATE_BUCKET) {
          const allowed = (found as { allowed_mime_types?: string[] | null }).allowed_mime_types ?? []
          if (allowed.length > 0 && !allowed.includes('application/pdf')) {
            const { error: updErr } = await sb.storage.updateBucket(bucket.id, {
              public: bucket.isPublic,
              fileSizeLimit: MAX_BYTES,
              allowedMimeTypes: bucket.mimes,
            })
            if (updErr) console.warn(`[storage] updateBucket ${bucket.id}:`, updErr.message)
          }
        }
        continue
      }
      if (listError) {
        // Ainda tenta criar caso listBuckets tenha falhado por permissão parcial
      }
      const { error } = await sb.storage.createBucket(bucket.id, {
        public: bucket.isPublic,
        fileSizeLimit: MAX_BYTES,
        allowedMimeTypes: bucket.mimes,
      })
      if (error && !/already exists|duplicate/i.test(error.message)) {
        console.warn(`[storage] bucket ${bucket.id}:`, error.message)
      }
    }
    bucketsChecked = true
  } catch (err) {
    bucketsChecked = false
    console.warn('[storage] falha ao verificar buckets:', err instanceof Error ? err.message : err)
  }
}

async function uploadPublic(bucket: string, path: string, asset: ParsedAsset) {
  const sb = getSupabaseAdmin()
  if (!sb) throw new PersistenceError('Não foi possível guardar a imagem. O armazenamento não está configurado.')
  const { error } = await sb.storage.from(bucket).upload(path, asset.buffer, {
    contentType: asset.contentType,
    upsert: false,
  })
  if (error) {
    console.warn(`[storage] upload ${bucket}/${path}:`, error.message)
    throw new PersistenceError('Não foi possível guardar a imagem. A versão anterior continua valendo.')
  }
  const publicUrl = sb.storage.from(bucket).getPublicUrl(path).data.publicUrl
  return `${publicUrl}?v=${Date.now()}`
}

async function uploadPrivate(path: string, asset: ParsedAsset) {
  const sb = getSupabaseAdmin()
  if (!sb) throw new PersistenceError('Não foi possível guardar o arquivo. O armazenamento não está configurado.')
  const { error } = await sb.storage.from(PRIVATE_BUCKET).upload(path, asset.buffer, {
    contentType: asset.contentType,
    upsert: false,
  })
  if (error) {
    console.warn(`[storage] upload ${PRIVATE_BUCKET}/${path}:`, error.message)
    throw new PersistenceError('Não foi possível guardar o arquivo privado. A versão anterior continua valendo.')
  }
  return `${PRIVATE_PREFIX}${PRIVATE_BUCKET}/${path}`
}

export async function readableImageUrl(url?: string | null, download?: string | boolean) {
  if (!url) return url
  if (!url.startsWith(PRIVATE_PREFIX)) return url
  const parsed = parsePrivateObjectRef(url)
  if (!parsed) return undefined
  const sb = getSupabaseAdmin()
  if (!sb) return undefined
  const options = download ? { download } : undefined
  const { data, error } = await sb.storage.from(parsed.bucket).createSignedUrl(parsed.path, 10 * 60, options)
  if (error || !data?.signedUrl) return undefined
  return data.signedUrl
}

export async function withReadableImages<
  T extends { imageUrl?: string | null; fileUrl?: string | null; fileName?: string | null },
>(rows: T[]): Promise<T[]> {
  if (rows.length === 0) return []
  const sb = getSupabaseAdmin()
  const signedImageCache = new Map<string, string | undefined>()

  if (sb) {
    const pathsByBucket = new Map<string, string[]>()
    const rawRefsByBucket = new Map<string, Map<string, string[]>>()
    for (const row of rows) {
      if (row.imageUrl?.startsWith(PRIVATE_PREFIX)) {
        const parsed = parsePrivateObjectRef(row.imageUrl)
        if (!parsed) {
          signedImageCache.set(row.imageUrl, undefined)
          continue
        }
        const bucketMap = rawRefsByBucket.get(parsed.bucket) ?? new Map<string, string[]>()
        const existing = bucketMap.get(parsed.path)
        if (!existing) {
          bucketMap.set(parsed.path, [row.imageUrl])
          const list = pathsByBucket.get(parsed.bucket) ?? []
          list.push(parsed.path)
          pathsByBucket.set(parsed.bucket, list)
        } else {
          existing.push(row.imageUrl)
        }
        rawRefsByBucket.set(parsed.bucket, bucketMap)
      }
    }

    await Promise.all(
      [...pathsByBucket.entries()].map(async ([bucket, paths]) => {
        if (paths.length < 2) return
        try {
          const storage = sb.storage.from(bucket)
          if (typeof storage.createSignedUrls !== 'function') return
          const { data, error } = await storage.createSignedUrls(paths, 10 * 60)
          if (error || !Array.isArray(data)) return
          const refsMap = rawRefsByBucket.get(bucket)
          for (const entry of data) {
            if (!entry?.path) continue
            const rawRefs = refsMap?.get(entry.path) ?? []
            for (const rawRef of rawRefs) {
              signedImageCache.set(rawRef, entry.signedUrl || undefined)
            }
          }
        } catch {
          // Fallback individual abaixo via readableImageUrl
        }
      }),
    )
  }

  return Promise.all(
    rows.map(async (row) => {
      const imageUrl =
        row.imageUrl && signedImageCache.has(row.imageUrl)
          ? signedImageCache.get(row.imageUrl)
          : await readableImageUrl(row.imageUrl)
      return {
        ...row,
        imageUrl,
        ...(row.fileUrl !== undefined
          ? { fileUrl: await readableImageUrl(row.fileUrl, row.fileName || true) }
          : {}),
      }
    }),
  )
}

/** Grava avatar ou banner. Impede referências private:// e URLs gerenciadas de terceiros. */
export async function storeProfileImage(
  slot: 'avatar' | 'banner',
  value: string | null | undefined,
  options?: { ownerEmail?: string; existingUrl?: string | null },
) {
  if (value == null) return value
  if (value.startsWith(PRIVATE_PREFIX)) {
    throw new ValidationError('Referência privada inválida para foto de perfil.')
  }
  if (!value.startsWith('data:image/')) {
    if (!isSafePublicMediaUrl(value)) {
      throw new ValidationError('URL de imagem inválida.')
    }
    const managed = parseManagedStorageRef(value)
    if (managed) {
      const sameExisting = Boolean(options?.existingUrl && value === options.existingUrl)
      const ownedByUser = Boolean(
        options?.ownerEmail &&
          managed.bucket === PROFILE_BUCKET &&
          managed.path.startsWith(`${profileOwnerPrefix(options.ownerEmail)}/`),
      )
      if (!sameExisting && !ownedByUser) {
        throw new ValidationError('URL interna do armazenamento não permitida para este perfil.')
      }
    }
    return value
  }
  const parsed = inspectImage(value)
  if (!getSupabaseAdmin() && !isSharedDeploymentEnvironment()) {
    return value
  }
  return uploadPublic(PROFILE_BUCKET, profileObjectPath(slot, parsed.ext, options?.ownerEmail), parsed)
}

/** Grava ilustração pública ou, no caso de download, objeto privado. */
export async function storeCatalogImage(
  folder: 'loja' | 'glossario',
  entityId: string,
  value: string | undefined,
  access: 'public' | 'private' = 'public',
  existingUrl?: string,
) {
  if (value == null) return value
  if (value.startsWith(PRIVATE_PREFIX)) {
    if (existingUrl && value === existingUrl && parsePrivateObjectRef(value)) {
      return value
    }
    throw new ValidationError('Referência privada de armazenamento não pode ser fornecida diretamente pelo cliente.')
  }
  if (!value.startsWith('data:image/')) {
    if (!isSafePublicMediaUrl(value)) {
      throw new ValidationError('URL de imagem inválida.')
    }
    const managed = parseManagedStorageRef(value)
    if (managed && (!existingUrl || value !== existingUrl)) {
      throw new ValidationError('URL interna do armazenamento não pode ser reaproveitada diretamente.')
    }
    return value
  }
  const parsed = inspectImage(value)
  if (access === 'private') return uploadPrivate(`${entityId}-${randomUUID()}.${parsed.ext}`, parsed)
  return uploadPublic(CATALOG_BUCKET, `${folder}/${entityId}-${randomUUID()}.${parsed.ext}`, parsed)
}

/** Grava arquivo de download no bucket privado `revelacoes`, organizado por pasta/clã. */
export async function storeCatalogDownloadFile(
  entityId: string,
  value: string | undefined,
  existingUrl?: string,
  folder?: string,
) {
  if (value == null) return value
  if (value.startsWith(PRIVATE_PREFIX)) {
    if (existingUrl && value === existingUrl && parsePrivateObjectRef(value)) {
      return value
    }
    throw new ValidationError('Referência privada de armazenamento inválida.')
  }
  if (!value.startsWith('data:')) {
    if (!isSafePublicMediaUrl(value)) {
      throw new ValidationError('URL de arquivo inválida.')
    }
    return value
  }
  const parsed = inspectDownloadAsset(value)
  const cleanFolder = folder
    ?.split('/')
    .map((part) => toSafeSlug(part))
    .filter(Boolean)
    .join('/')
  const prefix = cleanFolder ? `downloads/${cleanFolder}` : 'downloads'
  return uploadPrivate(`${prefix}/${entityId}-${randomUUID()}.${parsed.ext}`, parsed)
}
