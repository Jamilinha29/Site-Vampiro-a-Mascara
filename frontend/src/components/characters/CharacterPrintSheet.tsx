import type { ReactNode } from 'react'
import type { CharacterInventoryItem, CreatedSkill, ProfileCharacterSummary } from '../../types/profile'
import { resolveResourceProfile, resolveSheetKind, type SheetKind } from '../../lib/characterSheetKind'
import { ABILITY_GROUPS, ATTRIBUTE_GROUPS } from '../../stores/characterWizardStore'
import { PATH_KEY, SHEET_BACKGROUNDS, SHEET_VIRTUES, readSheetStat } from '../../lib/characterSheetStats'
import './characterPrint.css'

export type SheetPrintTheme = 'white' | 'beige' | 'dark'

const THEMES: { id: SheetPrintTheme; label: string; hint: string; paper: string; ink: string }[] = [
  { id: 'white', label: 'Branca', hint: 'Letras pretas', paper: '#fbfbf8', ink: '#161616' },
  { id: 'beige', label: 'Bege', hint: 'Letras pretas', paper: '#f0e2c4', ink: '#1a140e' },
  { id: 'dark', label: 'Dark', hint: 'Letras brancas', paper: '#141311', ink: '#f4f0e6' },
]

const EXTRA_BACKGROUNDS = [
  { key: 'refugio', label: 'Refúgio' },
  { key: 'dominio', label: 'Domínio' },
  { key: 'influencia', label: 'Influência' },
  { key: 'reputacao', label: 'Reputação' },
  { key: 'mentor', label: 'Mentor' },
  { key: 'criados', label: 'Séquito' },
] as const

const SLOT_LABEL: Record<NonNullable<CharacterInventoryItem['slot']>, string> = {
  head: 'Cabeça',
  torso: 'Tronco',
  hands: 'Mãos',
  feet: 'Pés',
  rings: 'Anéis',
  accessory: 'Acessório',
}

const BANNER: Record<SheetKind, string> = {
  vampire: 'VAMPÍRICO',
  mortal: 'MORTAL',
  other: 'OUTRAS RAÇAS',
}

type DotRow = { label: string; value: number; note?: string }
type PowerRow = { name: string; cost: string; effect: string }
type TableRow = Record<string, string>

type SheetProps = {
  character: ProfileCharacterSummary
  playerName?: string
  theme: SheetPrintTheme
  stamp?: string | null
}

function txt(value?: string | number | null) {
  return value == null ? '' : String(value).trim()
}

function abilityLabel(key: string) {
  for (const group of ABILITY_GROUPS) {
    for (const item of group.items) {
      if (item.key === key) return item.label
    }
  }
  return key
}

function pad<T>(items: T[], min: number, blank: T): T[] {
  if (items.length >= min) return items
  return [...items, ...Array.from({ length: min - items.length }, () => blank)]
}

function skillCost(skill: CreatedSkill) {
  const mod = skill.attributeMod >= 0 ? `+${skill.attributeMod}` : `${skill.attributeMod}`
  const parts = [`${skill.die} ${skill.attribute} ${mod}`]
  if ((skill.manaCost ?? 0) > 0) parts.push(`mana ${skill.manaCost}`)
  if ((skill.bloodCost ?? 0) > 0) parts.push(`sangue ${skill.bloodCost}`)
  if (skill.prerequisiteKey) parts.push(`req. ${skill.prerequisiteKey}`)
  return parts.join(' · ')
}

function itemNotes(item: CharacterInventoryItem) {
  return [
    item.equipped ? 'equipado' : '',
    item.slot ? SLOT_LABEL[item.slot] : '',
    item.rarity,
    item.durability ? `dur ${item.durability.current}/${item.durability.max}` : '',
    item.charges != null ? `cargas ${item.charges}` : '',
    item.weightKg ? `${item.weightKg} kg` : '',
  ]
    .filter(Boolean)
    .join(' · ')
}

function Corner({ className }: { className: string }) {
  return (
    <svg className={className} viewBox="0 0 64 64" aria-hidden="true">
      <path d="M4 36C18 34 30 22 34 6" fill="none" stroke="currentColor" strokeWidth="1.3" />
      <path d="M4 48C22 44 36 28 42 6" fill="none" stroke="currentColor" strokeWidth="0.7" />
      <path d="M10 14c8 6 10 14 4 24" fill="none" stroke="currentColor" strokeWidth="0.8" />
      <path d="M20 8c5 7 6 12 2 20" fill="none" stroke="currentColor" strokeWidth="0.6" />
      <circle cx="12" cy="12" r="1.5" fill="currentColor" />
      <circle cx="22" cy="18" r="1" fill="currentColor" />
    </svg>
  )
}

function Frame({ children }: { children: ReactNode }) {
  return (
    <section className="gothic-page">
      <div className="g-frame">
        <Corner className="g-corner g-tl" />
        <Corner className="g-corner g-tr" />
        <Corner className="g-corner g-bl" />
        <Corner className="g-corner g-br" />
        {children}
        <div className="g-cross-row">
          <svg className="g-cross" viewBox="0 0 40 48" aria-hidden="true">
            <path d="M20 2v26M11 12h18" fill="none" stroke="currentColor" strokeWidth="1.5" />
            <path d="M6 40c5-7 9-9 14-9s9 2 14 9" fill="none" stroke="currentColor" strokeWidth="0.8" />
            <path d="M2 46c7-9 12-12 18-12s11 3 18 12" fill="none" stroke="currentColor" strokeWidth="0.7" />
          </svg>
        </div>
      </div>
    </section>
  )
}

function SheetHeader({ kind }: { kind: SheetKind }) {
  return (
    <div className="g-head">
      <h1 className="g-title">
        <span aria-hidden="true">✦</span>
        VAMPIRO
        <span aria-hidden="true">✦</span>
      </h1>
      <p className="g-sub">A MÁSCARA — IDADE DAS TREVAS</p>
      <div className="g-banner-wrap">
        <p className="g-banner">{BANNER[kind]}</p>
      </div>
    </div>
  )
}

function Band({ children }: { children: string }) {
  return (
    <h2 className="g-band">
      <i />
      <span>{children}</span>
      <i />
    </h2>
  )
}

const ALWAYS_VISIBLE = new Set([
  'Nome',
  'Jogador',
  'Crônica',
  'Clã',
  'Raça',
  'Nível',
  'Natureza',
  'Comportamento',
  'Conceito',
])

function Line({ label, value }: { label: string; value?: string | number | null }) {
  const key = label.replace(/:$/, '')
  if (!txt(value) && !ALWAYS_VISIBLE.has(key)) return null
  return (
    <p className="g-line">
      <span className="g-lab">{label}</span>
      <span className="g-val">{txt(value)}</span>
    </p>
  )
}

function IdentityShell({ character, children }: { character: ProfileCharacterSummary; children: ReactNode }) {
  return (
    <div className="g-top">
      <div className="g-portrait">
        {character.portraitUrl ? <img src={character.portraitUrl} alt="" /> : <span>Retrato</span>}
      </div>
      <div className="g-id">{children}</div>
    </div>
  )
}

function Dots({ value, max = 5 }: { value: number; max?: number }) {
  const shown = Math.max(0, Math.min(max, Math.floor(value)))
  return (
    <span className="g-dots" aria-label={`${shown} de ${max}`}>
      {Array.from({ length: max }, (_, i) => (
        <i key={i} className={i < shown ? 'g-dot on' : 'g-dot'} />
      ))}
      {value > max ? <em className="g-count">{value}</em> : null}
    </span>
  )
}

function Squares({
  current,
  max,
  cap = 12,
  showCount = true,
}: {
  current: number
  max: number
  cap?: number
  showCount?: boolean
}) {
  const total = Math.max(1, Math.min(cap, max > 0 ? max : cap))
  const filled =
    max > cap ? Math.round((Math.max(0, current) / Math.max(max, 1)) * total) : Math.min(total, Math.max(0, current))
  return (
    <span className="g-track" aria-label={showCount ? `${current} de ${max}` : undefined}>
      {Array.from({ length: total }, (_, i) => (
        <i key={i} className={i < filled ? 'g-sq on' : 'g-sq'} />
      ))}
      {showCount ? (
        <em>
          {current}/{max}
        </em>
      ) : null}
    </span>
  )
}

function Drops({ current, max }: { current: number; max: number }) {
  const total = Math.max(1, Math.min(10, max > 0 ? max : 10))
  const filled = Math.min(total, Math.max(0, current))
  return (
    <span className="g-track" aria-label={`${current} de ${max}`}>
      {Array.from({ length: total }, (_, i) => (
        <i key={i} className={i < filled ? 'g-drop on' : 'g-drop'} />
      ))}
      <em>
        {current}/{max}
      </em>
    </span>
  )
}

function DotList({ rows }: { rows: DotRow[] }) {
  return (
    <div>
      {rows.map((row, index) => (
        <div key={`${row.label}-${index}`} className="g-ab">
          <span className="g-ab-name" title={row.note ? `${row.label} · ${row.note}` : row.label}>
            {row.label}
            {row.note ? <small>{row.note}</small> : null}
          </span>
          <Dots value={row.value} />
        </div>
      ))}
    </div>
  )
}

function Ruled({ lines, min }: { lines: string[]; min: number }) {
  const rows = pad(lines.filter((line) => line.trim().length > 0), min, '')
  return (
    <div>
      {rows.map((line, index) => (
        <p key={`${index}-${line.slice(0, 12)}`} className="g-rule-line">
          {line}
        </p>
      ))}
    </div>
  )
}

function SimpleTable({ columns, rows }: { columns: { key: string; label: string }[]; rows: TableRow[] }) {
  return (
    <table className="g-table">
      <thead>
        <tr>
          {columns.map((col) => (
            <th key={col.key}>{col.label}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, index) => (
          <tr key={index}>
            {columns.map((col) => (
              <td key={col.key}>{row[col.key] ?? ''}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function buildSheetModel(character: ProfileCharacterSummary, playerName?: string) {
  const kind = resolveSheetKind(character.species)
  const resources = resolveResourceProfile(character.species)
  const stats = character.balanceStats ?? {}
  const idn = character.identity
  const specialties = idn?.specialties ?? {}
  const isFae = resources.showDreamEssence

  const abilityRows = ABILITY_GROUPS.map((group) => ({
    title: group.category,
    rows: group.items.map((item) => {
      const specs = specialties[item.key] ?? []
      const craft = item.key === 'oficios' ? idn?.craftName : null
      const note = [craft, ...specs].filter(Boolean).join(', ')
      return { label: item.label, value: readSheetStat(stats, item.key), note: note || undefined }
    }),
  }))

  const backgrounds = [...SHEET_BACKGROUNDS, ...EXTRA_BACKGROUNDS].map((item) => ({
    label: item.label,
    value: readSheetStat(stats, item.key),
  }))

  const virtues = (
    isFae
      ? [
          { key: 'nobreza', label: 'Nobreza' },
          { key: 'coragem', label: 'Coragem' },
          { key: 'esperteza', label: 'Esperteza' },
        ]
      : kind === 'vampire'
        ? [
            { key: 'consciencia', label: 'Consciência/Convicção' },
            { key: 'autocontrole', label: 'Autocontrole/Instinto' },
            { key: 'coragem', label: 'Coragem' },
          ]
        : SHEET_VIRTUES
  ).map((item) => ({ label: item.label, value: readSheetStat(stats, item.key) }))

  const skills = character.createdSkills ?? []
  const inventory = character.inventory ?? []
  const arsenal = inventory.filter((item) => item.category === 'weapon' || item.category === 'armor')
  const rituals = inventory.filter((item) => item.category === 'ritual')
  const bag = inventory.filter((item) => item.category !== 'weapon' && item.category !== 'armor' && item.category !== 'ritual')

  const languages = [idn?.extraLanguage, ...(specialties.linguistica ?? [])].filter(Boolean).join(', ')
  const subclass = [character.subclass, character.secondarySubclass].filter(Boolean).join(' / ')
  const history = (character.history ?? []).map((event) => {
    const when = Number.isNaN(Date.parse(event.at)) ? '' : new Date(event.at).toLocaleDateString('pt-BR')
    return [when, event.title, event.detail].filter(Boolean).join(' — ')
  })
  const specialtyLines = Object.entries(specialties)
    .filter(([, names]) => names.length > 0)
    .map(([key, names]) => {
      const label = abilityLabel(key)
      return `${label}: ${names.join(', ')}`
    })

  const description = [
    idn?.concept ? `Conceito: ${idn.concept}` : '',
    idn?.ambition ? `Ambição: ${idn.ambition}` : '',
    idn?.sireRelation ? `Relação com o senhor: ${idn.sireRelation}` : '',
    specialtyLines.length ? `Especialidades: ${specialtyLines.join(' · ')}` : '',
    idn?.backgroundsNote ?? '',
    kind === 'mortal'
      ? skills.map((skill) => `${skill.name} — ${skillCost(skill)} — ${skill.howItWorks}`).join(' ')
      : '',
  ].filter((line) => line.trim().length > 0)

  const powers: PowerRow[] = skills.map((skill) => ({
    name: skill.name,
    cost: skillCost(skill),
    effect: skill.howItWorks,
  }))

  const flaws = [idn?.secretWeakness ?? '', ...(character.effects ?? []).filter((e) => e.visibility !== 'private').map((e) => e.name)].filter(
    (line) => line.trim().length > 0,
  )

  return {
    kind,
    resources,
    isFae,
    stats,
    idn,
    playerName: playerName || '',
    languages,
    subclass,
    abilityRows,
    backgrounds,
    virtues,
    humanity: readSheetStat(stats, PATH_KEY),
    skills,
    arsenal,
    rituals,
    bag,
    history,
    description,
    powers,
    flaws,
    xpCurrent: character.xp?.current,
    xpNext: character.xp?.toNext,
  }
}

function Attributes({ stats }: { stats: Record<string, number> }) {
  return (
    <section>
      <Band>ATRIBUTOS</Band>
      <div className="g-panel">
        {ATTRIBUTE_GROUPS.map((group) => (
          <div key={group.category} className="g-attr-col">
            <h3>{group.category}</h3>
            <DotList
              rows={group.items.map((item) => ({
                label: item.label,
                value: readSheetStat(stats, item.key),
              }))}
            />
          </div>
        ))}
      </div>
    </section>
  )
}

function Abilities({ groups }: { groups: { title: string; rows: DotRow[] }[] }) {
  return (
    <section>
      <Band>HABILIDADES</Band>
      <div className="g-panel">
        {groups.map((group) => (
          <div key={group.title}>
            <h3 className="g-col-title">{group.title}</h3>
            <DotList rows={group.rows} />
          </div>
        ))}
      </div>
    </section>
  )
}

function Virtues({ rows }: { rows: DotRow[] }) {
  return (
    <div>
      {rows.map((row) => (
        <div key={row.label} className="g-virtue">
          <span>{row.label}</span>
          <Dots value={row.value} />
        </div>
      ))}
    </div>
  )
}

function IdentityFooter({
  backgrounds,
  flaws,
  willMax,
  xp,
}: {
  backgrounds: DotRow[]
  flaws: string[]
  willMax?: number
  xp?: number
}) {
  const filled = backgrounds.filter((row) => row.value > 0).map((row) => `${row.label} ${row.value}`)
  return (
    <div className="g-foot">
      <span>
        <b>Antecedentes:</b> {filled.join(' · ')}
      </span>
      <span>
        <b>Méritos:</b>
      </span>
      <span>
        <b>Defeitos:</b> {flaws.join(' · ')}
      </span>
      <span>
        <b>Força de Vontade Inicial:</b> {willMax ?? ''}
      </span>
      <span>
        <b>Experiência:</b> {xp ?? ''}
      </span>
    </div>
  )
}

function PageFooter({
  character,
  xpCurrent,
  xpNext,
  stamp,
}: {
  character: ProfileCharacterSummary
  xpCurrent?: number
  xpNext?: number
  stamp?: string | null
}) {
  return (
    <>
      <div className="g-page-foot">
        <span>
          Experiência total: <em>{xpCurrent ?? ''}</em>
        </span>
        <span>
          Pontos de experiência: <em>{xpCurrent ?? ''}</em>
        </span>
        <span>
          Próximo nível / marco: <em>{xpNext != null ? `Nível ${character.level + 1} · ${xpNext}` : ''}</em>
        </span>
      </div>
      {stamp ? (
        <p className="g-stamp">
          Exportado em {stamp} · {character.name} · revisão {character.sheetRevision ?? 0}
        </p>
      ) : null}
    </>
  )
}

function VampireIdentity(model: ReturnType<typeof buildSheetModel> & { character: ProfileCharacterSummary }) {
  const { character, idn, playerName, languages } = model
  return (
    <IdentityShell character={character}>
      <div>
        <Line label="Nome:" value={character.name} />
        <Line label="Jogador:" value={playerName} />
        <Line label="Crônica:" value={idn?.chronicleName || 'Beladona'} />
        <Line label="Natureza:" value={idn?.nature} />
        <Line label="Comportamento:" value={idn?.demeanor} />
        <Line label="Conceito:" value={idn?.concept} />
        <Line label="Residência:" value={idn?.residence} />
        <Line label="Senhor:" value={idn?.sire} />
      </div>
      <div>
        <Line label="Clã:" value={character.clan} />
        <Line label="Nível:" value={character.level} />
        <Line label="Classe:" value={character.characterClass} />
        <Line label="Subclasse:" value={model.subclass} />
        <Line label="Religião:" value={idn?.faith} />
        <Line label="Facção:" value={idn?.house} />
        <Line label="Ofício:" value={idn?.craftName} />
        <Line label="Idiomas:" value={languages} />
      </div>
    </IdentityShell>
  )
}

function MortalIdentity(model: ReturnType<typeof buildSheetModel> & { character: ProfileCharacterSummary }) {
  const { character, idn, playerName, languages, subclass } = model
  return (
    <IdentityShell character={character}>
      <div>
        <Line label="Nome:" value={character.name} />
        <Line label="Jogador:" value={playerName} />
        <Line label="Crônica:" value={idn?.chronicleName || 'Beladona'} />
        <Line label="Natureza:" value={idn?.nature} />
        <Line label="Comportamento:" value={idn?.demeanor} />
        <Line label="Conceito:" value={idn?.concept} />
        <Line label="Residência:" value={idn?.residence} />
      </div>
      <div>
        <Line label="Nível:" value={character.level} />
        <Line label="Classe:" value={character.characterClass} />
        <Line label="Subclasse:" value={subclass} />
        <Line label="Religião:" value={idn?.faith} />
        <Line label="Profissão:" value={idn?.craftName} />
        <Line label="Facção:" value={idn?.house} />
        <Line label="Idiomas:" value={languages} />
      </div>
    </IdentityShell>
  )
}

function OtherIdentity(model: ReturnType<typeof buildSheetModel> & { character: ProfileCharacterSummary }) {
  const { character, idn, playerName, languages, subclass } = model
  return (
    <IdentityShell character={character}>
      <div>
        <Line label="Nome:" value={character.name} />
        <Line label="Jogador:" value={playerName} />
        <Line label="Crônica:" value={idn?.chronicleName || 'Beladona'} />
        <Line label="Raça:" value={character.species} />
        <Line label="Conceito:" value={idn?.concept} />
        <Line label="Residência:" value={idn?.residence} />
      </div>
      <div>
        <Line label="Nível:" value={character.level} />
        <Line label="Linhagem:" value={character.clan} />
        <Line label="Classe:" value={character.characterClass} />
        <Line label="Subclasse:" value={subclass} />
        <Line label="Religião:" value={idn?.faith} />
        <Line label="Facção:" value={idn?.house} />
        <Line label="Ofício:" value={idn?.craftName} />
        <Line label="Idiomas:" value={languages} />
      </div>
    </IdentityShell>
  )
}

function BlankDots(count: number) {
  return pad<DotRow>([], count, { label: '', value: 0 })
}

function VampirePage({ model, character }: { model: ReturnType<typeof buildSheetModel>; character: ProfileCharacterSummary }) {
  const disciplineNames = model.skills.map((skill) => skill.name)
  const disciplineRowCount = Math.max(3, Math.ceil(disciplineNames.length / 3))
  const disciplineRows = pad(disciplineNames, disciplineRowCount * 3, '')
  const columns = [0, 1, 2].map((col) =>
    disciplineRows.slice(col * disciplineRowCount, (col + 1) * disciplineRowCount),
  )
  return (
    <Frame>
      <SheetHeader kind="vampire" />
      <VampireIdentity {...model} character={character} />
      <Attributes stats={model.stats} />
      <div className="g-vitals">
        <div>
          <strong>Vitalidade</strong>
          <Squares current={character.hp.current} max={character.hp.max} />
        </div>
        <div>
          <strong>Força de Vontade</strong>
          <Squares
            current={character.will?.current ?? 0}
            max={character.will?.max ?? 10}
            cap={10}
            showCount={Boolean(character.will)}
          />
        </div>
      </div>
      <Abilities groups={model.abilityRows} />
      <Band>DISCIPLINAS</Band>
      <div className="g-panel">
        {model.skills.length === 0 ? (
          <div className="g-span">
            <Ruled lines={[]} min={3} />
          </div>
        ) : (
          columns.map((col, index) => (
            <div key={index}>
              {col.map((name, row) => (
                <p key={`${index}-${row}`} className="g-rule-line">
                  {name}
                </p>
              ))}
            </div>
          ))
        )}
      </div>
      <div className="g-bottom">
        <article>
          <h3>PONTOS DE SANGUE</h3>
          <Drops current={character.blood?.current ?? 0} max={character.blood?.max ?? 10} />
          <p>(Gaste para ativar Disciplinas e poderes)</p>
        </article>
        <article>
          <h3>MORALIDADE</h3>
          <Squares current={model.humanity} max={10} cap={10} />
          <p>(Preencha os pontos perdidos)</p>
        </article>
        <article>
          <h3>VIRTUDES</h3>
          <Virtues rows={model.virtues} />
        </article>
        <article>
          <h3>GASTO POR TURNO</h3>
          <Squares current={0} max={4} cap={4} showCount={false} />
        </article>
      </div>
      <IdentityFooter
        backgrounds={model.backgrounds}
        flaws={model.flaws}
        willMax={character.will?.max}
        xp={model.xpCurrent}
      />
    </Frame>
  )
}

function MortalPage({ model, character }: { model: ReturnType<typeof buildSheetModel>; character: ProfileCharacterSummary }) {
  const numina = pad<DotRow>(
    model.skills.map((skill) => ({ label: skill.name, value: 0, note: skill.die })),
    5,
    { label: '', value: 0 },
  )
  const antecedentes = pad(
    model.backgrounds.filter((row) => row.value > 0 || SHEET_BACKGROUNDS.some((b) => b.label === row.label)),
    6,
    { label: '', value: 0 },
  )
  const tracos = pad<DotRow>(
    Object.entries(character.identity?.specialties ?? {})
      .filter(([, names]) => names.length > 0)
      .map(([key, names]) => ({
        label: abilityLabel(key),
        value: names.length,
        note: names.join(', '),
      })),
    6,
    { label: '', value: 0 },
  )
  return (
    <Frame>
      <SheetHeader kind="mortal" />
      <MortalIdentity {...model} character={character} />
      <Attributes stats={model.stats} />
      <div className="g-vitals">
        <div>
          <strong>Vitalidade</strong>
          <Squares current={character.hp.current} max={character.hp.max} />
        </div>
        <div>
          <strong>Força de Vontade</strong>
          <Squares
            current={character.will?.current ?? 0}
            max={character.will?.max ?? 10}
            cap={10}
            showCount={Boolean(character.will)}
          />
        </div>
      </div>
      <Abilities groups={model.abilityRows} />
      <Band>CARACTERÍSTICAS HUMANAS</Band>
      <div className="g-split">
        <div className="g-box">
          <h3>Númina</h3>
          <DotList rows={numina} />
        </div>
        <div className="g-box">
          <h3>Antecedentes</h3>
          <DotList rows={antecedentes} />
        </div>
        <div className="g-box">
          <h3>Traços</h3>
          <DotList rows={tracos} />
        </div>
      </div>
      <div className="g-bottom">
        <article>
          <h3>FÉ</h3>
          <Squares current={0} max={8} cap={8} showCount={false} />
        </article>
        <article>
          <h3>VIRTUDES</h3>
          <Virtues rows={model.virtues} />
        </article>
        <article>
          <h3>HUMANIDADE</h3>
          <Squares current={model.humanity} max={10} cap={10} />
        </article>
        <article>
          <h3>EXPERIÊNCIA</h3>
          <p>
            {model.xpCurrent ?? 0}
            {model.xpNext != null ? ` / ${model.xpNext}` : ''}
          </p>
        </article>
      </div>
      <IdentityFooter backgrounds={model.backgrounds} flaws={model.flaws} willMax={character.will?.max} xp={model.xpCurrent} />
    </Frame>
  )
}

function OtherPage({ model, character }: { model: ReturnType<typeof buildSheetModel>; character: ProfileCharacterSummary }) {
  const racial = pad<DotRow>(
    (character.effects ?? [])
      .filter((effect) => effect.visibility !== 'private')
      .map((effect) => ({ label: effect.name, value: 0, note: effect.source })),
    6,
    { label: '', value: 0 },
  )
  const affinities = pad<DotRow>(
    model.skills.map((skill) => ({ label: skill.name, value: 0 })),
    4,
    { label: '', value: 0 },
  )
  const energy = model.resources.showMana
    ? character.mana
    : model.resources.showBlood
      ? character.blood
      : character.dreamEssence
  const energyLabel = model.resources.showDreamEssence
    ? model.resources.manaLabel
    : model.resources.showBlood
      ? 'Sangue'
      : model.resources.manaLabel
  return (
    <Frame>
      <SheetHeader kind="other" />
      <OtherIdentity {...model} character={character} />
      <Attributes stats={model.stats} />
      <div className="g-vitals">
        <div>
          <strong>Vitalidade</strong>
          <Squares current={character.hp.current} max={character.hp.max} />
        </div>
        <div>
          <strong>Força de Vontade</strong>
          <Squares
            current={character.will?.current ?? 0}
            max={character.will?.max ?? 10}
            cap={10}
            showCount={Boolean(character.will)}
          />
        </div>
      </div>
      <Abilities groups={model.abilityRows} />
      <Band>ANCESTRALIDADE</Band>
      <div className="g-grid-2">
        <div className="g-box">
          <h3>Traços raciais</h3>
          <DotList rows={racial} />
        </div>
        <div className="g-stack">
          <div className="g-box">
            <h3>Resistências</h3>
            <DotList rows={BlankDots(3)} />
          </div>
          <div className="g-box">
            <h3>Afinidades</h3>
            <DotList rows={affinities} />
          </div>
        </div>
      </div>
      <div className="g-box" style={{ marginTop: '2mm' }}>
        <div className="g-grid-2">
          <div>
            <Line label="Porte / Tamanho:" value="" />
            <Line label="Deslocamento:" value="" />
            <p className="g-lab" style={{ marginTop: '1mm' }}>
              Visão:
            </p>
            <div className="g-checks">
              {['Normal', 'Noturna', 'Trevas', 'Outro'].map((item) => (
                <span key={item} className="g-check">
                  <i />
                  {item}
                </span>
              ))}
            </div>
          </div>
          <div>
            <p className="g-lab">Fraqueza racial:</p>
            <Ruled lines={[character.identity?.secretWeakness ?? '']} min={3} />
          </div>
        </div>
      </div>
      <div className="g-bottom">
        <article>
          <h3>ENERGIA</h3>
          <p className="g-hint">{energyLabel}</p>
          <Squares current={energy?.current ?? 0} max={energy?.max ?? 10} cap={10} />
          {character.dreamEssence ? (
            <p>
              {model.resources.secondaryEssenceLabel ?? 'Essência'} {character.dreamEssence.current}/
              {character.dreamEssence.max}
            </p>
          ) : null}
        </article>
        <article>
          <h3>MORALIDADE</h3>
          <Squares current={model.humanity} max={10} cap={10} />
        </article>
        <article>
          <h3>VIRTUDES</h3>
          <Virtues rows={model.virtues} />
        </article>
        <article>
          <h3>EXPERIÊNCIA</h3>
          <p>
            {model.xpCurrent ?? 0}
            {model.xpNext != null ? ` / ${model.xpNext}` : ''}
          </p>
        </article>
      </div>
      <IdentityFooter backgrounds={model.backgrounds} flaws={model.flaws} willMax={character.will?.max} xp={model.xpCurrent} />
    </Frame>
  )
}

function TraitColumns({ advantages, flaws }: { advantages: DotRow[]; flaws: string[] }) {
  const left = pad(advantages.filter((row) => row.value > 0), 8, { label: '', value: 0 })
  const right = pad(flaws, 8, '')
  return (
    <div className="g-box">
      <h3>1. Traços</h3>
      <div className="g-grid-2">
        <div>
          <p className="g-lab">Vantagens</p>
          <DotList rows={left} />
        </div>
        <div>
          <p className="g-lab">Defeitos</p>
          {right.map((line, index) => (
            <p key={index} className="g-rule-line">
              {line}
            </p>
          ))}
        </div>
      </div>
    </div>
  )
}

function SupplementPage({
  model,
  character,
  stamp,
  variant,
}: {
  model: ReturnType<typeof buildSheetModel>
  character: ProfileCharacterSummary
  stamp?: string | null
  variant: 'mortal' | 'occult'
}) {
  const bagRows = pad(
    model.bag.map((item) => ({
      item: item.name,
      qty: String(item.quantity ?? 1),
      desc: item.description || item.statsLabel || '',
    })),
    6,
    { item: '', qty: '', desc: '' },
  )
  const arsenalRows = pad(
    model.arsenal.map((item) => ({
      name: item.name,
      damage: item.statsLabel || '',
      range: '',
      notes: itemNotes(item),
    })),
    5,
    { name: '', damage: '', range: '', notes: '' },
  )
  const powerRows = pad(model.powers, 5, { name: '', cost: '', effect: '' })
  const meritRows = pad(
    model.backgrounds.filter((row) => row.value > 0),
    6,
    { label: '', value: 0 },
  )
  const spellRows = pad(
    model.rituals.map((item) => ({
      name: item.name,
      system: item.statsLabel || item.rarity,
      level: '',
      effect: item.description || '',
    })),
    4,
    { name: '', system: '', level: '', effect: '' },
  )
  const money = model.backgrounds.find((row) => row.label === 'Recursos')
  return (
    <Frame>
      <SheetHeader kind={variant === 'mortal' ? 'mortal' : model.kind} />
      {variant === 'mortal' ? (
        <>
          <div className="g-grid-2">
            <TraitColumns advantages={model.backgrounds} flaws={model.flaws} />
            <div className="g-box">
              <h3>2. Inventário</h3>
              <SimpleTable
                columns={[
                  { key: 'item', label: 'Item' },
                  { key: 'qty', label: 'Qtd.' },
                  { key: 'desc', label: 'Descrição' },
                ]}
                rows={bagRows}
              />
            </div>
          </div>
          <div className="g-grid-2" style={{ marginTop: '2mm' }}>
            <div className="g-box">
              <h3>3. Arsenal</h3>
              <SimpleTable
                columns={[
                  { key: 'name', label: 'Arma / Armadura' },
                  { key: 'damage', label: 'Dano / Proteção' },
                  { key: 'range', label: 'Alcance' },
                  { key: 'notes', label: 'Nota' },
                ]}
                rows={arsenalRows}
              />
            </div>
            <div className="g-stack">
              <div className="g-box">
                <h3>4. Montaria</h3>
                <SimpleTable
                  columns={[
                    { key: 'type', label: 'Tipo' },
                    { key: 'speed', label: 'Velocidade' },
                    { key: 'traits', label: 'Características' },
                  ]}
                  rows={pad<TableRow>([], 3, { type: '', speed: '', traits: '' })}
                />
              </div>
              <div className="g-box">
                <h3>5. Recursos</h3>
                <Line label="Dinheiro / Recursos:" value={money && money.value > 0 ? `${money.value}` : ''} />
                <Ruled lines={[character.identity?.backgroundsNote ?? '']} min={3} />
              </div>
            </div>
          </div>
          <div className="g-grid-2" style={{ marginTop: '2mm' }}>
            <div className="g-box">
              <h3>6. História</h3>
              <Ruled lines={model.history.length ? model.history : [`${character.species} · Nível ${character.level}`]} min={5} />
            </div>
            <div className="g-box">
              <h3>7. Descrição</h3>
              <Ruled lines={model.description} min={5} />
            </div>
          </div>
        </>
      ) : (
        <>
          <div className="g-grid-2">
            <TraitColumns advantages={model.backgrounds} flaws={model.flaws} />
            <div className="g-box">
              <h3>2. Poderes</h3>
              <SimpleTable
                columns={[
                  { key: 'name', label: 'Poder / Dom' },
                  { key: 'cost', label: 'Custo' },
                  { key: 'effect', label: 'Efeito / Duração' },
                ]}
                rows={powerRows}
              />
            </div>
          </div>
          <div className="g-grid-2" style={{ marginTop: '2mm' }}>
            <div className="g-box">
              <h3>3. Inventário</h3>
              <SimpleTable
                columns={[
                  { key: 'item', label: 'Item' },
                  { key: 'qty', label: 'Qtd.' },
                  { key: 'desc', label: 'Descrição' },
                ]}
                rows={bagRows}
              />
            </div>
            <div className="g-stack">
              <div className="g-box">
                <h3>4. Méritos</h3>
                <DotList rows={meritRows} />
              </div>
              <div className="g-box">
                <h3>5. Defeitos</h3>
                <Ruled lines={model.flaws} min={4} />
              </div>
            </div>
          </div>
          <div className="g-grid-2" style={{ marginTop: '2mm' }}>
            <div className="g-box">
              <h3>6. Magias</h3>
              <SimpleTable
                columns={[
                  { key: 'name', label: 'Nome' },
                  { key: 'system', label: 'Sistema' },
                  { key: 'level', label: 'Nível' },
                  { key: 'effect', label: 'Efeito / Duração' },
                ]}
                rows={spellRows}
              />
            </div>
            <div className="g-box">
              <h3>7. Arsenal</h3>
              <SimpleTable
                columns={[
                  { key: 'name', label: 'Arma / Armadura' },
                  { key: 'damage', label: 'Dano / Proteção' },
                  { key: 'range', label: 'Alcance' },
                  { key: 'notes', label: 'Notas' },
                ]}
                rows={arsenalRows}
              />
            </div>
          </div>
          <div className="g-grid-2" style={{ marginTop: '2mm' }}>
            <div className="g-box">
              <h3>8. Recursos</h3>
              <Line label="Dinheiro / Recursos:" value={money && money.value > 0 ? `${money.value}` : ''} />
              <p className="g-lab">Montaria / Companheiro / Itens especiais:</p>
              <Ruled
                lines={[
                  (character.identity?.patrons ?? []).join(' · '),
                  character.identity?.backgroundsNote ?? '',
                ]}
                min={3}
              />
            </div>
            <div className="g-box">
              <h3>9. História</h3>
              <Ruled lines={model.history.length ? model.history : [`${character.species} · Nível ${character.level}`]} min={4} />
            </div>
          </div>
          <div className="g-box" style={{ marginTop: '2mm' }}>
            <h3>10. Descrição</h3>
            <Ruled lines={model.description} min={3} />
          </div>
        </>
      )}
      <PageFooter character={character} xpCurrent={model.xpCurrent} xpNext={model.xpNext} stamp={stamp} />
    </Frame>
  )
}

export function CharacterPrintSheet({ character, playerName, theme, stamp }: SheetProps) {
  const model = buildSheetModel(character, playerName)
  const page =
    model.kind === 'mortal' ? (
      <MortalPage model={model} character={character} />
    ) : model.kind === 'vampire' ? (
      <VampirePage model={model} character={character} />
    ) : (
      <OtherPage model={model} character={character} />
    )
  return (
    <div className="gothic-sheet" data-theme={theme}>
      {page}
      <SupplementPage
        model={model}
        character={character}
        stamp={stamp}
        variant={model.kind === 'mortal' ? 'mortal' : 'occult'}
      />
    </div>
  )
}

export function CharacterPrintDialog({
  open,
  theme,
  character,
  playerName,
  onTheme,
  onClose,
  onPrint,
}: {
  open: boolean
  theme: SheetPrintTheme
  character: ProfileCharacterSummary
  playerName?: string
  onTheme: (theme: SheetPrintTheme) => void
  onClose: () => void
  onPrint: () => void
}) {
  if (!open) return null
  const kind = resolveSheetKind(character.species)
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="print-sheet-title"
      onClick={onClose}
    >
      <div
        className="card-surface flex max-h-[92vh] w-full max-w-3xl flex-col gap-4 overflow-hidden p-5"
        onClick={(event) => event.stopPropagation()}
      >
        <div>
          <h2 id="print-sheet-title" className="font-headline-sm text-lg text-on-surface">
            Imprimir ficha
          </h2>
          <p className="mt-1 text-sm text-on-surface-variant">
            Escolha a cor do papel. A impressão esconde a tela do sistema e monta duas folhas no modelo{' '}
            {BANNER[kind].toLowerCase()}, com os dados desta ficha. No diálogo do navegador, desmarque cabeçalhos e
            rodapés para a folha sair sem o endereço do site.
          </p>
        </div>
        <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Cor da ficha">
          {THEMES.map((item) => {
            const selected = theme === item.id
            return (
              <button
                key={item.id}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => onTheme(item.id)}
                className={`rounded border px-3 py-3 text-left transition ${
                  selected ? 'border-secondary ring-1 ring-secondary' : 'border-outline-variant/50 hover:border-secondary/50'
                }`}
              >
                <span
                  className="mb-2 flex h-12 items-end rounded border px-2 py-1 font-serif text-sm"
                  style={{ background: item.paper, color: item.ink, borderColor: item.ink }}
                >
                  Vampiro
                </span>
                <span className="block text-sm font-semibold text-on-surface">{item.label}</span>
                <span className="block text-xs text-on-surface-variant">{item.hint}</span>
              </button>
            )
          })}
        </div>
        <div className="min-h-0 flex-1 overflow-auto rounded border border-outline-variant/40 bg-black/40 p-3">
          <div style={{ height: 'calc(560mm * 0.38)', width: 'calc(210mm * 0.38)' }} className="mx-auto">
            <div style={{ transform: 'scale(0.38)', transformOrigin: 'top left', width: '210mm' }}>
              <CharacterPrintSheet character={character} playerName={playerName} theme={theme} />
            </div>
          </div>
        </div>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-secondary text-xs" onClick={onClose}>
            Cancelar
          </button>
          <button type="button" className="btn-primary text-xs" onClick={onPrint}>
            Imprimir nesta cor
          </button>
        </div>
      </div>
    </div>
  )
}
