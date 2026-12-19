import { useRef, type ReactNode } from 'react'
import type { ProfileCharacterSummary } from '../../types/profile'
import { resolveResourceProfile } from '../../lib/characterSheetKind'
import { ABILITY_GROUPS, ATTRIBUTE_GROUPS } from '../../stores/characterWizardStore'
import { readSheetStat, SHEET_VIRTUES } from '../../lib/characterSheetStats'
import { resolveCharacterClass } from '../../lib/characterOptions'
import {
  OFFICIAL_APTITUDE_LABELS,
  canonicalizeAptitudeKey,
  getSpeciesTraitsForCharacter,
  getSpecialtyMasteryTier,
  isConditionHidden,
  isVampireSpecies,
  virtueLabelsForClass,
} from '../../lib/valdombraRules'
import { useAccessibleDialog } from '../../hooks/useAccessibleDialog'
import './characterPrint.css'
import { resolvePrintSpeciesBanner, type SheetPrintTheme } from './downloadCharacterSheet'

export type { SheetPrintTheme }

const THEMES: { id: SheetPrintTheme; label: string; hint: string; paper: string; ink: string }[] = [
  { id: 'white', label: 'Branca', hint: 'Letras pretas', paper: '#fbfbf8', ink: '#161616' },
  { id: 'beige', label: 'Bege', hint: 'Letras pretas', paper: '#f0e2c4', ink: '#1a140e' },
  { id: 'dark', label: 'Dark', hint: 'Letras brancas', paper: '#141311', ink: '#f4f0e6' },
]

const ANTECEDENTS = [
  { key: 'recursos', label: 'Recursos' },
  { key: 'refugio', label: 'Refúgio' },
  { key: 'dominio', label: 'Domínio' },
  { key: 'aliados', label: 'Aliados' },
  { key: 'contatos', label: 'Contatos' },
  { key: 'influencia', label: 'Influência' },
  { key: 'reputacao', label: 'Reputação' },
  { key: 'mentor', label: 'Mentor' },
  { key: 'criados', label: 'Séquito' },
] as const

const CONTINUATION_SKILLS_PER_PAGE = 9
const CONTINUATION_INVENTORY_PER_PAGE = 22
const INVENTORY_WRITE_ROWS = 1
const SKILLS_WRITE_LINES = 1
const PATRIMONY_WRITE_LINES = 5

function sheetAsset(name: 'frame' | 'star' | 'divider' | 'crest', theme: SheetPrintTheme): string {
  return theme === 'dark' ? `/Impressão_A4/${name}-light.png` : `/Impressão_A4/${name}.png`
}

function formatReadableAptitudeLabel(rawKey: string): string {
  const canonical = canonicalizeAptitudeKey(rawKey)
  if (canonical) return OFFICIAL_APTITUDE_LABELS[canonical]
  return rawKey
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .trim()
}

function chunkArray<T>(items: readonly T[], size: number): T[][] {
  if (items.length === 0) return []
  const chunks: T[][] = []
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size))
  }
  return chunks
}

type SheetProps = {
  character: ProfileCharacterSummary
  playerName?: string
  theme: SheetPrintTheme
  stamp?: string | null
}

function Frame({
  children,
  theme,
  pageNumber,
  totalPages,
  stamp,
}: {
  children: ReactNode
  theme: SheetPrintTheme
  pageNumber: number
  totalPages: number
  stamp?: string | null
}) {
  return (
    <section className="gothic-page" data-page={pageNumber}>
      <img className="g-page-frame" src={sheetAsset('frame', theme)} alt="" />
      <div className="g-frame">
        {children}
        <footer className="g-crest-footer">
          {stamp ? <span className="g-page-stamp">Emitida em {stamp}</span> : null}
          <img className="g-orn g-crest-img" src={sheetAsset('crest', theme)} alt="" />
          <span className="g-page-meta">
            Folha {pageNumber} de {totalPages}
          </span>
        </footer>
      </div>
    </section>
  )
}

function SheetHeader({ banner, theme }: { banner: string; theme: SheetPrintTheme }) {
  return (
    <header className="g-head">
      <h1 className="g-title">
        <img className="g-orn g-star" src={sheetAsset('star', theme)} alt="" />
        VALDOMBRA
        <img className="g-orn g-star" src={sheetAsset('star', theme)} alt="" />
      </h1>
      <p className="g-sub">AS CRÔNICAS DE BELADONA · 1242</p>
      <img className="g-orn g-divider" src={sheetAsset('divider', theme)} alt="" />
      <div className="g-banner-wrap">
        <p className="g-banner">{banner}</p>
      </div>
    </header>
  )
}

function CompactContinuationHeader({
  characterName,
  banner,
  sectionTitle,
  theme,
}: {
  characterName: string
  banner: string
  sectionTitle: string
  theme: SheetPrintTheme
}) {
  return (
    <header className="g-compact-head">
      <span className="g-compact-brand">
        <img className="g-orn g-compact-star" src={sheetAsset('star', theme)} alt="" />
        VALDOMBRA · {characterName}
      </span>
      <span className="g-compact-meta">
        {banner} · {sectionTitle}
      </span>
    </header>
  )
}

function RuledWriteLines({ count }: { count: number }) {
  return (
    <div className="g-write-lines" aria-hidden="true">
      {Array.from({ length: count }, (_, idx) => (
        <div key={idx} className="g-write-line" />
      ))}
    </div>
  )
}

function Band({ children }: { children: string }) {
  return (
    <h2 className="g-band">
      <span>{children}</span>
    </h2>
  )
}

function IdLine({ label, value }: { label: string; value?: string | number | null }) {
  const shown = value == null ? '' : String(value).trim()
  return (
    <p className="g-line">
      <span className="g-lab">{label}</span>
      <span className="g-val">{shown}</span>
    </p>
  )
}

function FilledDots({ value, max = 5 }: { value: number; max?: number }) {
  const safeVal = Math.max(0, Math.min(max, Math.floor(value)))
  return (
    <span className="g-dots" aria-label={`${safeVal} de ${max}`}>
      {Array.from({ length: max }, (_, index) => (
        <i key={index} className={index < safeVal ? 'g-dot on' : 'g-dot'} />
      ))}
    </span>
  )
}

function FilledTrack({
  current,
  max,
  kind,
  blank = false,
}: {
  current: number
  max: number
  kind: 'sq' | 'drop'
  blank?: boolean
}) {
  const boxCount = Math.min(10, Math.max(1, Math.floor(max)))
  const safeCurrent = blank ? 0 : Math.max(0, Math.floor(current))
  const filledCount = max > 0 ? Math.min(boxCount, Math.round((safeCurrent / max) * boxCount)) : 0
  return (
    <span className="g-track" aria-label={blank ? undefined : `${safeCurrent} de ${Math.floor(max)}`}>
      {Array.from({ length: boxCount }, (_, index) => (
        <i key={index} className={`${kind === 'sq' ? 'g-sq' : 'g-drop'}${index < filledCount ? ' on' : ''}`} />
      ))}
      {blank ? null : <em>{safeCurrent} de {Math.floor(max)}</em>}
    </span>
  )
}

function AbilityColumn({
  title,
  items,
  stats,
}: {
  title: string
  items: readonly { key: string; label: string }[]
  stats: Record<string, number>
}) {
  return (
    <div>
      <h3 className="g-col-title">{title}</h3>
      {items.map((item) => (
        <div key={item.key} className="g-ab">
          <span className="g-ab-name">{item.label}</span>
          <FilledDots value={readSheetStat(stats, item.key, 0)} />
        </div>
      ))}
    </div>
  )
}

function BottomResources({
  character,
  resources,
  stats,
}: {
  character: ProfileCharacterSummary
  resources: ReturnType<typeof resolveResourceProfile>
  stats: Record<string, number>
}) {
  const humanity = readSheetStat(stats, 'humanidade', isVampireSpecies(character.species) ? 0 : 10)
  const classVirtueLabels = virtueLabelsForClass(resolveCharacterClass(character))
  const virtues = resources.showDreamEssence
    ? [
        { key: 'nobreza', label: 'Nobreza' },
        { key: 'coragem', label: 'Coragem' },
        { key: 'esperteza', label: 'Esperteza' },
      ]
    : SHEET_VIRTUES.map((v) => ({
        key: v.key,
        label:
          v.key === 'consciencia'
            ? classVirtueLabels.consciencia
            : v.key === 'autocontrole'
              ? classVirtueLabels.autocontrole
              : classVirtueLabels.coragem,
      }))

  return (
    <div className="g-bottom">
      {resources.showBlood ? (
        <article>
          <h3>PONTOS DE SANGUE</h3>
          <FilledTrack current={character.blood?.current ?? 0} max={character.blood?.max ?? 10} kind="drop" />
        </article>
      ) : null}
      <article>
        <h3>HUMANIDADE</h3>
        <FilledTrack current={humanity} max={10} kind="sq" />
      </article>
      <article>
        <h3>VIRTUDES</h3>
        {virtues.map((virtue) => (
          <div key={virtue.key} className="g-virtue">
            <span>{virtue.label}</span>
            <FilledDots value={readSheetStat(stats, virtue.key, 0)} />
          </div>
        ))}
      </article>
    </div>
  )
}

function PageOne({
  character,
  playerName,
  theme,
  totalPages,
  stamp,
}: {
  character: ProfileCharacterSummary
  playerName?: string
  theme: SheetPrintTheme
  totalPages: number
  stamp?: string | null
}) {
  const banner = resolvePrintSpeciesBanner(character)
  const resolvedClass = resolveCharacterClass(character)
  const resources = resolveResourceProfile(
    character.species,
    resolvedClass,
    character.subclass,
    character.secondarySubclass,
  )
  const stats = character.balanceStats ?? {}
  const idn = character.identity
  const courage = readSheetStat(stats, 'coragem', 0)
  const willMax = Math.max(character.will?.max ?? courage, courage)
  const willCurrent = Math.min(willMax, character.will?.current ?? willMax)
  const talentos = ABILITY_GROUPS.find((group) => group.category === 'Talentos')
  const pericias = ABILITY_GROUPS.find((group) => group.category === 'Perícias')
  const conhecimentos = ABILITY_GROUPS.find((group) => group.category === 'Conhecimentos')
  const craftSpecs = idn?.craftSpecializations ?? []
  const specialtiesMap = idn?.specialties ?? {}
  const specialtyLines = Object.entries(specialtiesMap)
    .filter(([, list]) => list.length > 0)
    .map(([k, list]) => `${formatReadableAptitudeLabel(k)}: ${list.join(' · ')}`)

  return (
    <Frame theme={theme} pageNumber={1} totalPages={totalPages} stamp={stamp}>
      <SheetHeader banner={banner} theme={theme} />
      <div className="g-body">
        <div className="g-top">
          <div className="g-portrait">
            {character.portraitUrl ? <img src={character.portraitUrl} alt="" /> : <span>Retrato</span>}
          </div>
          <div className="g-id">
            <div>
              <IdLine label="Nome" value={character.name} />
              <IdLine label="Jogador" value={playerName} />
              <IdLine label="Crônica" value={idn?.chronicleName || 'Beladona'} />
              <IdLine label="Natureza" value={idn?.nature} />
              <IdLine label="Comportamento" value={idn?.demeanor} />
              <IdLine label="Conceito" />
              <IdLine label="Condição social" value={idn?.socialRank} />
              <IdLine label="Nível" value={character.level} />
            </div>
            <div>
              <IdLine label="Espécie" value={character.species} />
              <IdLine label="Linhagem" value={character.clan} />
              <IdLine label="Classe" value={resolvedClass} />
              <IdLine label="CA" value={character.vitals?.caValue} />
              <IdLine label="HP" value={`${character.hp.current} de ${character.hp.max}`} />
              <IdLine label="XP total" value={character.xp?.total ?? character.xp?.current} />
              <IdLine label="Próximo nível" value={character.xp?.toNext} />
            </div>
          </div>
        </div>

        <section className="g-block">
          <Band>ATRIBUTOS</Band>
          <div className="g-panel">
            {ATTRIBUTE_GROUPS.map((group) => (
              <div key={group.category} className="g-attr-col">
                <h3>{group.category}</h3>
                {group.items.map((item) => {
                  const val = readSheetStat(stats, item.key, 0)
                  return (
                    <div key={item.key} className="g-ab">
                      <span className="g-ab-name">{item.label}</span>
                      <FilledDots value={val} max={6} />
                    </div>
                  )
                })}
              </div>
            ))}
          </div>
        </section>

        <div className="g-vitals">
          <div>
            <strong>HP</strong>
            <FilledTrack current={character.hp.current} max={character.hp.max} kind="sq" />
          </div>
          {resources.showWill ? (
            <div>
              <strong>Força de Vontade</strong>
              <FilledTrack current={willCurrent} max={willMax} kind="sq" />
            </div>
          ) : null}
          {resources.showMana ? (
            <div>
              <strong>{resources.manaLabel}</strong>
              <FilledTrack current={character.mana?.current ?? 0} max={character.mana?.max ?? 0} kind="sq" />
            </div>
          ) : null}
          {resources.showDreamEssence ? (
            <div>
              <strong>{resources.secondaryEssenceLabel ?? 'Essência dos Sonhos'}</strong>
              <FilledTrack
                current={character.dreamEssence?.current ?? 10}
                max={character.dreamEssence?.max ?? 10}
                kind="sq"
              />
            </div>
          ) : null}
        </div>

        <section className="g-abilities g-block">
          <Band>APTIDÕES</Band>
          <div className="g-panel">
            <AbilityColumn title="Talentos" items={talentos?.items ?? []} stats={stats} />
            <AbilityColumn title="Perícias" items={pericias?.items ?? []} stats={stats} />
            <AbilityColumn title="Conhecimentos" items={conhecimentos?.items ?? []} stats={stats} />
          </div>
        </section>

        <div className="g-pair">
          <div className="g-box">
            <h3>Identidade Complementar</h3>
            <IdLine label="Religião" value={idn?.faith} />
            {idn?.hunterOrderName ? <IdLine label="Ordem de Caça" value={idn.hunterOrderName} /> : null}
            <IdLine label="Residência" value={idn?.residence} />
            <IdLine label="Facção" value={idn?.house} />
            <IdLine label="Senhor" value={idn?.sire} />
            <IdLine label="Idioma adicional" value={idn?.extraLanguage} />
            <IdLine label="Subclasse I" value={character.subclass} />
            {character.secondarySubclass ? <IdLine label="Subclasse II" value={character.secondarySubclass} /> : null}
          </div>
          <div className="g-box">
            <h3>Ofícios e Especialidades</h3>
            {craftSpecs.length > 0 ? (
              craftSpecs.map((spec) => {
                const mTier = getSpecialtyMasteryTier(spec.specialtyLevel)
                return (
                  <p key={spec.craftKey} className="g-rule-line">
                    <strong>{spec.craftName}</strong> · {spec.oficioOrigemId} · Nv. {mTier.level} ·{' '}
                    {mTier.title}
                    {spec.lastMentorName ? ` · Mentor ${spec.lastMentorName}` : ''}
                  </p>
                )
              })
            ) : idn?.craftName ? <p className="g-rule-line">{idn.craftName}</p> : null}
            {specialtyLines.length > 0 ? (
              specialtyLines.map((line) => (
                <p key={line} className="g-rule-line">
                  {line}
                </p>
              ))
            ) : null}
          </div>
        </div>

      </div>
    </Frame>
  )
}

function renderSkillRows(
  skills: NonNullable<ProfileCharacterSummary['createdSkills']>,
  resources: ReturnType<typeof resolveResourceProfile>,
) {
  return (
    <div className="g-stack">
      {skills.map((sk) => {
        const mod = sk.attributeMod >= 0 ? `+${sk.attributeMod}` : `${sk.attributeMod}`
        const costs = [
          resources.showMana && (sk.manaCost ?? 0) > 0 ? `${resources.manaLabel} ${sk.manaCost}` : null,
          resources.showBlood && (sk.bloodCost ?? 0) > 0 ? `Sangue ${sk.bloodCost}` : null,
          (sk.maxCharges ?? 0) > 0
            ? `${sk.resourceName || 'Cargas'} ${sk.currentCharges ?? 0} de ${sk.maxCharges}`
            : null,
        ]
          .filter(Boolean)
          .join(' · ')
        return (
          <div key={sk.id} className="g-rule-line">
            <p>
              <strong>{sk.name}</strong> · {sk.die} + {sk.attribute} {mod}
              {costs ? ` · ${costs}` : ''}
            </p>
            {sk.description ? <p className="g-cell-copy">Descrição: {sk.description}</p> : null}
            {sk.howItWorks ? <p className="g-cell-copy">Efeito: {sk.howItWorks}</p> : null}
          </div>
        )
      })}
    </div>
  )
}

function renderInventoryTable(
  items: NonNullable<ProfileCharacterSummary['inventory']>,
  includeBlankRows: boolean,
) {
  return (
    <table className="g-table">
      <thead>
        <tr>
          <th>Item</th>
          <th>Qtd.</th>
          <th>Detalhes</th>
        </tr>
      </thead>
      <tbody>
        {items.map((it) => (
          <tr key={it.id}>
            <td>
              {it.name}
              {it.equipped ? ' · Equipado' : ''}
            </td>
            <td>{it.quantity ?? 1}</td>
            <td>
              {[
                it.rarity,
                it.durability ? `Durab. ${it.durability.current} de ${it.durability.max}` : null,
                it.statsLabel || null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </td>
          </tr>
        ))}
        {includeBlankRows
          ? Array.from({ length: INVENTORY_WRITE_ROWS }, (_, idx) => (
              <tr key={`blank-inv-${idx}`} className="g-table-blank" aria-hidden="true">
                <td />
                <td />
                <td />
              </tr>
            ))
          : null}
      </tbody>
    </table>
  )
}

function buildPrintPages({ character }: { character: ProfileCharacterSummary }) {
  const resolvedClass = resolveCharacterClass(character)
  const resources = resolveResourceProfile(
    character.species,
    resolvedClass,
    character.subclass,
    character.secondarySubclass,
  )
  const stats = character.balanceStats ?? {}
  const speciesTraits = getSpeciesTraitsForCharacter({
    species: character.species,
    characterClass: resolvedClass,
    subclass: character.subclass,
    secondarySubclass: character.secondarySubclass,
    clan: character.clan,
    otherSpeciesType: character.identity?.otherSpeciesType ?? null,
  })
  const skills = character.createdSkills ?? []
  const inventory = character.inventory ?? []
  const studies = character.studyGrants ?? []
  const publicEffects = (character.effects ?? []).filter((e) => !isConditionHidden(e.visibility))
  const backgroundsNote = character.identity?.backgroundsNote?.trim() ?? ''

  const skillsHeading = 'Habilidades'
  const inventoryHeading = 'Inventário'
  const lore = character.identity?.lore?.trim() ?? ''
  const traitTextSize = speciesTraits.reduce(
    (total, trait) =>
      total + (trait.baseEffect?.length ?? 0) + (trait.classSynergyEffect?.length ?? 0),
    0,
  )
  const traitsFitOnPageTwo = speciesTraits.length <= 6 && traitTextSize <= 1200
  const patrimonyDetailsFit =
    backgroundsNote.length <= 180 &&
    publicEffects.length <= 2 &&
    publicEffects.every((effect) => (effect.effectText?.length ?? 0) <= 180)

  const fitsCompactTwoPages =
    skills.length === 0 &&
    inventory.length === 0 &&
    studies.length === 0 &&
    lore.length <= 180 &&
    traitsFitOnPageTwo &&
    patrimonyDetailsFit

  const page2Skills = fitsCompactTwoPages ? skills : []
  const remainingSkills = fitsCompactTwoPages ? [] : skills
  const page2Inventory = fitsCompactTwoPages ? inventory : []
  const remainingInventory = fitsCompactTwoPages ? [] : inventory
  const loreFitsOnPageTwo = lore.length <= 180

  const renderStudiesBox = () =>
    studies.length > 0 ? (
      <div className="g-box">
        <h3>Estudos de Caçador</h3>
        <div className="g-stack">
          {studies.map((grant) => (
            <p key={grant.grantKey} className="g-rule-line">
              <strong>{grant.targetLabel}</strong> ·{' '}
              {grant.status === 'applied' && grant.targetKey
                ? `+${grant.delta} em ${formatReadableAptitudeLabel(grant.targetKey)}`
                : grant.reason || 'Revisão pendente'}
            </p>
          ))}
        </div>
      </div>
    ) : null

  const renderTraitsBox = (traits: typeof speciesTraits) => (
    <div className="g-box">
      <h3>Traços</h3>
      <div className="g-grid-2">
        {traits.map((trait) => {
          const unlocked = character.level >= trait.unlockLevel
          return (
            <div key={trait.tier} className="g-card-cell">
              <p className="g-rule-line">
                <strong>
                  Grau {trait.tier} · {trait.name}
                </strong>{' '}
                · {unlocked ? 'Desbloqueado' : `Nível ${trait.unlockLevel}`}
              </p>
              <p className="g-cell-copy">{trait.baseEffect ?? ''}</p>
              {trait.classSynergyTitle && trait.classSynergyEffect ? (
                <p className="g-cell-copy">
                  <strong>{trait.classSynergyTitle}:</strong> {trait.classSynergyEffect}
                </p>
              ) : null}
            </div>
          )
        })}
      </div>
    </div>
  )

  const pageTwoContent = (
    <div className="g-body g-sheet-2">
      {traitsFitOnPageTwo ? renderTraitsBox(speciesTraits) : null}

      <div className="g-pair">
        <div className="g-box">
          <h3>Antecedentes</h3>
          {ANTECEDENTS.map((item) => (
            <div key={item.key} className="g-ab">
              <span className="g-ab-name">{item.label}</span>
              <FilledDots value={readSheetStat(stats, item.key, 0)} />
            </div>
          ))}
        </div>
        <div className="g-box">
          <h3>Patrimônio</h3>
          <div className="g-coins" aria-label="Espaço para preencher as moedas">
            {['Ouro', 'Prata', 'Bronze'].map((coin) => (
              <div key={coin} className="g-coin">
                <strong>{coin}:</strong>
                <span />
              </div>
            ))}
          </div>
          {patrimonyDetailsFit && backgroundsNote ? <p className="g-cell-copy">{backgroundsNote}</p> : null}
          {patrimonyDetailsFit && publicEffects.length > 0 ? (
            <div className="g-subblock">
              <p className="g-lab g-lab-block">Condições Ativas</p>
              {publicEffects.map((ef) => (
                <p key={ef.id} className="g-rule-line">
                  <strong>{ef.name}</strong>
                  {ef.remainingTurns != null ? ` · ${ef.remainingTurns} turnos` : ''}
                  {ef.effectText ? ` · ${ef.effectText}` : ''}
                </p>
              ))}
            </div>
          ) : null}
          <RuledWriteLines count={PATRIMONY_WRITE_LINES} />
        </div>
      </div>

      {loreFitsOnPageTwo ? (
        <div className="g-box">
          <h3>Lore</h3>
          {lore ? <p className="g-cell-copy">{lore}</p> : null}
          <RuledWriteLines count={lore ? 2 : 3} />
        </div>
      ) : null}

      <BottomResources character={character} resources={resources} stats={stats} />

      {fitsCompactTwoPages ? (
        <>
          <div className="g-box">
            <h3>{skillsHeading}</h3>
            {page2Skills.length > 0 ? renderSkillRows(page2Skills, resources) : null}
            <RuledWriteLines count={SKILLS_WRITE_LINES} />
          </div>

          <div className="g-box">
            <h3>{inventoryHeading}</h3>
            {renderInventoryTable(page2Inventory, true)}
          </div>
        </>
      ) : null}

      {fitsCompactTwoPages ? (
        renderStudiesBox()
      ) : null}
    </div>
  )

  const continuationPages: Array<{ title: string; content: ReactNode }> = []

  if (!traitsFitOnPageTwo && speciesTraits.length > 0) {
    chunkArray(speciesTraits, 2).forEach((chunk, index) => {
      continuationPages.push({
        title: `Traços · continuação ${index + 1}`,
        content: <div className="g-body g-sheet-2">{renderTraitsBox(chunk)}</div>,
      })
    })
  }

  if (!fitsCompactTwoPages) {
    const canShareContinuationPage = remainingSkills.length <= 3 && remainingInventory.length <= 6
    if (canShareContinuationPage && (remainingSkills.length > 0 || remainingInventory.length > 0)) {
      continuationPages.push({
        title: 'Habilidades e Inventário',
        content: (
          <div className="g-body g-sheet-2">
            {remainingSkills.length > 0 ? (
              <div className="g-box">
                <h3>{skillsHeading}</h3>
                {renderSkillRows(remainingSkills, resources)}
                <RuledWriteLines count={SKILLS_WRITE_LINES} />
              </div>
            ) : null}
            {remainingInventory.length > 0 ? (
              <div className="g-box">
                <h3>{inventoryHeading}</h3>
                {renderInventoryTable(remainingInventory, true)}
              </div>
            ) : null}
          </div>
        ),
      })
    } else {
      const skillChunks = chunkArray(remainingSkills, CONTINUATION_SKILLS_PER_PAGE)
      skillChunks.forEach((chunk, index) => {
        const isLast = index === skillChunks.length - 1
        continuationPages.push({
          title: `Habilidades · continuação ${index + 1}`,
          content: (
            <div className="g-body g-sheet-2">
              <div className="g-box">
                <h3>{skillsHeading} · continuação</h3>
                {renderSkillRows(chunk, resources)}
                {isLast ? <RuledWriteLines count={SKILLS_WRITE_LINES} /> : null}
              </div>
            </div>
          ),
        })
      })

      const inventoryChunks = chunkArray(remainingInventory, CONTINUATION_INVENTORY_PER_PAGE)
      inventoryChunks.forEach((chunk, index) => {
        const isLast = index === inventoryChunks.length - 1
        continuationPages.push({
          title: `Inventário · continuação ${index + 1}`,
          content: (
            <div className="g-body g-sheet-2">
              <div className="g-box">
                <h3>
                  {inventoryHeading} · continuação
                  {!isLast ? ' · segue' : ''}
                </h3>
                {renderInventoryTable(chunk, isLast)}
              </div>
            </div>
          ),
        })
      })
    }

    if (studies.length > 0) {
      continuationPages.push({
        title: 'Estudos de Caçador',
        content: (
          <div className="g-body g-sheet-2">
            {renderStudiesBox()}
          </div>
        ),
      })
    }
  }

  if (!patrimonyDetailsFit) {
    continuationPages.push({
      title: 'Patrimônio',
      content: (
        <div className="g-body g-sheet-2">
          <div className="g-box">
            <h3>Patrimônio</h3>
            {backgroundsNote ? <p className="g-cell-copy">{backgroundsNote}</p> : null}
            {publicEffects.map((effect) => (
              <p key={effect.id} className="g-rule-line">
                <strong>{effect.name}</strong>
                {effect.remainingTurns != null ? ` · ${effect.remainingTurns} turnos` : ''}
                {effect.effectText ? ` · ${effect.effectText}` : ''}
              </p>
            ))}
            <RuledWriteLines count={8} />
          </div>
        </div>
      ),
    })
  }

  if (!loreFitsOnPageTwo && lore) {
    continuationPages.push({
      title: 'Lore',
      content: (
        <div className="g-body g-sheet-2">
          <div className="g-box">
            <h3>Lore</h3>
            <p className="g-cell-copy">{lore}</p>
            <RuledWriteLines count={8} />
          </div>
        </div>
      ),
    })
  }

  return { pageTwoContent, continuationPages, totalPages: 2 + continuationPages.length }
}

export function CharacterPrintSheet({ character, playerName, theme, stamp }: SheetProps) {
  const banner = resolvePrintSpeciesBanner(character)
  const { pageTwoContent, continuationPages, totalPages } = buildPrintPages({ character })

  return (
    <div className="gothic-sheet" data-theme={theme} data-pages={totalPages} data-character-id={character.id}>
      <PageOne
        character={character}
        playerName={playerName}
        theme={theme}
        totalPages={totalPages}
        stamp={stamp}
      />
      <Frame theme={theme} pageNumber={2} totalPages={totalPages} stamp={stamp}>
        <CompactContinuationHeader
          characterName={character.name}
          banner={banner}
          sectionTitle="Dados complementares"
          theme={theme}
        />
        {pageTwoContent}
      </Frame>
      {continuationPages.map((page, index) => (
        <Frame
          key={`${page.title}-${index}`}
          theme={theme}
          pageNumber={3 + index}
          totalPages={totalPages}
          stamp={stamp}
        >
          <CompactContinuationHeader
            characterName={character.name}
            banner={banner}
            sectionTitle={page.title}
            theme={theme}
          />
          {page.content}
        </Frame>
      ))}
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
  onDownload,
  downloading = false,
}: {
  open: boolean
  theme: SheetPrintTheme
  character: ProfileCharacterSummary
  playerName?: string
  onTheme: (theme: SheetPrintTheme) => void
  onClose: () => void
  onDownload?: () => void
  downloading?: boolean
}) {
  const dialogRef = useRef<HTMLDivElement | null>(null)
  useAccessibleDialog(open, onClose, dialogRef)

  if (!open) return null
  const banner = resolvePrintSpeciesBanner(character)
  const { totalPages } = buildPrintPages({ character })
  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="download-sheet-title"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        className="card-surface flex max-h-[92vh] w-full max-w-3xl flex-col gap-4 overflow-hidden p-5"
        onClick={(event) => event.stopPropagation()}
      >
        <div>
          <h2 id="download-sheet-title" className="font-headline-sm text-lg text-on-surface">
            Baixar Ficha A4
          </h2>
          <p className="mt-1 text-sm text-on-surface-variant">
            Escolha a cor do papel para gerar o PDF A4 ({totalPages} folhas) no modelo{' '}
            {banner.toLocaleLowerCase('pt-BR')}, com atributos, ofícios, habilidades, inventário, antecedentes e
            linhas pautadas prontos para imprimir.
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
                  selected ? 'border-accent-primary ring-1 ring-accent-primary' : 'border-outline-variant/50 hover:border-border-strong'
                }`}
              >
                <span
                  className="mb-2 flex h-12 items-end rounded border px-2 py-1 font-serif text-sm"
                  style={{ background: item.paper, color: item.ink, borderColor: item.ink }}
                >
                  Valdombra
                </span>
                <span className="block text-sm font-semibold text-on-surface">{item.label}</span>
                <span className="block text-xs text-on-surface-variant">{item.hint}</span>
              </button>
            )
          })}
        </div>
        <div className="min-h-0 flex-1 overflow-auto rounded border border-outline-variant/40 bg-black/40 p-3">
          <div style={{ height: `calc(${totalPages * 297}mm * 0.38)`, width: 'calc(210mm * 0.38)' }} className="mx-auto">
            <div style={{ transform: 'scale(0.38)', transformOrigin: 'top left', width: '210mm' }}>
              <CharacterPrintSheet
                character={character}
                playerName={playerName}
                theme={theme}
              />
            </div>
          </div>
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className="btn-secondary text-xs" onClick={onClose}>
            Cancelar
          </button>
          <button
            type="button"
            className="btn-primary text-xs"
            disabled={downloading}
            onClick={onDownload}
          >
            <span className="material-symbols-outlined text-sm" aria-hidden="true">picture_as_pdf</span>
            {downloading ? 'Preparando PDF…' : 'Baixar PDF'}
          </button>
        </div>
      </div>
    </div>
  )
}
