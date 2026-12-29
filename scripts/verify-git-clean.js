#!/usr/bin/env node
/**
 * Falha se arquivos sensíveis, backups ou segredos estiverem staged/tracked (ou no bundle compilado).
 * Uso: npm run verify:git | npm run verify:bundle
 */
import { execSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, '..')
const checkDistRequired = process.argv.includes('--check-dist')

const trackedFiles = execSync('git ls-files -z', { cwd: root, encoding: 'utf8' })
  .split('\0')
  .filter(Boolean)
const untrackedFiles = execSync('git ls-files --others --exclude-standard -z', { cwd: root, encoding: 'utf8' })
  .split('\0')
  .filter(Boolean)

const forbiddenTrackedPatterns = [
  { label: 'arquivo .env', regex: /(^|\/)\.env(?:\..+)?$/i, allow: /(^|\/)\.env\.example$/i },
  { label: 'documentação local privada', regex: /(^|\/)readme_local[^/]*\.md$/i },
  { label: 'AGENTS.md local', regex: /(^|\/)AGENTS\.md$/i },
  { label: 'backup local Beladona', regex: /(^|\/)beladona-backup[^/]*\.json$/i },
  {
    label: 'credenciais sensíveis JSON',
    regex: /(^|\/)(?:credentials\.json|[^/]*serviceAccount[^/]*\.json|[^/]*-firebase-adminsdk-[^/]*\.json)$/i,
  },
]

for (const rel of trackedFiles) {
  for (const rule of forbiddenTrackedPatterns) {
    if (rule.regex.test(rel) && !(rule.allow && rule.allow.test(rel))) {
      console.error(`[verify:git] ${rel} (${rule.label}) está no índice do Git — remova com git rm --cached.`)
      process.exit(1)
    }
  }
}

const all = [...new Set([...trackedFiles, ...untrackedFiles])]

const binaryExtRe = /\.(?:png|jpe?g|webp|gif|ico|bmp|avif|woff2?|ttf|otf|eot|pdf|mp3|ogg|wav|mp4|webm|zip|gz|tar|br)$/i

const secretPatterns = [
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

for (const rel of all) {
  const base = path.basename(rel)
  if (/^\.env(\..+)?$/i.test(base) && !/^\.env\.example$/i.test(base)) {
    console.error(`[verify:git] Arquivo de ambiente sensível rastreado: ${rel}`)
    process.exit(1)
  }
  if (
    /\.(sql\.gz|dump|enc|pem|key|p12|pfx|bak|sqlite|sqlite3|db)$/i.test(rel) ||
    /(^|\/)(backup|dump)[^/]*\.sql$/i.test(rel)
  ) {
    console.error(`[verify:git] Arquivo sensível ou dump de banco rastreado: ${rel}`)
    process.exit(1)
  }
  if (rel === '.env.example' || rel === 'scripts/verify-git-clean.js' || binaryExtRe.test(rel)) continue
  const abs = path.join(root, rel)
  if (!fs.existsSync(abs)) continue
  const st = fs.statSync(abs)
  if (!st.isFile() || st.size === 0 || st.size > 512_000) continue
  const text = fs.readFileSync(abs, 'utf8')
  for (const pattern of secretPatterns) {
    if (pattern.regex.test(text)) {
      console.error(`[verify:git] ${pattern.name} encontrado em ${rel}`)
      process.exit(1)
    }
  }
  if (containsServiceRoleJwt(text)) {
    console.error(`[verify:git] Supabase service_role JWT encontrado em ${rel}`)
    process.exit(1)
  }
}

const dataTracked = all.filter((f) => f.startsWith('backend/data/') || f.startsWith('backups/'))
if (dataTracked.length) {
  console.error('[verify:git] Dados/backups locais não devem ir para o Git:', dataTracked.join(', '))
  process.exit(1)
}

const distDir = path.join(root, 'frontend', 'dist')
if (checkDistRequired && !fs.existsSync(distDir)) {
  console.error('[verify:git] --check-dist solicitado, mas frontend/dist não existe. Execute o build primeiro.')
  process.exit(1)
}
if (fs.existsSync(distDir)) {
  const stack = [distDir]
  while (stack.length) {
    const cur = stack.pop()
    for (const entry of fs.readdirSync(cur, { withFileTypes: true })) {
      const full = path.join(cur, entry.name)
      if (entry.isDirectory()) {
        stack.push(full)
        continue
      }
      if (!/\.(js|mjs|cjs|css|html)$/i.test(entry.name)) continue
      const content = fs.readFileSync(full, 'utf8')
      if (
        /\bsb_secret_[A-Za-z0-9_-]{10,}\b/.test(content) ||
        /\bre_[A-Za-z0-9_]{16,}\b/.test(content) ||
        /-----BEGIN (?:(?:RSA|EC|OPENSSH|DSA|ENCRYPTED) )?PRIVATE KEY-----/.test(content) ||
        /\bAKIA[0-9A-Z]{16}\b/.test(content) ||
        /\b(?:ghp_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{22,})\b/.test(content) ||
        containsServiceRoleJwt(content)
      ) {
        console.error(`[verify:git] Segredo de servidor vazou no bundle público: ${path.relative(root, full)}`)
        process.exit(1)
      }
    }
  }
}

console.log('[verify:git] OK — sem .env, dumps ou segredos no Git nem no bundle.')
