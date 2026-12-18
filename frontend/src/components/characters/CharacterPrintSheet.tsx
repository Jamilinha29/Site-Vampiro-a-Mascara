import { useRef, type ReactNode } from 'react'
import type { ProfileCharacterSummary } from '../../types/profile'
import type { ChronicleEntity } from '../../types/chronicle'
import { resolveResourceProfile } from '../../lib/characterSheetKind'
import { ABILITY_GROUPS, ATTRIBUTE_GROUPS } from '../../stores/characterWizardStore'
import { readSheetStat, SHEET_VIRTUES } from '../../lib/characterSheetStats'
import { resolveCharacterClass } from '../../lib/characterOptions'
import { computeArmorClass, sumEquippedBonuses } from '../../lib/equipmentMods'
import {
  OFFICIAL_APTITUDE_LABELS,
  canAccessGrimoireTab,
  canonicalizeAptitudeKey,
  getSpeciesTraitsForCharacter,
  getSpecialtyMasteryTier,
  isConditionHidden,
  isVampireSpecies,
  normalizeCoinsFromTotalBronze,
  totalBronzeFromCoins,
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

const PAGE2_MAX_SKILLS = 5
const CONTINUATION_SKILLS_PER_PAGE = 9
const PAGE2_MAX_INVENTORY = 8
const CONTINUATION_INVENTORY_PER_PAGE = 22
const CONTINUATION_GRIMOIRE_PER_PAGE = 20

const INVENTORY_WRITE_ROWS = 6
const SKILLS_WRITE_LINES = 4
const PATRIMONY_WRITE_LINES = 5
const LORE_WRITE_LINES = 5

function sheetAsset(name: 'star' | 'divider' | 'crest', theme: SheetPrintTheme): string {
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

export type PrintableGrimoireEntry = {
  id: string
  name: string
  description?: string
  magicType?: string
  rarity?: string
  cooldownText?: string
  metadata?: Record<string, unknown>
}

type SheetProps = {
  character: ProfileCharacterSummary
  playerName?: string
  theme: SheetPrintTheme
  stamp?: string | null
  grimoireItems?: Array<ChronicleEntity | PrintableGrimoireEntry>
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
      <p className="g-sub">AS CRÔNICAS DE BELADONA — 1242</p>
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
  const shown = value == null || String(value).trim() === '' ? '—' : String(value).trim()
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
}: {
  current: number
  max: number
  kind: 'sq' | 'drop'
}) {
  const boxCount = Math.min(10, Math.max(1, Math.floor(max)))
  const safeCurrent = Math.max(0, Math.floor(current))
  const filledCount = max > 0 ? Math.min(boxCount, Math.round((safeCurrent / max) * boxCount)) : 0
  return (
    <span className="g-track" aria-label={`${safeCurrent} de ${Math.floor(max)}`}>
      {Array.from({ length: boxCount }, (_, index) => (
        <i key={index} className={`${kind === 'sq' ? 'g-sq' : 'g-drop'}${index < filledCount ? ' on' : ''}`} />
      ))}
      <em>
        {safeCurrent} de {Math.floor(max)}
      </em>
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
  const bonuses = sumEquippedBonuses(character.inventory)
  const ca = computeArmorClass(character, bonuses)
  const caDisplay = ca.total !== ca.base ? `${ca.total} (base ${ca.base})` : `${ca.total}`
  const xpCurrent = Math.max(0, Math.floor(character.xp?.current ?? 0))
  const xpTotal = Math.max(xpCurrent, Math.floor(character.xp?.total ?? xpCurrent))
  const xpToNext = Math.floor(character.xp?.toNext ?? 100)
  const nextLevelDisplay =
    xpToNext <= 0
      ? 'Nível máximo'
      : `${xpCurrent} de ${xpToNext} (faltam ${Math.max(0, xpToNext - xpCurrent)})`
  const isVampire = isVampireSpecies(character.species)
  const humanity = readSheetStat(stats, 'humanidade', isVampire ? 0 : 10)
  const classVirtueLabels = virtueLabelsForClass(resolvedClass)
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
              <IdLine label="Conceito" value={idn?.concept} />
              <IdLine label="Condição social" value={idn?.socialRank} />
              <IdLine label="Nível" value={character.level} />
            </div>
            <div>
              <IdLine label="Espécie" value={character.species} />
              <IdLine label="Linhagem" value={character.clan} />
              <IdLine label="Classe" value={resolvedClass} />
              <IdLine label="CA" value={caDisplay} />
              <IdLine label="HP" value={`${Math.floor(character.hp.current)} de ${Math.floor(character.hp.max)}`} />
              <IdLine label="XP total" value={xpTotal} />
              <IdLine label="Próximo nível" value={nextLevelDisplay} />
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
                      <FilledDots value={val} max={Math.max(5, val)} />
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
              <FilledTrack current={character.will?.current ?? 0} max={character.will?.max ?? 5} kind="sq" />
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
                    <strong>{spec.craftName}</strong> — {spec.oficioOrigemId} · Nv. {mTier.level} ·{' '}
                    {mTier.title}
                    {spec.lastMentorName ? ` · Mentor ${spec.lastMentorName}` : ''}
                  </p>
                )
              })
            ) : (
              <p className="g-rule-line">{idn?.craftName || 'Nenhum ofício registrado'}</p>
            )}
            {specialtyLines.length > 0 ? (
              specialtyLines.map((line) => (
                <p key={line} className="g-rule-line">
                  {line}
                </p>
              ))
            ) : (
              <p className="g-rule-line">Nenhuma especialidade de aptidão escolhida.</p>
            )}
          </div>
        </div>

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

function buildPrintPages({
  character,
  grimoireItems = [],
}: {
  character: ProfileCharacterSummary
  grimoireItems?: Array<ChronicleEntity | PrintableGrimoireEntry>
}) {
  const resolvedClass = resolveCharacterClass(character)
  const resources = resolveResourceProfile(
    character.species,
    resolvedClass,
    character.subclass,
    character.secondarySubclass,
  )
  const stats = character.balanceStats ?? {}
  const canAccessGrimoire = canAccessGrimoireTab({
    species: character.species,
    characterClass: resolvedClass,
    subclass: character.subclass,
    secondarySubclass: character.secondarySubclass,
    otherSpeciesType: character.identity?.otherSpeciesType ?? null,
  })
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
  const walletCoins = character.wallet
    ? normalizeCoinsFromTotalBronze(totalBronzeFromCoins(character.wallet))
    : { gold: 0, silver: 0, bronze: 0 }
  const loreText = character.identity?.lore?.trim() || ''

  const skillsHeading =
    skills.length === 1 ? 'Habilidades — 1 registrada' : `Habilidades — ${skills.length} registradas`
  const inventoryHeading =
    inventory.length === 1 ? 'Inventário — 1 item' : `Inventário — ${inventory.length} itens`
  const grimoireHeading =
    grimoireItems.length === 1 ? 'Grimório — 1 registro' : `Grimório — ${grimoireItems.length} registros`

  const fitsCompactTwoPages =
    skills.length <= 3 &&
    inventory.length <= 6 &&
    (!canAccessGrimoire || grimoireItems.length <= 6) &&
    studies.length <= 2 &&
    loreText.length <= 260

  const page2Skills = fitsCompactTwoPages ? skills : skills.slice(0, PAGE2_MAX_SKILLS)
  const remainingSkills = fitsCompactTwoPages ? [] : skills.slice(PAGE2_MAX_SKILLS)
  const page2Inventory = fitsCompactTwoPages ? inventory : inventory.slice(0, PAGE2_MAX_INVENTORY)
  const remainingInventory = fitsCompactTwoPages ? [] : inventory.slice(PAGE2_MAX_INVENTORY)

  const renderLoreBox = () => (
    <div className="g-box">
      <h3>Lore e História</h3>
      <p className="g-cell-copy whitespace-pre-line">
        {loreText || 'Nenhuma história pessoal registrada na ficha.'}
      </p>
      <RuledWriteLines count={LORE_WRITE_LINES} />
    </div>
  )

  const renderStudiesBox = () =>
    studies.length > 0 ? (
      <div className="g-box">
        <h3>Estudos de Caçador</h3>
        <div className="g-stack">
          {studies.map((grant) => (
            <p key={grant.grantKey} className="g-rule-line">
              <strong>{grant.targetLabel}</strong> —{' '}
              {grant.status === 'applied' && grant.targetKey
                ? `+${grant.delta} em ${formatReadableAptitudeLabel(grant.targetKey)}`
                : grant.reason || 'Revisão pendente'}
            </p>
          ))}
        </div>
      </div>
    ) : null

  const renderGrimoireBox = (
    items: Array<ChronicleEntity | PrintableGrimoireEntry>,
    title: string,
  ) => (
    <div className="g-box">
      <h3>{title}</h3>
      {items.length === 0 ? (
        <p className="g-cell-copy">Nenhuma magia ou ritual compatível catalogado.</p>
      ) : (
        <div className="g-grid-2">
          {items.map((g) => (
            <p key={g.id} className="g-rule-line">
              <strong>{g.name}</strong>
              {g.magicType ? ` · ${g.magicType}` : ''}
              {g.rarity ? ` · ${g.rarity}` : ''}
            </p>
          ))}
        </div>
      )}
    </div>
  )

  const pageTwoContent = (
    <div className="g-body g-sheet-2">
      <div className="g-box">
        <h3>
          Traços de Espécie e Classe — {character.species}
          {resolvedClass ? ` · ${resolvedClass}` : ''}
        </h3>
        <div className="g-grid-2">
          {speciesTraits.map((trait) => {
            const unlocked = character.level >= trait.unlockLevel
            return (
              <div key={trait.tier} className="g-card-cell">
                <p className="g-rule-line">
                  <strong>
                    Grau {trait.tier} — {trait.name}
                  </strong>{' '}
                  · {unlocked ? 'Desbloqueado' : `Nível ${trait.unlockLevel}`}
                </p>
                <p className="g-cell-copy">{trait.baseEffect}</p>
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
          <h3>Patrimônio e Moedas</h3>
          <p className="g-rule-line">
            <strong>Ouro:</strong> {walletCoins.gold} · <strong>Prata:</strong> {walletCoins.silver} ·{' '}
            <strong>Bronze:</strong> {walletCoins.bronze}
          </p>
          <p className="g-cell-copy">
            {character.identity?.backgroundsNote?.trim() || 'Nenhuma posse ou vínculo detalhado.'}
          </p>
          {publicEffects.length > 0 ? (
            <div className="g-subblock">
              <p className="g-lab g-lab-block">Condições Ativas</p>
              {publicEffects.map((ef) => (
                <p key={ef.id} className="g-rule-line">
                  <strong>{ef.name}</strong>
                  {ef.remainingTurns != null ? ` · ${ef.remainingTurns} turnos` : ''}
                  {ef.effectText ? ` — ${ef.effectText}` : ''}
                </p>
              ))}
            </div>
          ) : null}
          <RuledWriteLines count={PATRIMONY_WRITE_LINES} />
        </div>
      </div>

      <div className="g-box">
        <h3>
          {skillsHeading}
          {remainingSkills.length > 0 ? ' (continua)' : ''}
        </h3>
        {page2Skills.length === 0 ? (
          <p className="g-cell-copy">Nenhuma habilidade registrada na ficha.</p>
        ) : (
          renderSkillRows(page2Skills, resources)
        )}
        {remainingSkills.length === 0 ? <RuledWriteLines count={SKILLS_WRITE_LINES} /> : null}
      </div>

      <div className="g-box">
        <h3>
          {inventoryHeading}
          {remainingInventory.length > 0 ? ' (continua)' : ''}
        </h3>
        {inventory.length === 0 ? (
          <>
            <p className="g-cell-copy">Inventário vazio.</p>
            {renderInventoryTable([], true)}
          </>
        ) : (
          renderInventoryTable(page2Inventory, remainingInventory.length === 0)
        )}
      </div>

      {fitsCompactTwoPages ? (
        <>
          {renderLoreBox()}
          {canAccessGrimoire ? renderGrimoireBox(grimoireItems, grimoireHeading) : null}
          {renderStudiesBox()}
        </>
      ) : null}
    </div>
  )

  const continuationPages: Array<{ title: string; content: ReactNode }> = []

  if (!fitsCompactTwoPages) {
    const skillChunks = chunkArray(remainingSkills, CONTINUATION_SKILLS_PER_PAGE)
    skillChunks.forEach((chunk, index) => {
      const isLast = index === skillChunks.length - 1
      continuationPages.push({
        title: `Habilidades (continuação ${index + 1})`,
        content: (
          <div className="g-body g-sheet-2">
            <div className="g-box">
              <h3>{skillsHeading} — Continuação</h3>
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
        title: `Inventário (continuação ${index + 1})`,
        content: (
          <div className="g-body g-sheet-2">
            <div className="g-box">
              <h3>
                {inventoryHeading} — Continuação
                {!isLast ? ' (segue)' : ''}
              </h3>
              {renderInventoryTable(chunk, isLast)}
            </div>
          </div>
        ),
      })
    })

    if (canAccessGrimoire && grimoireItems.length > 8) {
      continuationPages.push({
        title: 'História e Registros',
        content: (
          <div className="g-body g-sheet-2">
            {renderLoreBox()}
            {renderStudiesBox()}
          </div>
        ),
      })
      const grimoireChunks = chunkArray(grimoireItems, CONTINUATION_GRIMOIRE_PER_PAGE)
      grimoireChunks.forEach((chunk, index) => {
        continuationPages.push({
          title: grimoireChunks.length > 1 ? `Grimório (${index + 1}/${grimoireChunks.length})` : 'Grimório',
          content: (
            <div className="g-body g-sheet-2">
              {renderGrimoireBox(
                chunk,
                grimoireChunks.length > 1
                  ? `${grimoireHeading} — Parte ${index + 1} de ${grimoireChunks.length}`
                  : grimoireHeading,
              )}
            </div>
          ),
        })
      })
    } else {
      continuationPages.push({
        title: canAccessGrimoire ? 'História e Grimório' : 'História e Registros',
        content: (
          <div className="g-body g-sheet-2">
            {renderLoreBox()}
            {canAccessGrimoire ? renderGrimoireBox(grimoireItems, grimoireHeading) : null}
            {renderStudiesBox()}
          </div>
        ),
      })
    }
  }

  return { pageTwoContent, continuationPages, totalPages: 2 + continuationPages.length }
}

export function CharacterPrintSheet({ character, playerName, theme, stamp, grimoireItems }: SheetProps) {
  const banner = resolvePrintSpeciesBanner(character)
  const { pageTwoContent, continuationPages, totalPages } = buildPrintPages({
    character,
    grimoireItems,
  })

  return (
    <div className="gothic-sheet" data-theme={theme} data-pages={totalPages}>
      <PageOne
        character={character}
        playerName={playerName}
        theme={theme}
        totalPages={totalPages}
        stamp={stamp}
      />
      <Frame theme={theme} pageNumber={2} totalPages={totalPages} stamp={stamp}>
        <SheetHeader banner={banner} theme={theme} />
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
  grimoireItems,
  onTheme,
  onClose,
  onDownload,
  onPrint,
  downloading = false,
}: {
  open: boolean
  theme: SheetPrintTheme
  character: ProfileCharacterSummary
  playerName?: string
  grimoireItems?: Array<ChronicleEntity | PrintableGrimoireEntry>
  onTheme: (theme: SheetPrintTheme) => void
  onClose: () => void
  onDownload?: () => void
  onPrint?: () => void
  downloading?: boolean
}) {
  const dialogRef = useRef<HTMLDivElement | null>(null)
  useAccessibleDialog(open, onClose, dialogRef)

  if (!open) return null
  const banner = resolvePrintSpeciesBanner(character)
  const { totalPages } = buildPrintPages({ character, grimoireItems })
  const handlePdfExport = onPrint ?? onDownload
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
            {banner.toLocaleLowerCase('pt-BR')}, com todos os atributos, ofícios, habilidades, inventário, grimório e
            linhas pautadas prontos para abrir sem internet ou imprimir.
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
                grimoireItems={grimoireItems}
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
            onClick={handlePdfExport}
          >
            <span className="material-symbols-outlined text-sm" aria-hidden="true">picture_as_pdf</span>
            {downloading ? 'Preparando PDF…' : 'Baixar PDF'}
          </button>
        </div>
      </div>
    </div>
  )
}
