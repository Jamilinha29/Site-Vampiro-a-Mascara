function corrupt(s) {
  let x = s.replace(/tt/g, ' ')
  x = x.replace(/\bt/g, '')
  x = x.replace(/t /g, ' ')
  return x
}

const samples = [
  "import { useEffect, useMemo, useState } from 'react'",
  "import type { ChronicleEntity, SessionHandout } from '../../types/chronicle'",
  'export default function DownloadsPage() {',
  '  const [busy, setBusy] = useState(false)',
  '        setBusy(true)',
  '      className="btn-secondary text-xs"',
  '        <button',
  '          type="button"',
  '      <div className="flex min-w-0 items-start gap-3">',
  '      <span className="btn-secondary shrink-0 cursor-default opacity-80" title="O narrador">',
  '          <p className="font-serif text-on-surface" title={file.name}>{file.name}</p>',
  '  const qc = useQueryClient()',
]
for (const s of samples) {
  console.log('IN ', s)
  console.log('OUT', corrupt(s))
  console.log('---')
}
