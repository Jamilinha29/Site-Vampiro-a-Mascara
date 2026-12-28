import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { CreatedSkill, ProfileCharacterSummary } from '../../types/profile'
import {
  dedupeJoinedParts,
  formatFactionDisplay,
  formatSpeciesDisplay,
  formatSpeciesVariation,
  resolveResourceProfile,
} from '../../lib/characterSheetKind'
import {
  countVisualLines,
  LORE_SUMMARY_CHARS_PER_LINE,
  MAX_LORE_SUMMARY_CHARS,
  MAX_LORE_SUMMARY_LINES,
} from '../../lib/loreLimits'
import { ABILITY_GROUPS, ATTRIBUTE_GROUPS } from '../../stores/characterWizardStore'
import { readSheetStat, SHEET_VIRTUES } from '../../lib/characterSheetStats'
import { resolveCharacterClass } from '../../lib/characterOptions'
import { computeArmorClass } from '../../lib/equipmentMods'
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
import {
  estimateInventoryRowMm,
  estimatePage2InventoryItemRows,
  estimateSkillBlockMm,
  formatInventoryDetails,
  formatPositiveInt,
  lookupSpecialtyDescription,
  PAGE_2_INVENTORY_SLOTS,
  paginateByHeight,
  splitLongTextIntoPages,
  truncateAtWord,
} from './characterPrintHelpers'

export type { SheetPrintTheme }

const THEMES: { id: SheetPrintTheme; label: string; hint: string; paper: string; ink: string }[] = [
  { id: 'white', label: 'Branca', hint: 'Papel claro · tinta #201B1C', paper: '#ffffff', ink: '#201b1c' },
  { id: 'beige', label: 'Bege', hint: 'Pergaminho · tinta escura', paper: '#f0e2c4', ink: '#1a140e' },
  { id: 'dark', label: 'Dark', hint: 'Fundo escuro · tinta clara', paper: '#141311', ink: '#f4f0e6' },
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

const EVOLUTION_LEVELS = [2, 4, 6, 8, 10, 12, 14, 16, 18, 20] as const

const INITIAL_SKILL_EFFECT_INLINE_LIMIT = 140
const EVOLUTION_SKILL_TEXT_INLINE_LIMIT = 95

function sheetAsset(name: 'frame' | 'star' | 'divider' | 'crest', theme: SheetPrintTheme): string {
  return theme === 'dark' ? `/Impressão_A4/${name}-light.png` : `/Impressão_A4/${name}.png`
}

function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

function formatReadableAptitudeLabel(rawKey: string): string {
  const canonical = canonicalizeAptitudeKey(rawKey)
  if (canonical) return OFFICIAL_APTITUDE_LABELS[canonical]
  return rawKey
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .trim()
}

function formatSkillTest(sk: CreatedSkill): string {
  const mod = sk.attributeMod >= 0 ? `+${sk.attributeMod}` : `${sk.attributeMod}`
  return [sk.die, sk.attribute ? `${sk.attribute} ${mod}` : null].filter(Boolean).join(' + ')
}

function renderSkillCost(
  sk: CreatedSkill,
  resources: ReturnType<typeof resolveResourceProfile>,
): ReactNode {
  const parts: ReactNode[] = []
  if (resources.showMana && (sk.manaCost ?? 0) > 0) {
    parts.push(`${resources.manaLabel} ${sk.manaCost}`)
  }
  if (resources.showBlood && (sk.bloodCost ?? 0) > 0) {
    parts.push(`Sangue ${sk.bloodCost}`)
  }
  if ((sk.maxCharges ?? 0) > 0) {
    const curText = formatPositiveInt(sk.currentCharges)
    parts.push(
      <span key="charges" className="g-charge-cost">
        {sk.resourceName || 'Usos'}{' '}
        <span className="g-hand-slot g-hand-slot--charge">{curText}</span>/{sk.maxCharges}
      </span>,
    )
  }
  if (parts.length === 0) return null
  return (
    <>
      {parts.map((part, idx) => (
        <Fragment key={idx}>
          {idx > 0 ? ' · ' : null}
          {part}
        </Fragment>
      ))}
    </>
  )
}

type SheetProps = {
  character: ProfileCharacterSummary
  playerName?: string
  theme: SheetPrintTheme
  stamp?: string | null
  maxLevel?: number
  specialtyDescriptions?: Record<string, string>
}

function SheetPageFrame({
  children,
  theme,
  pageNumber,
  totalPages,
  footerTitle,
  chronicleTitle,
  speciesBanner,
  stamp,
}: {
  children: ReactNode
  theme: SheetPrintTheme
  pageNumber: number
  totalPages: number
  footerTitle: string
  chronicleTitle: string
  speciesBanner: string
  stamp?: string | null
}) {
  return (
    <section className="gothic-page" data-page={pageNumber}>
      <img className="g-page-frame" src={sheetAsset('frame', theme)} alt="" />
      <div className="g-frame">
        <header className="g-topbar">
          <span className="g-topbar-left">VALDOMBRA</span>
          <span className="g-topbar-center">
            <span className="g-diamond" aria-hidden="true">◆</span>
            <span>{chronicleTitle}</span>
            <span className="g-diamond" aria-hidden="true">◆</span>
          </span>
          <span className="g-topbar-right">1242</span>
          <span className="g-banner" aria-hidden="true">{speciesBanner}</span>
        </header>

        <div className="g-body">{children}</div>

        <footer className="g-crest-footer">
          <div className="g-footer-left">
            <span className="g-footer-title">{footerTitle}</span>
            {stamp ? <span className="g-page-stamp">Emitida em {stamp}</span> : null}
          </div>
          <img className="g-crest-img" src={sheetAsset('crest', theme)} alt="" />
          <span className="g-page-meta">
            FOLHA {pad2(pageNumber)} / {pad2(totalPages)}
          </span>
        </footer>
      </div>
    </section>
  )
}

function StatNumericRow({
  label,
  value,
  max,
  blank = false,
}: {
  label: string
  value?: number | null
  max: number
  blank?: boolean
}) {
  const shown = blank ? '' : formatPositiveInt(value)
  return (
    <div className="g-stat">
      <span className="g-stat-name">{label}</span>
      <span className="g-stat-val">
        <span className="g-hand-slot g-hand-slot--stat">{shown}</span>
        <span className="g-stat-max">/ {max}</span>
      </span>
    </div>
  )
}

function buildValdombraPrintPlan({
  character,
  maxLevel = 20,
}: {
  character: ProfileCharacterSummary
  maxLevel?: number
}) {
  const resolvedClass = resolveCharacterClass(character)
  const resources = resolveResourceProfile(
    character.species,
    resolvedClass,
    character.subclass,
    character.secondarySubclass,
  )
  const speciesTraits = getSpeciesTraitsForCharacter({
    species: character.species,
    characterClass: resolvedClass,
    subclass: character.subclass,
    secondarySubclass: character.secondarySubclass,
    clan: character.clan,
    otherSpeciesType: character.identity?.otherSpeciesType ?? null,
  })

  const allSkills = character.createdSkills ?? []
  const playerSkills = allSkills.filter((sk) => !sk.origin || sk.origin === 'player')
  const extraOriginSkills = allSkills.filter((sk) => sk.origin === 'item' || sk.origin === 'gm')

  // Folha 1 comporta até 2 habilidades iniciais compactas; se texto exceder, mostra resumo e inclui versão integral na continuação!
  const initialSkills = playerSkills.slice(0, 2)
  const evolutionSkills = playerSkills.slice(2, 12)
  const overflowPlayerSkills = playerSkills.slice(12)

  // R15: Qualquer habilidade longa (ex.: 9 habilidades de 900+900 chars) vai integralmente para páginas de continuação!
  const longSkillsForContinuation: CreatedSkill[] = []
  for (const sk of initialSkills) {
    const combinedLen = (sk.description?.trim().length ?? 0) + (sk.howItWorks?.trim().length ?? 0)
    if (combinedLen > INITIAL_SKILL_EFFECT_INLINE_LIMIT) {
      longSkillsForContinuation.push(sk)
    }
  }
  for (const sk of evolutionSkills) {
    const combinedLen = (sk.description?.trim().length ?? 0) + (sk.howItWorks?.trim().length ?? 0)
    if (combinedLen > EVOLUTION_SKILL_TEXT_INLINE_LIMIT) {
      longSkillsForContinuation.push(sk)
    }
  }
  for (const sk of [...overflowPlayerSkills, ...extraOriginSkills]) {
    longSkillsForContinuation.push(sk)
  }

  // R14: Até 12 itens de inventário cabem diretamente na Folha 2 sem pular página!
  const inventory = character.inventory ?? []
  const page2Inventory = inventory.slice(0, PAGE_2_INVENTORY_SLOTS)
  const overflowInventory = inventory.slice(PAGE_2_INVENTORY_SLOTS)

  const loreSummary = character.identity?.loreSummary?.trim() ?? ''
  const lore = character.identity?.lore?.trim() ?? ''
  const loreFitsInline =
    lore.length <= MAX_LORE_SUMMARY_CHARS &&
    countVisualLines(lore, LORE_SUMMARY_CHARS_PER_LINE) <= MAX_LORE_SUMMARY_LINES
  const needsLoreContinuation =
    Boolean(lore) &&
    loreSummary !== lore &&
    (Boolean(loreSummary) || !loreFitsInline)

  const studies = character.studyGrants ?? []
  const publicEffects = (character.effects ?? []).filter((e) => !isConditionHidden(e.visibility))

  const continuationPages: Array<{ title: string; content: ReactNode }> = []

  // Continuação de habilidades completas (paginadas por orçamento de altura em mm — R15)
  if (longSkillsForContinuation.length > 0) {
    const skillPages = paginateByHeight(longSkillsForContinuation, estimateSkillBlockMm, 12)
    skillPages.forEach((chunk, idx) => {
      continuationPages.push({
        title: `HABILIDADES · CONTINUAÇÃO ${idx + 1}`,
        content: (
          <div className="g-cont-stack">
            <h2 className="g-band">
              <span>HABILIDADES COMPLETAS{skillPages.length > 1 ? ` · PARTE ${idx + 1}` : ''}</span>
            </h2>
            {chunk.map((sk) => {
              const costNode = renderSkillCost(sk, resources)
              return (
                <article key={sk.id} className="g-entry">
                  <div className="g-entry-head">
                    <strong>
                      {sk.name}
                      {sk.origin === 'item' ? ' (Item)' : sk.origin === 'gm' ? ' (Narrador)' : ''}
                    </strong>
                    <span>
                      {formatSkillTest(sk)}
                      {costNode ? (
                        <>
                          {' · '}
                          {costNode}
                        </>
                      ) : null}
                    </span>
                  </div>
                  {sk.description ? (
                    <p className="g-entry-copy">
                      <strong>Descrição:</strong> {sk.description}
                    </p>
                  ) : null}
                  {sk.howItWorks ? (
                    <p className="g-entry-copy">
                      <strong>Efeito:</strong> {sk.howItWorks}
                    </p>
                  ) : null}
                </article>
              )
            })}
          </div>
        ),
      })
    })
  }

  // Continuação de inventário (paginada por orçamento de altura em mm com cabeçalho repetido — R14/R15)
  if (overflowInventory.length > 0) {
    const invPages = paginateByHeight(overflowInventory, estimateInventoryRowMm, 18)
    invPages.forEach((chunk, idx) => {
      continuationPages.push({
        title: `INVENTÁRIO · CONTINUAÇÃO ${idx + 1}`,
        content: (
          <div className="g-cont-stack">
            <h2 className="g-band">
              <span>INVENTÁRIO · CONTINUAÇÃO{invPages.length > 1 ? ` ${idx + 1}` : ''}</span>
            </h2>
            <table className="g-table">
              <thead>
                <tr>
                  <th style={{ width: '42%' }}>ITEM</th>
                  <th style={{ width: '12%' }}>QTD.</th>
                  <th>DETALHES</th>
                </tr>
              </thead>
              <tbody>
                {chunk.map((it) => (
                  <tr key={it.id}>
                    <td>{it.name}</td>
                    <td className="g-col-qty">{formatPositiveInt(it.quantity ?? 1)}</td>
                    <td>{formatInventoryDetails(it)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ),
      })
    })
  }

  // Continuação de Traços de Espécie detalhados quando há muitos graus desbloqueados/textos longos
  const unlockedTierSet = new Set<number>(character.unlockedSpeciesTraitTiers ?? [])
  const unlockedTraits = speciesTraits.filter(
    (t) => unlockedTierSet.has(t.tier) || character.level >= t.unlockLevel,
  )
  const detailedTraitTextLen = unlockedTraits.reduce(
    (sum, t) => sum + (t.baseEffect?.length ?? 0) + (t.classSynergyEffect?.length ?? 0),
    0,
  )
  if (unlockedTraits.length > 2 && detailedTraitTextLen > 420) {
    const traitPages = paginateByHeight(
      unlockedTraits,
      (t) => 12 + Math.ceil(((t.baseEffect?.length ?? 0) + (t.classSynergyEffect?.length ?? 0)) / 80) * 3.8,
      12,
    )
    traitPages.forEach((chunk, idx) => {
      continuationPages.push({
        title: `TRAÇOS DE ESPÉCIE · CONTINUAÇÃO ${idx + 1}`,
        content: (
          <div className="g-cont-stack">
            <h2 className="g-band">
              <span>TRAÇOS DE ESPÉCIE DETALHADOS</span>
            </h2>
            {chunk.map((trait) => (
              <article key={trait.tier} className="g-entry">
                <div className="g-entry-head">
                  <strong>
                    Grau {trait.tier} · {trait.name}
                  </strong>
                  <span>Nível {trait.unlockLevel}</span>
                </div>
                {trait.baseEffect ? <p className="g-entry-copy">{trait.baseEffect}</p> : null}
                {trait.classSynergyTitle && trait.classSynergyEffect ? (
                  <p className="g-entry-copy">
                    <strong>{trait.classSynergyTitle}:</strong> {trait.classSynergyEffect}
                  </p>
                ) : null}
              </article>
            ))}
          </div>
        ),
      })
    })
  }

  // Continuação de Estudos de Caçador e/ou História extensa
  if (studies.length > 0) {
    continuationPages.push({
      title: 'ESTUDOS DE CAÇADOR',
      content: (
        <div className="g-cont-stack">
          <h2 className="g-band">
            <span>ESTUDOS DE CAÇADOR</span>
          </h2>
          {studies.map((grant) => (
            <article key={grant.grantKey} className="g-entry">
              <div className="g-entry-head">
                <strong>{grant.targetLabel}</strong>
                <span>
                  {grant.status === 'applied' && grant.targetKey
                    ? `+${grant.delta} em ${formatReadableAptitudeLabel(grant.targetKey)}`
                    : grant.reason || 'Revisão pendente'}
                </span>
              </div>
            </article>
          ))}
        </div>
      ),
    })
  }

  if (needsLoreContinuation) {
    const loreChunks = splitLongTextIntoPages(lore)
    loreChunks.forEach((chunk, idx) => {
      continuationPages.push({
        title: `HISTÓRIA · CONTINUAÇÃO ${idx + 1}`,
        content: (
          <div className="g-cont-stack">
            <h2 className="g-band">
              <span>HISTÓRIA E CRÔNICA PESSOAL{loreChunks.length > 1 ? ` · PARTE ${idx + 1}` : ''}</span>
            </h2>
            <article className="g-entry">
              <p className="g-entry-copy" style={{ whiteSpace: 'pre-wrap' }}>
                {chunk}
              </p>
            </article>
          </div>
        ),
      })
    })
  }

  return {
    resolvedClass,
    resources,
    speciesTraits,
    unlockedTraits,
    initialSkills,
    evolutionSkills,
    page2Inventory,
    publicEffects,
    loreSummary,
    lore,
    loreFitsInline,
    maxLevel,
    continuationPages,
    totalPages: 2 + continuationPages.length,
  }
}

export function CharacterPrintSheet({
  character,
  playerName,
  theme,
  stamp,
  maxLevel = 20,
  specialtyDescriptions,
}: SheetProps) {
  const banner = resolvePrintSpeciesBanner(character)
  const plan = buildValdombraPrintPlan({ character, maxLevel })
  const {
    resolvedClass,
    resources,
    unlockedTraits,
    initialSkills,
    evolutionSkills,
    page2Inventory,
    publicEffects,
    loreSummary,
    lore,
    loreFitsInline,
    continuationPages,
    totalPages,
  } = plan
  const stats = character.balanceStats ?? {}
  const idn = character.identity
  const chronicleTitle = (idn?.chronicleName?.trim() || 'AS CRÔNICAS DE BELADONA').toLocaleUpperCase('pt-BR')

  const caCalc = computeArmorClass(character)
  const caTotal = character.vitals?.caValue != null || caCalc.hasBaseRoll ? caCalc.total : null
  const courage = readSheetStat(stats, 'coragem', 0)
  const willMax = Math.max(character.will?.max ?? 5, courage, 5)
  const willCurrent = character.will?.current
  const humanityVal = readSheetStat(stats, 'humanidade', isVampireSpecies(character.species) ? 0 : 10)

  // Espécie, variação e origem limpos e deduplicados
  const speciesDisplay = formatSpeciesDisplay(character.species, idn?.otherSpeciesType)
  const speciesVariationDisplay = formatSpeciesVariation(character.species, idn)
  const originLabel = dedupeJoinedParts([character.clan, idn?.hunterOrderName, idn?.bloodline])
  const factionDisplay = formatFactionDisplay(idn?.house, idn?.socialRank, resolvedClass)

  // Recurso principal da 5ª célula vital
  let resourceTitle = 'RECURSO'
  let resourceCurrent: number | null = null
  let resourceMax: number | null = null
  if (resources.showBlood) {
    resourceTitle = 'SANGUE'
    resourceCurrent = character.blood?.current ?? null
    resourceMax = character.blood?.max ?? 10
  } else if (resources.showMana) {
    resourceTitle = resources.manaLabel.toLocaleUpperCase('pt-BR')
    resourceCurrent = character.mana?.current ?? null
    resourceMax = character.mana?.max ?? null
  } else if (resources.showDreamEssence) {
    resourceTitle = (resources.secondaryEssenceLabel ?? 'ESSÊNCIA').toLocaleUpperCase('pt-BR')
    resourceCurrent = character.dreamEssence?.current ?? null
    resourceMax = character.dreamEssence?.max ?? 10
  }

  const talentos = ABILITY_GROUPS.find((g) => g.category === 'Talentos')?.items ?? []
  const pericias = ABILITY_GROUPS.find((g) => g.category === 'Perícias')?.items ?? []
  const conhecimentos = ABILITY_GROUPS.find((g) => g.category === 'Conhecimentos')?.items ?? []

  // Traço principal resumido para o quadro da Folha 1
  const highestTrait = unlockedTraits[unlockedTraits.length - 1] ?? plan.speciesTraits[0] ?? null
  const traitTierCount = unlockedTraits.length
  const visibleConditionsText = publicEffects
    .map((ef) => `${ef.name}${ef.remainingTurns != null ? ` (${ef.remainingTurns}t)` : ''}`)
    .join(', ')

  // Virtudes da Folha 2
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

  const craftSpecs = idn?.craftSpecializations ?? []
  const specialtyEntries = Object.entries(idn?.specialties ?? {})
    .flatMap(([aptKey, list]) => {
      const aptLabel = formatReadableAptitudeLabel(aptKey)
      return list
        .map((specName) => specName.trim())
        .filter(Boolean)
        .map((specName) => {
          const rawDesc = lookupSpecialtyDescription(specialtyDescriptions, specName)
          const summaryDesc = rawDesc
            ? rawDesc.length > 66
              ? `${truncateAtWord(rawDesc, 64)}…`
              : rawDesc
            : null
          return {
            key: `${aptKey}:${specName}`,
            title: `${aptLabel}: ${specName}`,
            description: summaryDesc,
          }
        })
    })
    .slice(0, 5)

  const favors = character.churchFavors ?? []
  const usedInvVisualRows = page2Inventory.reduce((sum, it) => sum + estimatePage2InventoryItemRows(it), 0)
  const blankInvRowsCount = Math.max(0, PAGE_2_INVENTORY_SLOTS - usedInvVisualRows)

  const passadoText = loreSummary
    ? loreSummary
    : loreFitsInline
      ? lore
      : lore
        ? `${truncateAtWord(lore, 115)}… (ver cont.)`
        : ''

  const hpMaxText = formatPositiveInt(character.hp?.max)
  const willMaxText = formatPositiveInt(willMax)
  const resourceMaxText = formatPositiveInt(resourceMax)

  return (
    <div className="gothic-sheet" data-theme={theme} data-pages={totalPages} data-character-id={character.id}>
      {/* ==================== FOLHA 1 · PERSONAGEM · AÇÕES EM CENA ==================== */}
      <SheetPageFrame
        theme={theme}
        pageNumber={1}
        totalPages={totalPages}
        footerTitle="PERSONAGEM · AÇÕES EM CENA"
        chronicleTitle={chronicleTitle}
        speciesBanner={banner}
        stamp={stamp}
      >
        {/* 1. Retrato + Identidade */}
        <section className="g-top-identity">
          <div className="g-portrait">
            <div className="g-portrait-inner">
              {character.portraitUrl ? <img src={character.portraitUrl} alt={character.name} /> : <span>RETRATO</span>}
            </div>
          </div>
          <div className="g-id-grid">
            <div className="g-id-row g-id-row--top">
              <div className="g-id-cell g-id-cell--name">
                <span className="g-field-label">PERSONAGEM</span>
                <span className="g-field-val">{character.name}</span>
              </div>
              <div className="g-id-cell g-id-cell--center">
                <span className="g-field-label">NÍVEL</span>
                <span className="g-field-val g-num-pair">
                  <span className="g-hand-slot g-hand-slot--id">{formatPositiveInt(character.level)}</span>
                  <span className="g-vital-denom">/ {maxLevel}</span>
                </span>
              </div>
              <div className="g-id-cell g-id-cell--center">
                <span className="g-field-label">XP ATUAL / META</span>
                <span className="g-field-val g-num-pair g-num-pair--xp">
                  <span className="g-hand-slot g-hand-slot--xp" />
                  <span className="g-vital-denom">/</span>
                  <span className="g-hand-slot g-hand-slot--xp" />
                </span>
              </div>
            </div>
            <div className="g-id-row g-id-row--mid">
              <div className="g-id-cell">
                <span className="g-field-label">ESPÉCIE</span>
                <span className="g-field-val">{speciesDisplay}</span>
              </div>
              <div className="g-id-cell">
                <span className="g-field-label">ORIGEM</span>
                <span className="g-field-val">{originLabel}</span>
              </div>
              <div className="g-id-cell">
                <span className="g-field-label">CLASSE</span>
                <span className="g-field-val">
                  {[resolvedClass, character.subclass].filter(Boolean).join(' · ')}
                </span>
              </div>
            </div>
            <div className="g-id-row g-id-row--bot">
              <div className="g-id-cell">
                <span className="g-field-label">JOGADOR</span>
                <span className="g-field-val">{playerName ?? ''}</span>
              </div>
              <div className="g-id-cell">
                <span className="g-field-label">NATUREZA</span>
                <span className="g-field-val">{idn?.nature ?? ''}</span>
              </div>
              <div className="g-id-cell">
                <span className="g-field-label">COMPORTAMENTO</span>
                <span className="g-field-val">{idn?.demeanor ?? ''}</span>
              </div>
            </div>
          </div>
        </section>

        {/* 2. Faixa de 5 células vitais */}
        <section className="g-vitals-bar" aria-label="Vitais do personagem">
          <div className="g-vital-cell">
            <span className="g-field-label">VITALIDADE (HP)</span>
            <div className="g-vital-num">
              <span className="g-hand-slot g-hand-slot--vital">{formatPositiveInt(character.hp?.current)}</span>
              <span className="g-vital-denom">{hpMaxText ? `/ ${hpMaxText}` : '/'}</span>
            </div>
          </div>
          <div className="g-vital-cell">
            <span className="g-field-label">DEFESA (CA)</span>
            <div className="g-vital-num">
              <span className="g-hand-slot g-hand-slot--vital">{formatPositiveInt(caTotal)}</span>
              <span className="g-vital-denom">CA</span>
            </div>
          </div>
          <div className="g-vital-cell">
            <span className="g-field-label">FORÇA DE VONTADE</span>
            <div className="g-vital-num">
              <span className="g-hand-slot g-hand-slot--vital">{formatPositiveInt(willCurrent)}</span>
              <span className="g-vital-denom">{willMaxText ? `/ ${willMaxText}` : '/'}</span>
            </div>
          </div>
          <div className="g-vital-cell">
            <span className="g-field-label">HUMANIDADE</span>
            <div className="g-vital-num">
              <span className="g-hand-slot g-hand-slot--vital">{formatPositiveInt(humanityVal)}</span>
              <span className="g-vital-denom">/ 10</span>
            </div>
          </div>
          <div className="g-vital-cell">
            <span className="g-field-label">{resourceTitle}</span>
            <div className="g-vital-num">
              <span className="g-hand-slot g-hand-slot--vital">{formatPositiveInt(resourceCurrent)}</span>
              <span className="g-vital-denom">{resourceMaxText ? `/ ${resourceMaxText}` : '/'}</span>
            </div>
          </div>
        </section>

        {/* 3. Atributos (/6) */}
        <section className="g-section-wrap">
          <h2 className="g-band">
            <span>ATRIBUTOS</span>
          </h2>
          <div className="g-cols-3">
            {ATTRIBUTE_GROUPS.map((group) => (
              <div key={group.category}>
                <h3 className="g-col-heading">{group.category}</h3>
                {group.items.map((item) => (
                  <StatNumericRow
                    key={item.key}
                    label={item.label}
                    value={readSheetStat(stats, item.key, 0)}
                    max={6}
                  />
                ))}
              </div>
            ))}
          </div>
        </section>

        {/* 4. Aptidões (/5) — preserva a 11ª linha livre em Conhecimentos */}
        <section className="g-section-wrap">
          <h2 className="g-band">
            <span>APTIDÕES</span>
          </h2>
          <div className="g-cols-3">
            <div>
              <h3 className="g-col-heading">Talentos</h3>
              {talentos.map((item) => (
                <StatNumericRow key={item.key} label={item.label} value={readSheetStat(stats, item.key, 0)} max={5} />
              ))}
            </div>
            <div>
              <h3 className="g-col-heading">Perícias</h3>
              {pericias.map((item) => (
                <StatNumericRow key={item.key} label={item.label} value={readSheetStat(stats, item.key, 0)} max={5} />
              ))}
            </div>
            <div>
              <h3 className="g-col-heading">Conhecimentos</h3>
              {conhecimentos.map((item) => (
                <StatNumericRow key={item.key} label={item.label} value={readSheetStat(stats, item.key, 0)} max={5} />
              ))}
              {conhecimentos.length < 11 ? (
                <StatNumericRow label={idn?.extraLanguage ? `Idioma: ${idn.extraLanguage}` : ''} blank max={5} />
              ) : null}
            </div>
          </div>
        </section>

        {/* 5. Traços de Espécie */}
        <section className="g-section-wrap">
          <h2 className="g-band">
            <span>TRAÇOS DE ESPÉCIE</span>
          </h2>
          <div className="g-traits-box">
            <div className="g-traits-row-3">
              <div className="g-inline-field">
                <span className="g-field-label">LINHAGEM OU CLÃ</span>
                <p className="g-inline-text">{originLabel}</p>
              </div>
              <div className="g-inline-field">
                <span className="g-field-label">FORMA ATUAL</span>
                <p className="g-inline-text">{speciesVariationDisplay}</p>
              </div>
              <div className="g-inline-field g-inline-field--center">
                <span className="g-field-label">GRAU</span>
                <p className="g-inline-text g-num-pair g-num-pair--center" style={{ fontVariantNumeric: 'tabular-nums' }}>
                  <span className="g-hand-slot g-hand-slot--id">{formatPositiveInt(traitTierCount)}</span>
                  <span className="g-vital-denom">/ 4</span>
                </p>
              </div>
            </div>
            <div className="g-traits-row-2">
              <div className="g-inline-field">
                <span className="g-field-label">TRAÇO</span>
                <p className="g-inline-text">
                  {highestTrait ? `Grau ${highestTrait.tier} · ${highestTrait.name}` : ''}
                </p>
              </div>
              <div className="g-inline-field">
                <span className="g-field-label">ATAQUE E DANO / DOM</span>
                <p className="g-inline-text">
                  {highestTrait?.classSynergyTitle
                    ? `${highestTrait.classSynergyTitle}: ${(highestTrait.classSynergyEffect ?? '').slice(0, 88)}`
                    : ''}
                </p>
              </div>
            </div>
            <div className="g-traits-row-2">
              <div className="g-inline-field">
                <span className="g-field-label">EFEITO</span>
                <p className="g-inline-text">
                  {highestTrait?.baseEffect
                    ? highestTrait.baseEffect.length > 115
                      ? `${highestTrait.baseEffect.slice(0, 112)}…`
                      : highestTrait.baseEffect
                    : ''}
                </p>
              </div>
              <div className="g-inline-field">
                <span className="g-field-label">CONDIÇÕES</span>
                <p className="g-inline-text">{visibleConditionsText}</p>
              </div>
            </div>
          </div>
        </section>

        {/* 6. Habilidades Iniciais (2 espaços) */}
        <section className="g-section-wrap" style={{ flex: '1 1 auto' }}>
          <h2 className="g-band">
            <span>HABILIDADES INICIAIS</span>
          </h2>
          <div className="g-init-skills">
            {[0, 1].map((slotIdx) => {
              const sk = initialSkills[slotIdx]
              const combinedText = sk
                ? [sk.description?.trim(), sk.howItWorks?.trim()].filter(Boolean).join(' — ')
                : ''
              const truncated =
                combinedText.length > INITIAL_SKILL_EFFECT_INLINE_LIMIT
                  ? `${truncateAtWord(combinedText, INITIAL_SKILL_EFFECT_INLINE_LIMIT - 20)}… (ver cont.)`
                  : combinedText
              return (
                <div key={slotIdx} className="g-init-skill-card">
                  <div className="g-inline-field">
                    <span className="g-field-label">NOME</span>
                    <p className="g-inline-text" style={{ fontWeight: 700 }}>{sk?.name ?? ''}</p>
                  </div>
                  <div className="g-init-skill-meta">
                    <div className="g-inline-field">
                      <span className="g-field-label">TESTE</span>
                      <p className="g-inline-text">{sk ? formatSkillTest(sk) : ''}</p>
                    </div>
                    <div className="g-inline-field">
                      <span className="g-field-label">CUSTO / USO</span>
                      <p className="g-inline-text">{sk ? renderSkillCost(sk, resources) : null}</p>
                    </div>
                  </div>
                  <div className="g-inline-field" style={{ borderBottom: 0, flex: '1 1 auto' }}>
                    <span className="g-field-label">EFEITO</span>
                    {truncated ? (
                      <p className="g-init-skill-effect">{truncated}</p>
                    ) : (
                      <div className="g-write-lines" aria-hidden="true">
                        <div className="g-write-line" />
                        <div className="g-write-line" />
                      </div>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </section>
      </SheetPageFrame>

      {/* ==================== FOLHA 2 · EVOLUÇÃO, VÍNCULOS E HISTÓRIA ==================== */}
      <SheetPageFrame
        theme={theme}
        pageNumber={2}
        totalPages={totalPages}
        footerTitle="EVOLUÇÃO · VÍNCULOS E HISTÓRIA"
        chronicleTitle={chronicleTitle}
        speciesBanner={banner}
        stamp={stamp}
      >
        {/* 1. Cabeçalho Evolução de Habilidades + Tabela 02..20 */}
        <section className="g-section-wrap">
          <div className="g-evo-header">
            <div>
              <h2 className="g-evo-title">Evolução de habilidades</h2>
              <p className="g-evo-hint">
                Registre técnicas adquiridas nos níveis pares. Poderes de itens ou do narrador não consomem vagas.
              </p>
            </div>
            <div className="g-id-cell">
              <span className="g-field-label">PERSONAGEM</span>
              <span className="g-field-val">{character.name}</span>
            </div>
            <div className="g-id-cell g-id-cell--center">
              <span className="g-field-label">OPORTUNIDADES</span>
              <span className="g-field-val g-num-pair g-num-pair--center">
                <span className="g-hand-slot g-hand-slot--id">{formatPositiveInt(evolutionSkills.length)}</span>
                <span className="g-vital-denom">/ 10</span>
              </span>
            </div>
          </div>

          <table className="g-table g-table--evo" style={{ marginTop: '1.2mm' }}>
            <thead>
              <tr>
                <th>NV.</th>
                <th>HABILIDADE &amp; EFEITO</th>
                <th>TESTE</th>
                <th>CUSTO / USO</th>
              </tr>
            </thead>
            <tbody>
              {EVOLUTION_LEVELS.map((lvl, idx) => {
                const sk = evolutionSkills[idx]
                const summary = sk
                  ? [sk.description?.trim(), sk.howItWorks?.trim()].filter(Boolean).join(' — ')
                  : ''
                const compactSummary =
                  summary.length > EVOLUTION_SKILL_TEXT_INLINE_LIMIT
                    ? `${truncateAtWord(summary, EVOLUTION_SKILL_TEXT_INLINE_LIMIT - 16)}… (cont.)`
                    : summary
                return (
                  <tr key={lvl}>
                    <td className="g-evo-lvl">{pad2(lvl)}</td>
                    <td>
                      {sk ? (
                        <>
                          <strong>{sk.name}</strong>
                          {compactSummary ? ` — ${compactSummary}` : ''}
                        </>
                      ) : null}
                    </td>
                    <td className="g-evo-test">{sk ? formatSkillTest(sk) : ''}</td>
                    <td className="g-evo-cost">{sk ? renderSkillCost(sk, resources) : null}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </section>

        {/* 2. Área intermediária em 3 grupos: Antecedentes | Vínculos & Virtudes | Ofícios & Especialidades */}
        <section className="g-mid-3">
          <div className="g-box">
            <h3>ANTECEDENTES</h3>
            <div className="g-box-body">
              {ANTECEDENTS.map((item) => (
                <StatNumericRow key={item.key} label={item.label} value={readSheetStat(stats, item.key, 0)} max={5} />
              ))}
            </div>
          </div>

          <div className="g-box">
            <h3>VÍNCULOS &amp; VIRTUDES</h3>
            <div className="g-box-body">
              <div className="g-inline-field">
                <span className="g-field-label">FACÇÃO</span>
                <p className="g-inline-text">{factionDisplay}</p>
              </div>
              <div className="g-inline-field">
                <span className="g-field-label">POSIÇÃO</span>
                <p className="g-inline-text">{idn?.socialRank ?? ''}</p>
              </div>
              <div className="g-inline-field">
                <span className="g-field-label">SENHOR</span>
                <p className="g-inline-text">{idn?.sire ?? ''}</p>
              </div>
              <div className="g-inline-field">
                <span className="g-field-label">RELIGIÃO</span>
                <p className="g-inline-text">{idn?.faith ?? ''}</p>
              </div>
              <p className="g-subhead">VIRTUDES</p>
              {virtues.map((v) => (
                <StatNumericRow key={v.key} label={v.label} value={readSheetStat(stats, v.key, 0)} max={5} />
              ))}
            </div>
          </div>

          <div className="g-box">
            <h3>OFÍCIOS &amp; ESPECIALIDADES</h3>
            <div className="g-box-body">
              {[0, 1].map((idx) => {
                const spec = craftSpecs[idx]
                const craftName = spec?.craftName?.trim() || (idx === 0 ? idn?.craftName?.trim() || '' : '')
                const tier = spec ? getSpecialtyMasteryTier(spec.specialtyLevel) : null
                const craftLevelText = formatPositiveInt(tier?.level ?? spec?.specialtyLevel)
                return (
                  <div key={idx} className="g-inline-field">
                    <span className="g-field-label">OFÍCIO {idx + 1}</span>
                    <div className="g-craft-row">
                      <span className="g-craft-name">{craftName}</span>
                      <span className="g-craft-lvl">
                        <span className="g-craft-lvl-prefix">Nv.</span>
                        <span className="g-hand-slot g-hand-slot--craft">{craftLevelText}</span>
                      </span>
                    </div>
                  </div>
                )
              })}
              <p className="g-subhead">ESPECIALIDADES</p>
              {specialtyEntries.length > 0 ? (
                <div className="g-spec-list">
                  {specialtyEntries.map((entry) => (
                    <div key={entry.key} className="g-spec-item">
                      <p className="g-spec-title">{entry.title}</p>
                      {entry.description ? (
                        <p
                          className={`g-spec-desc ${
                            specialtyEntries.length >= 3 ? 'g-spec-desc--clamp-1' : 'g-spec-desc--clamp-2'
                          }`}
                        >
                          {entry.description}
                        </p>
                      ) : null}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="g-write-lines" aria-hidden="true">
                  <div className="g-write-line" />
                  <div className="g-write-line" />
                  <div className="g-write-line" />
                </div>
              )}
            </div>
          </div>
        </section>

        {/* 3. Parte inferior em 2 colunas: Inventário & Moedas | História & Dívidas */}
        <section className="g-bottom-2">
          <div className="g-box">
            <h3>INVENTÁRIO E MOEDAS</h3>
            <div className="g-box-body">
              <div className="g-coins" aria-label="Espaço para preencher as moedas">
                {(
                  [
                    { label: 'Ouro', value: formatPositiveInt(character.wallet?.gold) },
                    { label: 'Prata', value: formatPositiveInt(character.wallet?.silver) },
                    { label: 'Bronze', value: formatPositiveInt(character.wallet?.bronze) },
                  ] as const
                ).map((coin) => (
                  <div key={coin.label} className="g-coin">
                    <strong>{coin.label}:</strong>
                    <span>{coin.value}</span>
                  </div>
                ))}
              </div>
              <table className="g-table g-table--inv">
                <thead>
                  <tr>
                    <th style={{ width: '44%' }}>ITEM</th>
                    <th style={{ width: '13%' }}>QTD.</th>
                    <th>DETALHES</th>
                  </tr>
                </thead>
                <tbody>
                  {page2Inventory.map((it) => (
                    <tr key={it.id}>
                      <td>{it.name}</td>
                      <td className="g-col-qty">{formatPositiveInt(it.quantity ?? 1)}</td>
                      <td>{formatInventoryDetails(it)}</td>
                    </tr>
                  ))}
                  {Array.from({ length: blankInvRowsCount }, (_, idx) => (
                    <tr key={`blank-inv-${idx}`} className="g-table-blank" aria-hidden="true">
                      <td />
                      <td className="g-col-qty" />
                      <td />
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="g-box">
            <h3>HISTÓRIA &amp; DÍVIDAS</h3>
            <div className="g-box-body g-history-body">
              <div className="g-inline-field">
                <span className="g-field-label">PASSADO</span>
                <p className="g-passado-text">{passadoText}</p>
              </div>
              <div className="g-inline-field">
                <span className="g-field-label">OBJETIVO</span>
                <p className="g-inline-text">{idn?.ambition ?? ''}</p>
              </div>
              <div className="g-inline-field">
                <span className="g-field-label">MEDO / FRAQUEZA</span>
                <p className="g-inline-text">{idn?.secretWeakness ?? ''}</p>
              </div>
              <div className="g-inline-field">
                <span className="g-field-label">RESIDÊNCIA / LEMA</span>
                <p className="g-inline-text">{idn?.residence ?? ''}</p>
              </div>
              <div className="g-inline-field">
                <span className="g-field-label">SEGREDO / RELAÇÃO COM SENHOR</span>
                <p className="g-inline-text">{idn?.sireRelation ?? ''}</p>
              </div>

              <p className="g-subhead">DÍVIDAS E FAVORES</p>
              <table className="g-table">
                <thead>
                  <tr>
                    <th style={{ width: '32%' }}>PESSOA</th>
                    <th>ACORDO</th>
                    <th style={{ width: '24%' }}>SITUAÇÃO</th>
                  </tr>
                </thead>
                <tbody>
                  {[0, 1, 2].map((idx) => {
                    const fav = favors[idx]
                    return (
                      <tr key={idx} className={fav ? undefined : 'g-table-blank'}>
                        <td>{fav?.churchName ?? ''}</td>
                        <td>{fav?.objective ?? ''}</td>
                        <td className="g-col-status">{fav ? (fav.status === 'settled' ? 'Quitado' : 'Em aberto') : ''}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </SheetPageFrame>

      {/* ==================== CONTINUAÇÕES DINÂMICAS (FOLHA 03+) ==================== */}
      {continuationPages.map((page, index) => (
        <SheetPageFrame
          key={`${page.title}-${index}`}
          theme={theme}
          pageNumber={3 + index}
          totalPages={totalPages}
          footerTitle={page.title}
          chronicleTitle={chronicleTitle}
          speciesBanner={banner}
          stamp={stamp}
        >
          {page.content}
        </SheetPageFrame>
      ))}
    </div>
  )
}

const A4_WIDTH_PX = 794 // 210mm a 96dpi
const A4_HEIGHT_PX = 1123 // 297mm a 96dpi

export function CharacterPrintDialog({
  open,
  theme,
  character,
  playerName,
  specialtyDescriptions,
  onTheme,
  onClose,
  onDownload,
  downloading = false,
}: {
  open: boolean
  theme: SheetPrintTheme
  character: ProfileCharacterSummary
  playerName?: string
  specialtyDescriptions?: Record<string, string>
  onTheme: (theme: SheetPrintTheme) => void
  onClose: () => void
  onDownload?: () => void
  downloading?: boolean
}) {
  const dialogRef = useRef<HTMLDivElement | null>(null)
  const viewportRef = useRef<HTMLDivElement | null>(null)
  const [fitScale, setFitScale] = useState(0.55)
  const [manualZoom, setManualZoom] = useState<number | null>(null)
  useAccessibleDialog(open, onClose, dialogRef)

  // R21: Calcula escala responsiva pela largura real do container (320px, 390px, desktop)
  useEffect(() => {
    if (!open) return
    const el = viewportRef.current
    if (!el) return
    const recompute = () => {
      const availW = Math.max(240, el.clientWidth - 20)
      const next = Math.min(1, Math.max(0.28, availW / A4_WIDTH_PX))
      setFitScale(Number(next.toFixed(3)))
    }
    recompute()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(recompute)
    ro.observe(el)
    return () => ro.disconnect()
  }, [open])

  const plan = useMemo(() => buildValdombraPrintPlan({ character }), [character])
  if (!open) return null

  const { totalPages } = plan
  const scale = manualZoom ?? fitScale
  const zoomPercent = Math.round(scale * 100)

  function scrollToSheetPage(pageIdx: number) {
    const el = viewportRef.current
    if (!el) return
    el.scrollTo?.({
      top: Math.round(pageIdx * A4_HEIGHT_PX * scale),
      behavior: 'smooth',
    })
  }

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="download-sheet-title"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        className="card-surface flex max-h-[94dvh] w-full max-w-4xl flex-col gap-3 overflow-hidden p-3 sm:p-5"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 id="download-sheet-title" className="font-headline-sm text-base text-on-surface sm:text-lg">
              Baixar Ficha A4
            </h2>
            <p className="mt-0.5 text-xs text-on-surface-variant sm:text-sm">
              Modelo oficial Valdombra 1242 · {totalPages} {totalPages === 1 ? 'folha' : 'folhas'} A4 prontas para imprimir.
            </p>
          </div>
          <button type="button" className="btn-secondary text-xs" onClick={onClose}>
            Fechar
          </button>
        </div>

        {/* Seletor compacto de tema (funciona sem consumir tela vertical no mobile 320×640) */}
        <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Cor da ficha">
          {THEMES.map((item) => {
            const selected = theme === item.id
            return (
              <button
                key={item.id}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => onTheme(item.id)}
                className={`rounded border px-2 py-2 text-left transition sm:px-3 sm:py-2.5 ${
                  selected
                    ? 'border-accent-primary ring-1 ring-accent-primary'
                    : 'border-outline-variant/50 hover:border-border-strong'
                }`}
              >
                <span
                  className="mb-1.5 flex h-7 items-end rounded border px-1.5 py-0.5 font-serif text-xs sm:h-9"
                  style={{ background: item.paper, color: item.ink, borderColor: item.ink }}
                >
                  Valdombra
                </span>
                <span className="block text-xs font-semibold text-on-surface sm:text-sm">{item.label}</span>
                <span className="hidden text-[11px] text-on-surface-variant sm:block">{item.hint}</span>
              </button>
            )
          })}
        </div>

        {/* Controles responsivos de zoom e troca de página (R21) */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-outline-variant/35 bg-surface-container-low px-2.5 py-1.5 text-xs">
          <div className="flex flex-wrap items-center gap-1">
            {Array.from({ length: totalPages }, (_, idx) => (
              <button
                key={idx}
                type="button"
                className="rounded border border-outline-variant/40 px-2 py-1 text-[11px] text-on-surface-variant hover:border-secondary hover:text-on-surface"
                onClick={() => scrollToSheetPage(idx)}
              >
                Folha {pad2(idx + 1)}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1.5" role="group" aria-label="Zoom da prévia A4">
            <button
              type="button"
              className="rounded border border-outline-variant/40 px-2 py-1 text-xs text-on-surface"
              aria-label="Diminuir zoom"
              onClick={() => setManualZoom(Math.max(0.25, Number((scale - 0.1).toFixed(2))))}
            >
              −
            </button>
            <span className="min-w-[3.2rem] text-center font-mono text-[11px] text-on-surface-variant">
              {zoomPercent}%
            </span>
            <button
              type="button"
              className="rounded border border-outline-variant/40 px-2 py-1 text-xs text-on-surface"
              aria-label="Aumentar zoom"
              onClick={() => setManualZoom(Math.min(1.4, Number((scale + 0.1).toFixed(2))))}
            >
              +
            </button>
            <button
              type="button"
              className="rounded border border-outline-variant/40 px-2 py-1 text-[11px] text-secondary"
              onClick={() => setManualZoom(null)}
            >
              Ajustar
            </button>
          </div>
        </div>

        {/* Área de prévia com escala externa e conteúdo medido sem distorção */}
        <div
          ref={viewportRef}
          className="min-h-0 flex-1 overflow-auto rounded border border-outline-variant/40 bg-black/45 p-2.5"
        >
          <div
            style={{
              height: `${Math.round(totalPages * A4_HEIGHT_PX * scale)}px`,
              width: `${Math.round(A4_WIDTH_PX * scale)}px`,
            }}
            className="mx-auto overflow-hidden"
          >
            <div style={{ transform: `scale(${scale})`, transformOrigin: 'top left', width: `${A4_WIDTH_PX}px` }}>
              <CharacterPrintSheet
                character={character}
                playerName={playerName}
                theme={theme}
                specialtyDescriptions={specialtyDescriptions}
              />
            </div>
          </div>
        </div>

        {/* Rodapé fixo no diálogo — botão Baixar PDF sempre acessível em 320×640 e 390×844 */}
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-outline-variant/30 pt-2">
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
