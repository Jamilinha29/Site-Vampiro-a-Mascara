const fs = require('fs')
const path = require('path')
const { execSync } = require('child_process')

const root = process.cwd()
const dict = new Set([
  'import', 'export', 'default', 'const', 'let', 'var', 'function', 'return', 'target', 'content',
  'current', 'next', 'not', 'start', 'variant', 'important', 'abstract', 'await', 'extends',
  'implements', 'interface', 'type', 'typeof', 'instanceof', 'title', 'text', 'button', 'Button',
  'Client', 'Toast', 'Handout', 'Vault', 'Layout', 'Sheet', 'Component', 'Fragment', 'strict',
  'object', 'list', 'first', 'last', 'left', 'right', 'height', 'weight', 'light', 'night',
  'point', 'amount', 'count', 'result', 'event', 'element', 'document', 'moment', 'comment',
  'account', 'different', 'recent', 'present', 'absent', 'distinct', 'context', 'intent',
  'extent', 'persistent', 'consistent', 'adjacent', 'transparent', 'gradient', 'font',
  'without', 'against', 'about', 'that', 'what', 'with', 'this', 'from', 'slot', 'hint',
  'input', 'submit', 'reset', 'select', 'option', 'script', 'stylesheet', 'explicit',
  'implicit', 'explicit', 'shortcut', 'snapshot', 'checkpoint', 'outfit', 'habit', 'limit',
  'offset', 'threshold', 'payload', 'constraint', 'statement', 'assignment', 'increment',
  'decrement', 'treatment', 'equipment', 'achievement', 'requirement', 'appointment',
  'development', 'environment', 'management', 'alignment', 'placement', 'replacement',
  'attachment', 'detachment', 'commitment', 'adjustment', 'settlement', 'statement',
])

function addWords(text) {
  const re = /[A-Za-z_][A-Za-z0-9_]*/g
  let m
  while ((m = re.exec(text))) dict.add(m[0])
}

function walk(dir, acc = []) {
  if (!fs.existsSync(dir)) return acc
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist') continue
    const p = path.join(dir, entry.name)
    if (entry.isDirectory()) walk(p, acc)
    else if (/\.(ts|tsx|js|css|md)$/.test(entry.name)) acc.push(p)
  }
  return acc
}

try {
  const blob = execSync('git grep -h -o -E "[A-Za-z_][A-Za-z0-9_]*" HEAD -- frontend backend', {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  })
  addWords(blob)
} catch (err) {
  console.warn('git grep skipped', err.message)
}

for (const file of walk(path.join(root, 'backend'))) addWords(fs.readFileSync(file, 'utf8'))

const ttWords = new Set()
try {
  const blob = execSync('git grep -h -o -E "[A-Za-z]*tt[A-Za-z0-9_]*" HEAD -- frontend backend', {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  })
  for (const word of blob.split(/\s+/)) if (word.includes('tt')) ttWords.add(word)
} catch (err) {
  console.warn('tt words skipped', err.message)
}

function joinDoubleT(text) {
  return text.replace(/\b([A-Za-z]+)\s([A-Za-z][A-Za-z0-9_]*)\b/g, (full, left, right) => {
    const direct = left + 'tt' + right
    const trimmed = left.endsWith('t') ? left.slice(0, -1) + 'tt' + right : ''
    if (ttWords.has(direct) || dict.has(direct)) return direct
    if (trimmed && (ttWords.has(trimmed) || dict.has(trimmed))) return trimmed
    return full
  })
}

const forced = new Map([
  ['impor', 'import'],
  ['expor', 'export'],
  ['defaul', 'default'],
  ['cons', 'const'],
  ['varian', 'variant'],
  ['curren', 'current'],
  ['conten', 'content'],
  ['importan', 'important'],
  ['targe', 'target'],
  ['nex', 'next'],
  ['star', 'start'],
  ['defaul', 'default'],
  ['Clien', 'Client'],
  ['Toas', 'Toast'],
  ['Handou', 'Handout'],
  ['Vaul', 'Vault'],
  ['Layou', 'Layout'],
  ['Shee', 'Sheet'],
  ['Componen', 'Component'],
  ['Fragmen', 'Fragment'],
  ['objec', 'object'],
  ['lis', 'list'],
  ['firs', 'first'],
  ['las', 'last'],
  ['lef', 'left'],
  ['righ', 'right'],
  ['heigh', 'height'],
  ['weigh', 'weight'],
  ['ligh', 'light'],
  ['nigh', 'night'],
  ['poin', 'point'],
  ['amoun', 'amount'],
  ['coun', 'count'],
  ['resul', 'result'],
  ['even', 'event'],
  ['elemen', 'element'],
  ['documen', 'document'],
  ['momen', 'moment'],
  ['commen', 'comment'],
  ['accoun', 'account'],
  ['differen', 'different'],
  ['recen', 'recent'],
  ['presen', 'present'],
  ['absen', 'absent'],
  ['distinc', 'distinct'],
  ['contex', 'context'],
  ['inten', 'intent'],
  ['persisten', 'persistent'],
  ['consist', 'consistent'],
  ['adjacen', 'adjacent'],
  ['transparen', 'transparent'],
  ['gradien', 'gradient'],
  ['withou', 'without'],
  ['agains', 'against'],
  ['abou', 'about'],
  ['tha', 'that'],
  ['wha', 'what'],
  ['wi', 'with'],
  ['thi', 'this'],
  ['slo', 'slot'],
  ['hin', 'hint'],
  ['inpu', 'input'],
  ['submi', 'submit'],
  ['rese', 'reset'],
  ['selec', 'select'],
  ['scrip', 'script'],
  ['explici', 'explicit'],
  ['implici', 'implicit'],
  ['shortcu', 'shortcut'],
  ['snapsho', 'snapshot'],
  ['checkpoin', 'checkpoint'],
  ['outfi', 'outfit'],
  ['habi', 'habit'],
  ['limi', 'limit'],
  ['offse', 'offset'],
  ['payloa', 'payload'],
  ['constrain', 'constraint'],
  ['statemen', 'statement'],
  ['assignmen', 'assignment'],
  ['incremen', 'increment'],
  ['decremen', 'decrement'],
  ['treatmen', 'treatment'],
  ['equipmen', 'equipment'],
  ['achievemen', 'achievement'],
  ['requiremen', 'requirement'],
  ['appointmen', 'appointment'],
  ['developmen', 'development'],
  ['environmen', 'environment'],
  ['managemen', 'management'],
  ['alignmen', 'alignment'],
  ['placemen', 'placement'],
  ['replacemen', 'replacement'],
  ['attachmen', 'attachment'],
  ['detachmen', 'detachment'],
  ['commitmen', 'commitment'],
  ['adjustmen', 'adjustment'],
  ['settlemen', 'settlement'],
  ['stric', 'strict'],
  ['le', 'let'],
  ['no', 'not'],
])

function restoreWord(word) {
  const leadBack = new Set(['throw', 'try', 'typeof', 'true', 'type', 'title', 'text', 'tab', 'target', 'template'])
  if (leadBack.has('t' + word)) return 't' + word
  const withLead = 't' + word
  if (word.length >= 3 && !dict.has(word) && dict.has(withLead)) return withLead
  if (forced.has(word) && !dict.has(word)) return forced.get(word)
  if (dict.has(word)) return word
  const withTail = word + 't'
  if (dict.has(withTail)) return withTail
  return word
}

function repair(src) {
  let text = joinDoubleT(src.replace(/bu on/g, 'button').replace(/Bu on/g, 'Button'))
  text = text.replace(/\b([A-Z]) (ribute[A-Za-z0-9_]*)/g, '$1tt$2')
  text = text.replace(/for \(const of /g, 'for (const t of ')
  text = text.replace(/: \.name/g, ': t.name')
  text = text.replace(/: \.id/g, ': t.id')
  text = text.replace(/(^|[\s"'`{(])ext-/gm, '$1text-')
  text = text.replace(/(^|[\s"'`{(])ype(?![A-Za-z0-9_])/gm, '$1type')
  text = text.replace(/(^|[\s"'`{(])itle(?![A-Za-z0-9_])/gm, '$1title')
  text = text.replace(/[A-Za-z_][A-Za-z0-9_]*(?=[ \t\r\n)},>:=\-/])/g, (word) => restoreWord(word))
  text = text.replace(/=== \.id/g, '=== t.id')
  text = text.replace(/=== \.entityId/g, '=== t.entityId')
  text = text.replace(/m\.id === \.entityId/g, 'm.id === t.entityId')
  text = text.split('\n').map((line) => {
    if (!line.includes('btn-primary') && !line.includes('btn-secondary')) return line
    return line
      .replace(/ text-\[(?:9|10|11)px\]/g, '')
      .replace(/ text-\[0\.65rem\]/g, '')
  }).join('\n')
  return text
}

const files = walk(path.join(root, 'frontend', 'src')).filter((file) => file.endsWith('.tsx') || file.endsWith('.ts'))
let changed = 0
for (const file of files) {
  const src = fs.readFileSync(file, 'utf8')
  const next = repair(src)
  if (next !== src) {
    fs.writeFileSync(file, next)
    changed++
  }
}
console.log('repaired', changed)
