#!/usr/bin/env node
/**
 * R01 — Empacotamento limpo por lista permitida (allowlist).
 * Gera um ZIP distribuível contendo apenas fontes, arquivos públicos, manifestos,
 * lockfile, configurações de build, testes, documentação, scripts, migrações e .env.example.
 * Exclui rigorosamente .env*, .git, backend/data, node_modules, dist, backups, logs e arquivos locais privados.
 *
 * Uso:
 *   node scripts/pack-clean.mjs [--dry-run] [--out <caminho.zip>]
 */
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { fileURLToPath } from 'node:url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const ROOT = path.resolve(__dirname, '..')

const ALLOWLIST_ROOT_FILES = [
  'package.json',
  'package-lock.json',
  '.env.example',
  '.gitignore',
  '.dockerignore',
  '.vercelignore',
  'LICENSE',
  'README.md',
  'SECURITY.md',
  'vercel.json',
  'compose.yaml',
  'compose.prod.yaml',
  'compose.test.yaml',
  'Dockerfile',
  'tsconfig.json',
]

const ALLOWLIST_ROOT_DIRS = [
  'api',
  'backend/src',
  'frontend/src',
  'frontend/public',
  'docker',
  'docs',
  'infrastructure',
  'scripts',
  'supabase',
  'test',
  '.github',
]

const ALLOWLIST_SUB_FILES = [
  'backend/package.json',
  'backend/tsconfig.json',
  'backend/tsconfig.build.json',
  'backend/.env.example',
  'frontend/package.json',
  'frontend/index.html',
  'frontend/tsconfig.json',
  'frontend/tsconfig.app.json',
  'frontend/tsconfig.node.json',
  'frontend/vite.config.ts',
  'frontend/vite.config.js',
  'frontend/postcss.config.js',
  'frontend/postcss.config.cjs',
  'frontend/tailwind.config.js',
  'frontend/tailwind.config.ts',
  'frontend/.oxlintrc.json',
  'frontend/.env.example',
]

const FORBIDDEN_SEGMENT_RE = /^(?:\.git|node_modules|dist|dist-ssr|coverage|\.vercel|backups|uploads|release|\.idea|\.vscode)$/i
const FORBIDDEN_FILE_PATTERNS = [
  /(^|\/)\.env(?:\..+)?$/i,
  /(^|\/)backend\/data(\/|$)/i,
  /(^|\/)readme_local[^/]*\.md$/i,
  /(^|\/)AGENTS\.md$/i,
  /(^|\/)beladona-backup[^/]*\.json$/i,
  /(^|\/)(?:credentials\.json|[^/]*serviceAccount[^/]*\.json|[^/]*-firebase-adminsdk-[^/]*\.json)$/i,
  /\.sql\.gz$/i,
  /\.(?:log|bak|dump|enc|pem|key|p12|pfx|sqlite|sqlite3|db|zip|tsbuildinfo|local)$/i,
  /(^|\/)(?:backup|dump)[^/]*\.sql$/i,
  /(^|\/)\.DS_Store$/i,
  /(^|\/)Thumbs\.db$/i,
]

const BINARY_EXT_RE = /\.(?:png|jpe?g|webp|gif|ico|bmp|avif|woff2?|ttf|otf|eot|pdf|mp3|ogg|wav|mp4|webm|zip|gz|tar|br)$/i
const MAX_CONTENT_SCAN_BYTES = 1_024_000

export const SECRET_CONTENT_PATTERNS = [
  { name: 'Supabase service/secret key', regex: /\bsb_secret_(?!test|exemplo|example|fake|dummy|placeholder)[A-Za-z0-9_-]{10,}\b/ },
  { name: 'Resend API key', regex: /\bre_(?!test|exemplo|example|fake|dummy|placeholder)[A-Za-z0-9_]{16,}\b/ },
  { name: 'Private key PEM', regex: /-----BEGIN (?:(?:RSA|EC|OPENSSH|DSA|ENCRYPTED) )?PRIVATE KEY-----/ },
  { name: 'Real JWT token', regex: /\beyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\b/ },
  { name: 'AWS access key', regex: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: 'GitHub personal access token', regex: /\b(?:ghp_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{22,})\b/ },
]

function containsServiceRoleJwt(content) {
  const matches = content.match(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g) ?? []
  for (const token of matches) {
    try {
      const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'))
      if (payload?.role === 'service_role') return true
    } catch {
      // ignora strings que não são JWT JSON válidos
    }
  }
  return false
}

export function isAllowedRelativePath(relPosix) {
  if (typeof relPosix !== 'string') return false
  const slashNorm = relPosix.replace(/\\/g, '/').trim()
  if (!slashNorm || /^[a-zA-Z]:/.test(slashNorm)) return false
  const rawParts = slashNorm.split('/').filter((seg) => seg !== '' && seg !== '.')
  if (rawParts.length === 0 || rawParts.some((seg) => seg === '..')) return false
  const clean = rawParts.join('/')
  if (rawParts.some((seg) => FORBIDDEN_SEGMENT_RE.test(seg))) return false
  if (/(^|\/)backend\/data(\/|$)/i.test(clean)) return false
  if (/(^|\/)\.env\.example$/i.test(clean)) return true
  for (const re of FORBIDDEN_FILE_PATTERNS) {
    if (re.test(clean)) return false
  }
  return true
}

export function validateFileContents(relFiles, rootDir = ROOT) {
  const findings = []
  for (const rel of relFiles) {
    if (BINARY_EXT_RE.test(rel)) continue
    const abs = path.join(rootDir, rel)
    if (!fs.existsSync(abs)) continue
    const st = fs.statSync(abs)
    if (!st.isFile() || st.size === 0 || st.size > MAX_CONTENT_SCAN_BYTES) continue
    const raw = fs.readFileSync(abs)
    // Ignora arquivos binários sem extensão reconhecida (presença de NUL nos primeiros 8 KB)
    const probeLen = Math.min(raw.length, 8192)
    let hasNull = false
    for (let i = 0; i < probeLen; i++) {
      if (raw[i] === 0) {
        hasNull = true
        break
      }
    }
    if (hasNull) continue
    const text = raw.toString('utf8')
    for (const pattern of SECRET_CONTENT_PATTERNS) {
      if (pattern.regex.test(text)) {
        findings.push(`${rel} (${pattern.name})`)
      }
    }
    if (containsServiceRoleJwt(text)) {
      findings.push(`${rel} (Supabase service_role JWT)`)
    }
  }
  if (findings.length > 0) {
    throw new Error(`Conteúdo sensível detectado em arquivo(s) do pacote limpo: ${findings.join('; ')}`)
  }
}

export function collectFiles(rootDir = ROOT) {
  const seen = new Set()
  const out = []

  const addFile = (rel) => {
    const posix = rel.replace(/\\/g, '/')
    if (seen.has(posix)) return
    const abs = path.join(rootDir, posix)
    if (!fs.existsSync(abs)) return
    const st = fs.statSync(abs)
    if (!st.isFile()) return
    if (!isAllowedRelativePath(posix)) return
    seen.add(posix)
    out.push(posix)
  }

  for (const file of ALLOWLIST_ROOT_FILES) addFile(file)
  for (const file of ALLOWLIST_SUB_FILES) addFile(file)

  const walk = (relDir) => {
    const absDir = path.join(rootDir, relDir)
    if (!fs.existsSync(absDir)) return
    const entries = fs.readdirSync(absDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))
    for (const entry of entries) {
      const childRel = path.posix.join(relDir.replace(/\\/g, '/'), entry.name)
      if (entry.isDirectory()) {
        if (FORBIDDEN_SEGMENT_RE.test(entry.name)) continue
        if (/^backend\/data$/i.test(childRel)) continue
        walk(childRel)
      } else if (entry.isFile()) {
        addFile(childRel)
      }
    }
  }

  for (const dir of ALLOWLIST_ROOT_DIRS) walk(dir)
  out.sort((a, b) => a.localeCompare(b))
  return out
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let i = 0; i < 256; i++) {
    let c = i
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    }
    table[i] = c >>> 0
  }
  return table
})()

function crc32(buf) {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  }
  return (c ^ 0xffffffff) >>> 0
}

export function buildZipBuffer(relFiles, rootDir = ROOT) {
  const localParts = []
  const centralParts = []
  let offset = 0

  for (const rel of relFiles) {
    const abs = path.join(rootDir, rel)
    const raw = fs.readFileSync(abs)
    const compressed = zlib.deflateRawSync(raw, { level: 6 })
    const nameBuf = Buffer.from(rel, 'utf8')
    const crc = crc32(raw)

    const localHeader = Buffer.alloc(30)
    localHeader.writeUInt32LE(0x04034b50, 0)
    localHeader.writeUInt16LE(20, 4)
    localHeader.writeUInt16LE(0x0800, 6)
    localHeader.writeUInt16LE(8, 8)
    localHeader.writeUInt16LE(0, 10)
    localHeader.writeUInt16LE(0, 12)
    localHeader.writeUInt32LE(crc, 14)
    localHeader.writeUInt32LE(compressed.length, 18)
    localHeader.writeUInt32LE(raw.length, 22)
    localHeader.writeUInt16LE(nameBuf.length, 26)
    localHeader.writeUInt16LE(0, 28)

    localParts.push(localHeader, nameBuf, compressed)

    const centralHeader = Buffer.alloc(46)
    centralHeader.writeUInt32LE(0x02014b50, 0)
    centralHeader.writeUInt16LE(20, 4)
    centralHeader.writeUInt16LE(20, 6)
    centralHeader.writeUInt16LE(0x0800, 8)
    centralHeader.writeUInt16LE(8, 10)
    centralHeader.writeUInt16LE(0, 12)
    centralHeader.writeUInt16LE(0, 14)
    centralHeader.writeUInt32LE(crc, 16)
    centralHeader.writeUInt32LE(compressed.length, 20)
    centralHeader.writeUInt32LE(raw.length, 24)
    centralHeader.writeUInt16LE(nameBuf.length, 28)
    centralHeader.writeUInt16LE(0, 30)
    centralHeader.writeUInt16LE(0, 32)
    centralHeader.writeUInt16LE(0, 34)
    centralHeader.writeUInt16LE(0, 36)
    centralHeader.writeUInt32LE(0, 38)
    centralHeader.writeUInt32LE(offset, 42)

    centralParts.push(centralHeader, nameBuf)
    offset += localHeader.length + nameBuf.length + compressed.length
  }

  const centralBuf = Buffer.concat(centralParts)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0)
  eocd.writeUInt16LE(0, 4)
  eocd.writeUInt16LE(0, 6)
  eocd.writeUInt16LE(relFiles.length, 8)
  eocd.writeUInt16LE(relFiles.length, 10)
  eocd.writeUInt32LE(centralBuf.length, 12)
  eocd.writeUInt32LE(offset, 16)
  eocd.writeUInt16LE(0, 20)

  return Buffer.concat([...localParts, centralBuf, eocd])
}

export function listZipEntries(zipBuf) {
  const entries = []
  let pos = zipBuf.length - 22
  while (pos >= 0 && zipBuf.readUInt32LE(pos) !== 0x06054b50) pos--
  if (pos < 0) throw new Error('EOCD não encontrado no ZIP gerado.')
  const count = zipBuf.readUInt16LE(pos + 10)
  let cdPos = zipBuf.readUInt32LE(pos + 16)
  for (let i = 0; i < count; i++) {
    if (zipBuf.readUInt32LE(cdPos) !== 0x02014b50) {
      throw new Error('Cabeçalho central inválido no ZIP gerado.')
    }
    const nameLen = zipBuf.readUInt16LE(cdPos + 28)
    const extraLen = zipBuf.readUInt16LE(cdPos + 30)
    const commentLen = zipBuf.readUInt16LE(cdPos + 32)
    const name = zipBuf.subarray(cdPos + 46, cdPos + 46 + nameLen).toString('utf8')
    entries.push(name)
    cdPos += 46 + nameLen + extraLen + commentLen
  }
  return entries
}

export function validateEntries(entries) {
  const violations = entries.filter((entry) => !isAllowedRelativePath(entry))
  if (violations.length > 0) {
    throw new Error(`Entradas proibidas encontradas no pacote limpo: ${violations.join(', ')}`)
  }
  const required = ['package.json', 'package-lock.json', '.env.example']
  for (const req of required) {
    if (!entries.includes(req)) {
      throw new Error(`Arquivo obrigatório ausente no pacote limpo: ${req}`)
    }
  }
}

function resolveOutPath(args) {
  let rawOut = null
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]
    if (arg === '--out') {
      const next = args[i + 1]
      if (!next || next.startsWith('-')) {
        throw new Error('[pack:clean] Uso inválido de --out: informe o caminho do arquivo .zip.')
      }
      rawOut = next
      i++
    } else if (arg.startsWith('--out=')) {
      rawOut = arg.slice('--out='.length)
      if (!rawOut) {
        throw new Error('[pack:clean] Uso inválido de --out=: informe o caminho do arquivo .zip.')
      }
    }
  }
  return rawOut
    ? path.resolve(ROOT, rawOut)
    : path.join(ROOT, 'release', 'rpg-beladona-clean.zip')
}

function main() {
  const args = process.argv.slice(2)
  const dryRun = args.includes('--dry-run')
  const outPath = resolveOutPath(args)

  const files = collectFiles()
  validateEntries(files)
  validateFileContents(files)

  if (dryRun) {
    console.log(
      `[pack:clean] Dry-run OK: ${files.length} arquivos permitidos, 0 arquivos sensíveis, 0 caminhos proibidos, 0 segredos em conteúdo.`,
    )
    return
  }

  if (fs.existsSync(outPath) && fs.statSync(outPath).isDirectory()) {
    throw new Error(`[pack:clean] Caminho de saída é um diretório: ${outPath}`)
  }

  const zipBuf = buildZipBuffer(files)
  const verifiedEntries = listZipEntries(zipBuf)
  validateEntries(verifiedEntries)

  fs.mkdirSync(path.dirname(outPath), { recursive: true })
  const tmpPath = `${outPath}.tmp.${process.pid}`
  try {
    fs.writeFileSync(tmpPath, zipBuf)
    fs.renameSync(tmpPath, outPath)
  } catch (err) {
    if (fs.existsSync(tmpPath)) {
      try {
        fs.unlinkSync(tmpPath)
      } catch {
        // ignora erro de limpeza do temporário
      }
    }
    throw err
  }
  console.log(
    `[pack:clean] Pacote limpo gerado em ${path.relative(ROOT, outPath)} (${verifiedEntries.length} arquivos, ${zipBuf.length} bytes).`,
  )
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : ''
const selfPath = path.resolve(__filename)
const isMain =
  Boolean(invokedPath) &&
  (process.platform === 'win32'
    ? invokedPath.toLowerCase() === selfPath.toLowerCase()
    : invokedPath === selfPath)

if (isMain) {
  try {
    main()
  } catch (err) {
    console.error(err instanceof Error ? err.message : err)
    process.exit(1)
  }
}
