import { useMemo, useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { DotRating } from '../domain/DotRating'
import { SubclassSelectorPanel, type SubclassSlot } from './SubclassSelectorPanel'
import { useToast } from '../ui/useToast'
import { useCompendium } from '../../hooks/useCompendium'
import { api } from '../../services/api'
import type { CharacterIdentity, CreatedSkill, ProfileCharacterSummary } from '../../types/profile'
import { formatSpeciesDisplay, resolveResourceProfile, resolveSheetKind, type SheetKind } from '../../lib/characterSheetKind'
import {
  countVisualLines,
  enforceLineAndCharLimit,
  exceedsLineOrCharLimit,
  LORE_FULL_LIMIT,
  LORE_SUMMARY_LIMIT,
  MAX_LORE_CHARS,
  MAX_LORE_LINES,
  MAX_LORE_SUMMARY_CHARS,
  MAX_LORE_SUMMARY_LINES,
} from '../../lib/loreLimits'
import { SECOND_SUBCLASS_CHOICE_LEVEL, SUBCLASS_CHOICE_LEVEL } from '../../lib/characterProgression'
import { MAX_CREATION_SPECIALTIES } from '../../stores/characterWizardStore'
import { ATTRIBUTE_KEYS, IDENTITY_EDIT_LIMIT, resolveCharacterClass, type IdentityFieldKey } from '../../lib/characterOptions'
import { abilitySlotLimits, countActiveAbilities } from '../../lib/characterAbilityRules'
import {
  PATH_KEY,
  readSheetStat,
  SHEET_ABILITY_GROUPS,
  SHEET_ATTR_GROUPS,
  SHEET_VIRTUES,
} from '../../lib/characterSheetStats'
import {
  CRAFT_DISCOUNT_BASE_PERCENT,
  CRAFT_DISCOUNT_MAX_PERCENT,
  NPC_AFFINITY_LABELS,
  computeEffectiveCraftDiscountPercent,
  computeInitiativeSpec,
  craftIncomeTierForFamily,
  getCraftCompetenceBonuses,
  getSpecialtyMasteryTier,
  isConditionHidden,
  isCraftFamilyDiscountEligible,
  normalizeCraftCompetenceKey,
  resolveCanonicalCraftFamily,
  resolvePrimaryCraftFamily,
  sumConditionRollModifiers,
  virtueLabelsForClass,
} from '../../lib/rpgRulesEngine'
import type { AbilityCategory } from '../../stores/characterWizardStore'

const ANTECEDENT_GROUPS = [
  {
    title: 'Estrutura',
    items: [
      { key: 'recursos', label: 'Recursos', hint: 'Dinheiro, bens e condições financeiras.' },
      { key: 'refugio', label: 'Refúgio', hint: 'Residência, esconderijo ou propriedade.' },
      { key: 'dominio', label: 'Domínio', hint: 'Área sob proteção ou controle.' },
    ],
  },
  {
    title: 'Relações',
    items: [
      { key: 'aliados', label: 'Aliados', hint: 'Pessoas dispostas a ajudar.' },
      { key: 'contatos', label: 'Contatos', hint: 'Fontes de informação e conexões.' },
      { key: 'influencia', label: 'Influência', hint: 'Poder e prestígio em instituições.' },
      { key: 'reputacao', label: 'Reputação', hint: 'Reconhecimento perante a sociedade.' },
    ],
  },
  {
    title: 'Serviços',
    items: [
      { key: 'mentor', label: 'Mentor', hint: 'Pessoa que ensina ou orienta.' },
      { key: 'criados', label: 'Séquito', hint: 'Pessoas sob suas ordens ou serviço.' },
    ],
  },
] as const

type ExtendedIdentityPatch = Partial<Record<IdentityFieldKey, string | null>> &
  Partial<Pick<CharacterIdentity, 'craftKey' | 'craftName' | 'socialRank' | 'specialties' | 'backgroundsNote' | 'loreSummary' | 'lore'>>

type Props = {
  character: ProfileCharacterSummary
  playerName?: string
  onPatchIdentity?: (patch: ExtendedIdentityPatch) => Promise<void>
  onSelectSubclass?: (slot: SubclassSlot, subclassName: string) => Promise<void>
  saving?: boolean
  /** Rolagens interativas de competência ficam liberadas apenas na mesa aberta (Seção 13). */
  allowLiveRolls?: boolean
}

const SHEET_LOCK_TOOLTIP = 'Travado na ficha — evoluído apenas com recompensas de nível ou pelo Narrador em sessão'
const NARRATOR_LOCK_TOOLTIP = 'Travado na ficha — alterado apenas pelo Narrador durante a sessão'

function Field({
  label,
  value,
  locked,
  tooltip,
}: {
  label: string
  value: string
  locked?: boolean
  tooltip?: string
}) {
  return (
    <div
      className="rounded-md border border-border-subtle bg-bg-inset/70 px-3 py-2"
      title={tooltip}
    >
      <div className="flex items-center justify-between gap-1.5">
        <p className="text-[10px] font-semibold tracking-wider text-text-muted uppercase">{label}</p>
        {locked ? (
          <span
            className="material-symbols-outlined text-[13px] text-text-muted/75"
            title={tooltip ?? 'Definido na criação'}
            aria-hidden="true"
          >
            lock
          </span>
        ) : null}
      </div>
      <p className="mt-0.5 text-sm text-text-primary">{value}</p>
    </div>
  )
}

function EditableIdentityField({
  label,
  field,
  value,
  editsUsed,
  onSave,
  saving,
}: {
  label: string
  field: IdentityFieldKey
  value: string
  editsUsed: number
  onSave?: (field: IdentityFieldKey, next: string) => Promise<void>
  saving?: boolean
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(value)
  const remaining = Math.max(0, IDENTITY_EDIT_LIMIT - editsUsed)
  const locked = remaining <= 0 || !onSave

  if (!editing) {
    return (
      <button
        type="button"
        disabled={locked}
        title={
          locked
            ? 'Edições esgotadas — até 2'
            : `Clique para editar — ${remaining} ${remaining === 1 ? 'edição restante' : 'edições restantes'}`
        }
        onClick={() => {
          setDraft(value)
          setEditing(true)
        }}
        className="rounded-md border border-border-subtle bg-bg-inset/70 px-3 py-2 text-left transition hover:border-accent-gold/45 hover:bg-surface-elevated disabled:cursor-default disabled:hover:border-border-subtle disabled:hover:bg-bg-inset/70"
      >
        <div className="flex items-center justify-between gap-1.5">
          <p className="text-[10px] font-semibold tracking-wider text-text-muted uppercase">{label}</p>
          <span
            className={`material-symbols-outlined text-[13px] ${locked ? 'text-text-muted/70' : 'text-accent-gold/80'}`}
            aria-hidden="true"
          >
            {locked ? 'lock' : 'edit'}
          </span>
        </div>
        <p className="mt-0.5 text-sm text-text-primary">{value || 'Definir'}</p>
      </button>
    )
  }

  return (
    <div className="rounded-md border border-accent-primary/60 bg-accent-primary/10 px-3 py-2">
      <p className="text-[10px] font-semibold tracking-wider text-accent-gold uppercase">{label}</p>
      <input
        className="input-feudal mt-1 normal-case"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        autoFocus
      />
      <div className="mt-2 flex gap-2">
        <button type="button" className="btn-secondary" onClick={() => setEditing(false)}>
          Cancelar
        </button>
        <button
          type="button"
          className="btn-primary"
          disabled={saving}
          onClick={async () => {
            try {
              await onSave?.(field, draft.trim())
              setEditing(false)
            } catch {
              // Mantém campo aberto e exibe erro no painel pai.
            }
          }}
        >
          Salvar
        </button>
      </div>
    </div>
  )
}

function IdentityGrid({ character, onPatchIdentity, saving }: Props) {
  const { compendium } = useCompendium()
  const idn = character.identity
  const patrons = idn?.patrons ?? []
  const sub1Level = compendium.rules.subclassLevel ?? SUBCLASS_CHOICE_LEVEL
  const sub2Level = compendium.rules.secondarySubclassLevel ?? SECOND_SUBCLASS_CHOICE_LEVEL

  async function saveField(field: IdentityFieldKey, next: string) {
    await onPatchIdentity?.({ [field]: next || null })
  }

  const houseVal = idn?.house?.trim() ?? ''
  const sireVal = idn?.sire?.trim() ?? ''
  const extraLangVal = idn?.extraLanguage?.trim() ?? ''
  const socialRankVal = idn?.socialRank?.trim() ?? ''
  const craftSpecs = idn?.craftSpecializations ?? []
  const craftSpecsLabel =
    craftSpecs.length > 0
      ? craftSpecs.map((s) => `${s.craftName} — ${s.oficioOrigemId}`).join(' · ')
      : ''
  const craftVal = craftSpecsLabel || idn?.craftName?.trim() || ''
  const faithVal = idn?.faith?.trim() ?? ''
  const clanVal = character.clan?.trim() ?? ''
  const natureVal = idn?.nature?.trim() ?? ''
  const demeanorVal = idn?.demeanor?.trim() ?? ''
  const resolvedClass = resolveCharacterClass(character)
  const initSpec = computeInitiativeSpec({
    mode: compendium.rules.initiativeRule ?? 'by_class',
    characterClass: resolvedClass,
    attributes: character.balanceStats ?? null,
  })

  return (
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
      <Field label="Nome" value={character.name} />
      <Field label="Crônica" value={idn?.chronicleName || 'Beladona'} />
      <Field
        label="Espécie"
        value={formatSpeciesDisplay(character.species, idn?.otherSpeciesType) || character.species}
        locked
        tooltip="Definida na criação"
      />
      {resolvedClass ? <Field label="Classe" value={resolvedClass} locked tooltip="Definida na criação" /> : null}
      {clanVal ? <Field label="Linhagem" value={clanVal} locked tooltip="Definida na criação" /> : null}
      {socialRankVal ? <Field label="Condição social" value={socialRankVal} locked tooltip="Definida na criação" /> : null}
      {craftVal ? (
        <Field
          label={craftSpecs.length > 0 ? 'Ofícios e Especializações' : 'Profissão'}
          value={craftVal}
          locked
          tooltip="Definido na criação"
        />
      ) : null}
      <Field
        label={`Iniciativa — ${initSpec.mode === 'uniform' ? 'Regra Única' : 'Por Classe'}`}
        value={`${initSpec.formula} · +${initSpec.modifier}`}
      />
      {houseVal ? (
        <EditableIdentityField
          label="Facção"
          field="house"
          value={houseVal}
          editsUsed={idn?.editCounts.house ?? 0}
          onSave={onPatchIdentity ? saveField : undefined}
          saving={saving}
        />
      ) : null}
      {patrons.length > 0 ? <Field label="Patrono" value={patrons.join(' · ')} locked tooltip="Definido na sessão" /> : null}
      {sireVal ? <Field label="Senhor" value={sireVal} locked tooltip="Definido na criação" /> : null}
      {natureVal ? <Field label="Natureza" value={natureVal} locked tooltip="Definida na criação" /> : null}
      {demeanorVal ? <Field label="Comportamento" value={demeanorVal} locked tooltip="Definida na criação" /> : null}
      <EditableIdentityField
        label="Conceito"
        field="concept"
        value={idn?.concept ?? ''}
        editsUsed={idn?.editCounts.concept ?? 0}
        onSave={onPatchIdentity ? saveField : undefined}
        saving={saving}
      />
      <EditableIdentityField
        label="Residência"
        field="residence"
        value={idn?.residence ?? ''}
        editsUsed={idn?.editCounts.residence ?? 0}
        onSave={onPatchIdentity ? saveField : undefined}
        saving={saving}
      />
      <Field
        label={`Subclasse I · nível ${sub1Level}+`}
        value={
          character.subclass ??
          (character.level >= sub1Level
            ? `Pendente · nível ${sub1Level}+`
            : `Disponível no nível ${sub1Level}`)
        }
      />
      <Field
        label={`Subclasse II · nível ${sub2Level}+`}
        value={
          character.secondarySubclass ??
          (character.level >= sub2Level
            ? `Pendente · nível ${sub2Level}+`
            : `Disponível no nível ${sub2Level}`)
        }
      />
      {faithVal ? <Field label="Religião" value={faithVal} locked tooltip="Definida na criação" /> : null}
      {extraLangVal ? <Field label="Idioma adicional" value={extraLangVal} locked tooltip="Definido na criação" /> : null}
    </div>
  )
}

function SectionCard({
  title,
  headerRight,
  children,
  compact,
  className,
}: {
  title: string
  headerRight?: ReactNode
  children: ReactNode
  compact?: boolean
  className?: string
}) {
  return (
    <section
      className={`mesa-panel flex h-full min-w-0 flex-col overflow-hidden ${
        compact ? 'space-y-2.5 p-3.5 sm:p-4' : 'space-y-3.5 p-4 sm:p-5'
      } ${className ?? ''}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-label-sm text-xs text-secondary uppercase">{title}</h3>
        {headerRight}
      </div>
      {children}
    </section>
  )
}

function useSheetStats(props: Props) {
  const stats = props.character.balanceStats ?? {}
  return { stats, saving: props.saving }
}

const EMPTY_SPECIALTIES: Record<string, string[]> = {}

function AttributesAndAbilities(props: Props) {
  const { compendium } = useCompendium()
  const { push } = useToast()
  const { stats } = useSheetStats(props)
  const level = props.character.level ?? 0
  const limits = abilitySlotLimits(level)
  const specialtiesMap = props.character.identity?.specialties ?? EMPTY_SPECIALTIES

  const craftFallbackMap = useMemo(() => {
    const map: Record<string, { competenceKey?: string | null; family?: string | null; name?: string | null }> = {}
    for (const c of compendium.crafts) {
      const k = c.itemKey ?? c.name
      const comp =
        typeof c.metadata?.competenceKey === 'string' && c.metadata.competenceKey
          ? c.metadata.competenceKey
          : c.parentKey
      map[k] = { competenceKey: comp, family: c.groupName, name: c.name }
    }
    return map
  }, [compendium.crafts])

  const craftBonuses = useMemo(
    () =>
      getCraftCompetenceBonuses({
        craftSpecializations: props.character.identity?.craftSpecializations,
        craftKey: props.character.identity?.craftKey,
        craftName: props.character.identity?.craftName,
        craftFamilies: props.character.identity?.craftFamilies,
        fallbackCompetenceByCraftKey: craftFallbackMap,
      }),
    [
      props.character.identity?.craftSpecializations,
      props.character.identity?.craftKey,
      props.character.identity?.craftName,
      props.character.identity?.craftFamilies,
      craftFallbackMap,
    ],
  )

  function findCraftBonus(key: string, label: string) {
    for (const candidate of [key, normalizeCraftCompetenceKey(key), normalizeCraftCompetenceKey(label)]) {
      if (candidate && craftBonuses[candidate]) return craftBonuses[candidate]
    }
    return null
  }

  const publicEffects = useMemo(
    () => (props.character.effects ?? []).filter((eff) => !isConditionHidden(eff.visibility)),
    [props.character.effects],
  )
  const conditionRollMod = useMemo(() => sumConditionRollModifiers(publicEffects), [publicEffects])

  function rollCompetenceTest(label: string, dots: number, craftBonus: number, hasSpecialty: boolean) {
    const diceCount = Math.max(1, dots)
    const rolls = Array.from({ length: diceCount }, () => Math.floor(Math.random() * 10) + 1)
    const specBonus = hasSpecialty ? 2 : 0
    const modTotal = craftBonus + specBonus + conditionRollMod
    const sum = rolls.reduce((acc, n) => acc + n, 0) + modTotal
    const parts = [`${diceCount}d10 [${rolls.join(', ')}]`]
    if (craftBonus > 0) parts.push(`+${craftBonus} Ofício`)
    if (specBonus > 0) parts.push(`+${specBonus} Especialidade`)
    if (conditionRollMod !== 0) {
      parts.push(`${conditionRollMod > 0 ? `+${conditionRollMod}` : conditionRollMod} Condição`)
    }
    push(`${label}: ${parts.join(' ')} = ${sum}`, 'success')
  }

  const resolvedAbilityGroups = useMemo(() => {
    const singularByCat: Record<string, string> = {
      Talentos: 'Talento',
      Perícias: 'Perícia',
      Conhecimentos: 'Conhecimento',
    }
    return SHEET_ABILITY_GROUPS.map((g) => {
      const singular = singularByCat[g.category] ?? g.category
      const fromCatalog = compendium.abilities
        .filter((r) => (r.groupName === singular || r.groupName === g.category) && (r.status ?? 'approved') === 'approved' && !r.parentKey)
        .map((r) => ({ key: r.itemKey ?? r.name, label: r.name }))

      const baseItems = fromCatalog.length ? fromCatalog : g.items
      const presentKeys = new Set(baseItems.map((i) => i.key))
      const extras = g.items.filter((i) => !presentKeys.has(i.key) && (stats[i.key] ?? 0) > 0)
      return {
        ...g,
        items: [...baseItems, ...extras],
      }
    })
  }, [compendium.abilities, stats])

  const chosenSpecialtyItems = useMemo(() => {
    const entries: Array<{
      key: string
      label: string
      groupTitle: string
      specs: string[]
    }> = []
    const seen = new Set<string>()
    for (const g of resolvedAbilityGroups) {
      for (const item of g.items) {
        const specs = specialtiesMap[item.key] ?? []
        if (specs.length > 0) {
          seen.add(item.key)
          entries.push({
            key: item.key,
            label: item.label,
            groupTitle: g.title,
            specs,
          })
        }
      }
    }
    for (const [key, specs] of Object.entries(specialtiesMap)) {
      if (!seen.has(key) && specs.length > 0) {
        entries.push({
          key,
          label: key,
          groupTitle: 'Aptidão',
          specs,
        })
      }
    }
    return entries
  }, [resolvedAbilityGroups, specialtiesMap])

  const totalSelectedSpecs = useMemo(
    () => chosenSpecialtyItems.reduce((acc, entry) => acc + entry.specs.length, 0),
    [chosenSpecialtyItems],
  )

  const displayCrafts = useMemo(() => {
    const specs = props.character.identity?.craftSpecializations ?? []
    if (specs.length > 0) return specs
    const families = props.character.identity?.craftFamilies ?? []
    if (families.length > 0) {
      return families.map((fam, idx) => ({
        oficioOrigemId: fam,
        craftKey: `${fam.toLowerCase()}-${idx}`,
        craftName: idx === 0 && props.character.identity?.craftName ? props.character.identity.craftName : fam,
        competenceKey: 'oficios',
        role: idx === 0 ? ('primary' as const) : ('secondary' as const),
        specialtyLevel: 0,
        knowledgePoints: 0,
        lastMentorName: null,
      }))
    }
    if (props.character.identity?.craftName) {
      return [
        {
          oficioOrigemId: props.character.identity.craftName,
          craftKey: props.character.identity.craftKey || 'oficio-principal',
          craftName: props.character.identity.craftName,
          competenceKey: 'oficios',
          role: 'primary' as const,
          specialtyLevel: 0,
          knowledgePoints: 0,
          lastMentorName: null,
        },
      ]
    }
    return []
  }, [props.character.identity])

  const lockBadge = (
    <span
      className="inline-flex items-center gap-1 rounded border border-outline-variant/40 bg-surface-container/60 px-2 py-0.5 text-[10px] font-medium text-on-surface-variant"
      title={SHEET_LOCK_TOOLTIP}
    >
      <span className="material-symbols-outlined text-[12px]" aria-hidden="true">lock</span>
      Travado
    </span>
  )

  return (
    <div className="space-y-4">
      <SectionCard title="Atributos" headerRight={lockBadge} compact>
        <div className="grid gap-3 md:grid-cols-3">
          {SHEET_ATTR_GROUPS.map((g) => (
            <div
              key={g.title}
              className="min-w-0 rounded-md border border-outline-variant/25 bg-surface-container-lowest/35 p-3.5"
            >
              <h4 className="mb-2 border-b border-outline-variant/20 pb-1.5 text-[10px] font-semibold tracking-wider text-secondary uppercase">
                {g.title}
              </h4>
              <ul className="space-y-1.5">
                {g.items.map((item) => {
                  const val = readSheetStat(stats, item.key, 0)
                  return (
                    <li key={item.key} className="flex min-w-0 items-center justify-between gap-2 text-sm">
                      <span className="min-w-0 truncate text-on-surface-variant" title={item.label}>
                        {item.label}
                      </span>
                      <DotRating
                        label={item.label}
                        value={val}
                        min={0}
                        max={Math.max(5, val)}
                        readOnly
                      />
                    </li>
                  )
                })}
              </ul>
            </div>
          ))}
        </div>
      </SectionCard>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {resolvedAbilityGroups.map((g) => {
          const category = g.category as AbilityCategory
          const skillItems = category === 'Perícias' ? g.items.filter((item) => item.key !== 'oficios') : g.items
          const used = countActiveAbilities(stats, g.items)
          const cap = limits[category]
          return (
            <SectionCard
              key={g.title}
              title={g.title}
              headerRight={lockBadge}
              className={category === 'Talentos' ? 'order-1' : category === 'Perícias' ? 'order-4' : 'order-3'}
            >
              <div className="mb-2.5 flex items-center justify-between gap-2 border-b border-outline-variant/20 pb-1.5">
                <p className="text-[11px] text-on-surface-variant">
                  {category === 'Talentos'
                    ? 'Aptidões naturais e habilidades especiais.'
                    : category === 'Perícias'
                      ? 'Furtividade, investigação, persuasão e combate.'
                      : 'História, anatomia, ocultismo, política e outros saberes.'}
                </p>
                <span
                  className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                    used >= cap
                      ? 'border-primary-container/50 bg-primary-container/15 text-primary'
                      : used > 0
                        ? 'border-secondary/45 bg-secondary/10 text-secondary'
                        : 'border-outline-variant/35 bg-surface-container/60 text-on-surface-variant'
                  }`}
                >
                  {used} de {cap}
                </span>
              </div>
              <ul className="space-y-2">
                {skillItems.map((item) => {
                  const value = readSheetStat(stats, item.key, 0)
                  const craftBonus = findCraftBonus(item.key, item.label)
                  const itemSpecs = specialtiesMap[item.key] ?? []
                  const hasSpecialty = itemSpecs.length > 0
                  return (
                    <li
                      key={item.key}
                      className="min-w-0 border-b border-outline-variant/15 pb-1.5 text-xs last:border-b-0 last:pb-0"
                    >
                      <div className="flex min-w-0 items-center justify-between gap-1.5">
                        <span className="flex min-w-0 flex-wrap items-center gap-1 leading-snug text-on-surface-variant" title={item.label}>
                          <span className="truncate">{item.label}</span>
                          {craftBonus ? (
                            <span
                              title={`Bônus do ofício ${craftBonus.craftName} — ${craftBonus.family}`}
                              className="shrink-0 rounded border border-secondary/50 bg-secondary/15 px-1 py-0 text-[9px] font-semibold text-secondary"
                            >
                              +{craftBonus.bonus} Ofício
                            </span>
                          ) : null}
                          {hasSpecialty ? (
                            <span
                              title={`Especialidade: ${itemSpecs.join(', ')}`}
                              className="shrink-0 rounded border border-primary/45 bg-primary/15 px-1 py-0 text-[9px] font-semibold text-primary"
                            >
                              +2 Especialidade
                            </span>
                          ) : null}
                        </span>
                        <div className="flex shrink-0 items-center gap-1">
                          <DotRating
                            label={item.label}
                            value={value}
                            min={0}
                            max={limits.maxDotsEvolved}
                            readOnly
                          />
                          {props.allowLiveRolls ? (
                            <button
                              type="button"
                              aria-label={`Rolar ${item.label}`}
                              title={`Rolar teste de ${item.label}${craftBonus ? ` · +${craftBonus.bonus} Ofício` : ''}${hasSpecialty ? ' · +2 Especialidade' : ''}`}
                              onClick={() => rollCompetenceTest(item.label, value, craftBonus?.bonus ?? 0, hasSpecialty)}
                              className="rounded p-0.5 text-on-surface-variant transition hover:bg-surface-elevated hover:text-secondary"
                            >
                              <span className="material-symbols-outlined text-[14px]" aria-hidden="true">casino</span>
                            </button>
                          ) : null}
                        </div>
                      </div>
                    </li>
                  )
                })}
              </ul>
            </SectionCard>
          )
        })}

        <SectionCard title="Ofícios e Especialidades" headerRight={lockBadge} className="order-2">
          <p className="text-[11px] text-on-surface-variant">
            Ofícios e especializações — até 2, sendo 1 por ofício.
          </p>
          {displayCrafts.length > 0 ? (
            <ul className="space-y-2 text-xs">
              {displayCrafts.map((spec) => {
                const mTier = getSpecialtyMasteryTier(spec.specialtyLevel)
                const kPts = Math.floor(spec.knowledgePoints ?? 0)
                const kCap = Math.max(5, (mTier.level + 1) * 5)
                const kPct = Math.min(100, Math.floor((kPts * 100) / kCap))
                return (
                  <li
                    key={spec.craftKey}
                    className="rounded border border-outline-variant/25 bg-surface-container-lowest/40 px-2.5 py-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="font-medium text-on-surface">{spec.craftName}</span>
                      <span className="rounded border border-secondary/45 bg-secondary/10 px-1.5 py-0.5 text-[10px] font-semibold text-secondary">
                        Nv. {mTier.level} · {mTier.title} · +{mTier.bonus}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[10px] text-on-surface-variant">
                      {spec.oficioOrigemId} · {spec.role === 'secondary' ? 'Secundário' : 'Principal'}
                      {spec.competenceKey ? ` · +${mTier.bonus} ${spec.competenceKey}` : ''}
                    </p>
                    <div className="mt-1.5 space-y-0.5">
                      <div className="flex items-center justify-between text-[10px] text-on-surface-variant">
                        <span>Conhecimento: {kPts} pts</span>
                        {spec.lastMentorName ? (
                          <span className="text-secondary">Mentor: {spec.lastMentorName}</span>
                        ) : (
                          <span>Sem mentor</span>
                        )}
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-container-high">
                        <div className="h-full rounded-full bg-secondary" style={{ width: `${kPct}%` }} />
                      </div>
                    </div>
                  </li>
                )
              })}
            </ul>
          ) : (
            <p className="text-sm text-on-surface">Nenhum ofício escolhido.</p>
          )}

          {(() => {
            const grants = props.character.identity?.craftDiscountGrants ?? []
            const hasEligibleCraft = displayCrafts.some((s) => isCraftFamilyDiscountEligible(s.oficioOrigemId))
            if (grants.length > 0) {
              return (
                <div className="space-y-1.5 border-t border-outline-variant/20 pt-2">
                  <p className="text-[10px] font-semibold tracking-wider text-success uppercase">
                    Descontos Comerciais (Missões de NPC)
                  </p>
                  <ul className="space-y-1.5 text-[11px]">
                    {grants.map((g) => {
                      const fam = resolveCanonicalCraftFamily(g.family) ?? g.family
                      const matchingSpec = displayCrafts.find(
                        (s) => resolveCanonicalCraftFamily(s.oficioOrigemId) === fam,
                      )
                      const calc = computeEffectiveCraftDiscountPercent({
                        basePercent: g.basePercent,
                        npcAffinity: g.npcAffinity,
                        specialtyLevel: matchingSpec?.specialtyLevel ?? 0,
                      })
                      const affLabel = NPC_AFFINITY_LABELS[calc.affinityLevel] ?? `Nv. ${calc.affinityLevel}`
                      return (
                        <li
                          key={g.id}
                          className="rounded border border-success/35 bg-success/5 px-2 py-1.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-1">
                            <span className="font-medium text-on-surface">{fam}</span>
                            <span className="rounded border border-success/50 bg-success/15 px-1.5 py-0 text-[10px] font-semibold text-success">
                              −{calc.totalPercent}%
                            </span>
                          </div>
                          <p className="mt-0.5 text-[10px] text-on-surface-variant">
                            NPC: {g.npcName}
                            {g.missionTitle ? ` · "${g.missionTitle}"` : ''}
                          </p>
                          <p className="text-[10px] text-on-surface-variant">
                            Base {calc.basePercent}% · Afinidade {affLabel} · Maestria +{calc.masteryBonus}%
                            {!matchingSpec ? ' (requer ofício na ficha para ativar na loja)' : ''}
                          </p>
                        </li>
                      )
                    })}
                  </ul>
                </div>
              )
            }
            if (hasEligibleCraft) {
              return (
                <p className="border-t border-outline-variant/20 pt-2 text-[10px] text-on-surface-variant">
                  Desconto comercial ({CRAFT_DISCOUNT_BASE_PERCENT}%–{CRAFT_DISCOUNT_MAX_PERCENT}%): desbloqueado ao
                  concluir missões de NPCs ligados ao ofício; cresce com afinidade (+2%/nível) e Maestria (+1%/nível).
                </p>
              )
            }
            if (displayCrafts.length > 0) {
              return (
                <p className="border-t border-outline-variant/20 pt-2 text-[10px] text-on-surface-variant">
                  Este ofício não concede desconto comercial no Mercado/Ferreiro.
                </p>
              )
            }
            return null
          })()}

          <ul className="space-y-2 border-t border-outline-variant/20 pt-2">
            {(resolvedAbilityGroups.find((g) => g.category === 'Perícias')?.items ?? [])
              .filter((item) => item.key === 'oficios')
              .map((item) => {
                const value = readSheetStat(stats, item.key, 0)
                const craftBonus = findCraftBonus(item.key, item.label)
                const hasSpecialty = (specialtiesMap[item.key]?.length ?? 0) > 0
                return (
                  <li key={item.key} className="flex min-w-0 items-center justify-between gap-1.5 text-xs">
                    <span className="flex min-w-0 items-center gap-1 text-on-surface-variant">
                      <span>{item.label}</span>
                      {craftBonus ? (
                        <span className="rounded border border-secondary/50 bg-secondary/15 px-1 text-[9px] font-semibold text-secondary">
                          +{craftBonus.bonus} Ofício
                        </span>
                      ) : null}
                    </span>
                    <div className="flex shrink-0 items-center gap-1">
                      <DotRating
                        label={item.label}
                        value={value}
                        min={0}
                        max={limits.maxDotsEvolved}
                        readOnly
                      />
                      {props.allowLiveRolls ? (
                        <button
                          type="button"
                          aria-label={`Rolar ${item.label}`}
                          title={`Rolar teste de ${item.label}${craftBonus ? ` · +${craftBonus.bonus} Ofício` : ''}`}
                          onClick={() => rollCompetenceTest(item.label, value, craftBonus?.bonus ?? 0, hasSpecialty)}
                          className="rounded p-0.5 text-on-surface-variant transition hover:bg-surface-elevated hover:text-secondary"
                        >
                          <span className="material-symbols-outlined text-[14px]" aria-hidden="true">casino</span>
                        </button>
                      ) : null}
                    </div>
                  </li>
                )
              })}
          </ul>

          <div className="border-t border-outline-variant/25 pt-2.5">
            <div className="mb-2 flex items-center justify-between gap-2">
              <h4 className="text-[10px] font-semibold tracking-wider text-secondary uppercase">
                Especialidades das Aptidões
              </h4>
              <span className="rounded border border-outline-variant/35 bg-surface-container/60 px-1.5 py-0.5 text-[10px] font-semibold text-on-surface-variant">
                {totalSelectedSpecs} de {MAX_CREATION_SPECIALTIES}
              </span>
            </div>
            <ul className="space-y-2">
              {chosenSpecialtyItems.length === 0 ? (
                <li className="text-xs text-on-surface-variant">
                  Nenhuma especialidade definida na criação da ficha.
                </li>
              ) : (
                chosenSpecialtyItems.map((entry) => (
                  <li
                    key={entry.key}
                    className="flex min-w-0 items-center justify-between gap-2 border-b border-outline-variant/15 pb-1.5 text-xs last:border-b-0 last:pb-0"
                  >
                    <span className="min-w-0 truncate text-on-surface-variant" title={entry.label}>
                      {entry.label}
                    </span>
                    <span className="max-w-[58%] truncate text-right text-[11px] text-secondary" title={entry.specs.join(', ')}>
                      {entry.specs.join(' · ')}
                    </span>
                  </li>
                ))
              )}
            </ul>
          </div>
        </SectionCard>
      </div>
    </div>
  )
}

const VIRTUE_HINTS: Record<string, string> = {
  humanidade: 'O quanto o personagem ainda se reconhece como humano.',
  consciencia: 'Julgamento moral e o peso da culpa.',
  autocontrole: 'Contenção dos impulsos e da Fera.',
  coragem: 'Firmeza diante do medo e do perigo.',
  nobreza: 'A honra e o peso do juramento.',
  esperteza: 'Astúcia para contornar o pacto.',
}

function ScoreRow({
  label,
  hint,
  value,
  max,
  tone,
  lockedTooltip,
}: {
  label: string
  hint: string
  value: number
  max: number
  tone?: 'blood' | 'gold'
  lockedTooltip?: string
}) {
  return (
    <li
      className="flex items-center justify-between gap-3 border-b border-outline-variant/15 pb-2.5 last:border-b-0 last:pb-0"
      title={lockedTooltip}
    >
      <div className="min-w-0">
        <div className="flex items-center gap-1.5">
          <p className="text-sm text-on-surface">{label}</p>
          {lockedTooltip ? (
            <span
              className="material-symbols-outlined text-[13px] text-text-muted/75"
              title={lockedTooltip}
              aria-hidden="true"
            >
              lock
            </span>
          ) : null}
        </div>
        <p className="text-[11px] leading-snug text-on-surface-variant">{hint}</p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <DotRating
          label={label}
          value={value}
          min={0}
          max={max}
          tone={tone}
          readOnly
        />
        <span className="w-12 text-right text-xs tabular-nums text-on-surface">
          {value} de {max}
        </span>
      </div>
    </li>
  )
}

function PathAndVirtues(
  props: Props & {
    virtueLabels?: readonly { key: string; label: string }[]
  },
) {
  const { stats } = useSheetStats(props)
  const resolvedClass = resolveCharacterClass(props.character)
  const classVirtueLabels = virtueLabelsForClass(resolvedClass)
  const virtues =
    props.virtueLabels ??
    SHEET_VIRTUES.map((v) => ({
      key: v.key,
      label:
        v.key === 'consciencia'
          ? classVirtueLabels.consciencia
          : v.key === 'autocontrole'
            ? classVirtueLabels.autocontrole
            : classVirtueLabels.coragem,
    }))
  const path = readSheetStat(stats, PATH_KEY, 0)

  return (
    <SectionCard
      title="Humanidade e Virtudes"
      headerRight={
        <span
          className="inline-flex items-center gap-1 rounded border border-outline-variant/40 bg-surface-container/60 px-2 py-0.5 text-[10px] font-medium text-on-surface-variant"
          title={NARRATOR_LOCK_TOOLTIP}
        >
          <span className="material-symbols-outlined text-[12px]" aria-hidden="true">lock</span>
          Narrador em sessão
        </span>
      }
    >
      <ul>
        <ScoreRow
          label="Humanidade"
          hint={VIRTUE_HINTS.humanidade}
          value={path}
          max={10}
          tone="blood"
          lockedTooltip={NARRATOR_LOCK_TOOLTIP}
        />
      </ul>
      <ul className="space-y-2.5 border-t border-outline-variant/25 pt-2.5">
        {virtues.map((v) => (
          <ScoreRow
            key={v.key}
            label={v.label}
            hint={VIRTUE_HINTS[v.key] ?? ''}
            value={readSheetStat(stats, v.key, 0)}
            max={5}
            tone="gold"
            lockedTooltip={NARRATOR_LOCK_TOOLTIP}
          />
        ))}
      </ul>
    </SectionCard>
  )
}

function BackgroundsAndResources(props: Props) {
  const { compendium } = useCompendium()
  const { stats } = useSheetStats(props)
  const totalPoints = ANTECEDENT_GROUPS.reduce(
    (sum, g) => sum + g.items.reduce((acc, item) => acc + readSheetStat(stats, item.key, 0), 0),
    0,
  )
  const craftFamilyByKey = useMemo(() => {
    const map: Record<string, string | null | undefined> = {}
    for (const c of compendium.crafts) {
      if (c.itemKey) map[c.itemKey] = c.groupName
      map[c.id] = c.groupName
    }
    return map
  }, [compendium.crafts])
  const primaryCraftFamily = resolvePrimaryCraftFamily(props.character.identity, craftFamilyByKey)
  const craftIncome = craftIncomeTierForFamily(primaryCraftFamily)
  const [expanded, setExpanded] = useState(totalPoints > 0 || Boolean(craftIncome))

  return (
    <section className="mesa-panel flex min-w-0 flex-col overflow-hidden p-4 sm:p-5">
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded((v) => !v)}
        className="flex w-full items-center justify-between gap-3 text-left"
      >
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-label-sm text-xs text-secondary uppercase">Antecedentes</h3>
          <span className={totalPoints > 0 ? 'badge-gold' : 'badge-neutral'}>
            {totalPoints > 0 ? `${totalPoints} pts` : 'Zerado'}
          </span>
          <span
            className="inline-flex items-center gap-1 rounded border border-outline-variant/40 bg-surface-container/60 px-2 py-0.5 text-[10px] font-medium text-on-surface-variant"
            title={NARRATOR_LOCK_TOOLTIP}
          >
            <span className="material-symbols-outlined text-[12px]" aria-hidden="true">lock</span>
            Travado
          </span>
          {craftIncome ? (
            <span className="rounded border border-secondary/45 bg-secondary/10 px-2 py-0.5 text-[10px] font-semibold text-secondary">
              Renda de Ofício: {craftIncome.label}
            </span>
          ) : null}
        </div>
        <span className="inline-flex items-center gap-1 text-[11px] text-text-muted">
          <span>{expanded ? 'Recolher' : 'Expandir'}</span>
          <span className="material-symbols-outlined text-base" aria-hidden="true">
            {expanded ? 'expand_less' : 'expand_more'}
          </span>
        </span>
      </button>
      {expanded ? (
        <div className="mt-3.5 space-y-3">
          <p className="text-[11px] text-on-surface-variant">
            Vínculos, recursos e influência na crônica — alterado apenas pelo Narrador durante a sessão.
          </p>
          {craftIncome ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-secondary/35 bg-secondary/8 px-3.5 py-2.5 text-xs">
              <div>
                <p className="text-[10px] font-semibold tracking-wider text-secondary uppercase">
                  Renda de Ofício — entre sessões
                </p>
                <p className="mt-0.5 text-on-surface">
                  <strong>{craftIncome.label}</strong> · Ofício Principal: {craftIncome.family}
                </p>
              </div>
              <span className="text-[11px] text-on-surface-variant">
                Desconto de 15% em serviços e insumos compatíveis no Mercado
              </span>
            </div>
          ) : null}
          <div className="grid gap-3 md:grid-cols-3">
            {ANTECEDENT_GROUPS.map((group) => (
              <div key={group.title} className="min-w-0 rounded-md border border-border-subtle bg-bg-inset/60 p-3.5">
                <h4 className="mb-2.5 border-b border-border-subtle pb-1.5 text-[10px] font-semibold tracking-wider text-secondary uppercase">
                  {group.title}
                </h4>
                <ul className="space-y-2.5">
                  {group.items.map((item) => (
                    <ScoreRow
                      key={item.key}
                      label={item.label}
                      hint={item.hint}
                      value={readSheetStat(stats, item.key, 0)}
                      max={5}
                      lockedTooltip={NARRATOR_LOCK_TOOLTIP}
                    />
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </section>
  )
}

function Patrimony(props: Props) {
  const { saving } = useSheetStats(props)
  const currentNote = props.character.identity?.backgroundsNote?.trim() ?? ''
  const [noteDraft, setNoteDraft] = useState(currentNote)
  const [editingNote, setEditingNote] = useState(false)
  const [expanded, setExpanded] = useState(currentNote.length > 0)

  return (
    <section className="mesa-panel flex h-full min-w-0 flex-col overflow-hidden p-4 sm:p-5">
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded((v) => !v)}
        className="flex w-full items-center justify-between gap-3 text-left"
      >
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-label-sm text-xs text-secondary uppercase">Patrimônio</h3>
          {!currentNote ? <span className="badge-neutral">Sem registro</span> : null}
        </div>
        <span className="inline-flex items-center gap-1 text-[11px] text-text-muted">
          <span>{expanded ? 'Recolher' : 'Expandir'}</span>
          <span className="material-symbols-outlined text-base" aria-hidden="true">
            {expanded ? 'expand_less' : 'expand_more'}
          </span>
        </span>
      </button>
      {expanded ? (
        <div className="mt-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] text-on-surface-variant">Posses, propriedades, oficinas, acordos e favores.</p>
            {props.onPatchIdentity && !editingNote ? (
              <button
                type="button"
                className="btn-ghost shrink-0 py-1 text-[11px]"
                onClick={() => {
                  setNoteDraft(props.character.identity?.backgroundsNote ?? '')
                  setEditingNote(true)
                }}
              >
                <span className="material-symbols-outlined text-xs text-accent-gold" aria-hidden="true">edit</span>
                Editar registro
              </button>
            ) : null}
          </div>
          {editingNote ? (
            <div className="space-y-2">
              <textarea
                className="input-feudal min-h-20 w-full text-xs normal-case"
                value={noteDraft}
                onChange={(e) => setNoteDraft(e.target.value)}
                placeholder="Ex.: Oficina de ferraria no burgo sul · Favor a cobrar de Lorde Vencel · Montaria baia…"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  className="btn-primary"
                  disabled={saving}
                  onClick={async () => {
                    await props.onPatchIdentity?.({ backgroundsNote: noteDraft.trim() || null })
                    setEditingNote(false)
                  }}
                >
                  Salvar
                </button>
                <button type="button" className="btn-secondary" onClick={() => setEditingNote(false)}>
                  Cancelar
                </button>
              </div>
            </div>
          ) : (
            <p className="text-sm text-on-surface">
              {currentNote || 'Nenhuma posse ou vínculo detalhado ainda.'}
            </p>
          )}
        </div>
      ) : null}
    </section>
  )
}

function LoreSection(props: Props) {
  const { saving } = useSheetStats(props)
  const currentSummary = props.character.identity?.loreSummary?.trim() ?? ''
  const currentLore = props.character.identity?.lore?.trim() ?? ''
  const [summaryDraft, setSummaryDraft] = useState(currentSummary)
  const [loreDraft, setLoreDraft] = useState(currentLore)
  const [editingLore, setEditingLore] = useState(false)
  const [expanded, setExpanded] = useState(currentSummary.length > 0 || currentLore.length > 0)

  const summaryLines = countVisualLines(summaryDraft, LORE_SUMMARY_LIMIT.charsPerLine)
  const loreLines = countVisualLines(loreDraft, LORE_FULL_LIMIT.charsPerLine)
  const loreChanged = loreDraft.trim() !== currentLore
  const loreOverLimit = exceedsLineOrCharLimit(loreDraft, LORE_FULL_LIMIT)
  const cannotSaveOverLimitLore = loreChanged && loreOverLimit

  return (
    <section className="mesa-panel flex min-w-0 flex-col overflow-hidden p-4 sm:p-5">
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded((v) => !v)}
        className="flex w-full items-center justify-between gap-3 text-left"
      >
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-label-sm text-xs text-secondary uppercase">Lore e História</h3>
          {!currentSummary && !currentLore ? <span className="badge-neutral">Sem registro</span> : null}
        </div>
        <span className="inline-flex items-center gap-1 text-[11px] text-text-muted">
          <span>{expanded ? 'Recolher' : 'Expandir'}</span>
          <span className="material-symbols-outlined text-base" aria-hidden="true">
            {expanded ? 'expand_less' : 'expand_more'}
          </span>
        </span>
      </button>
      {expanded ? (
        <div className="mt-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] text-on-surface-variant">
              Resumo exibido na ficha A4 (até 3 linhas) e história completa em até 1 folha A4.
            </p>
            {props.onPatchIdentity && !editingLore ? (
              <button
                type="button"
                className="btn-ghost shrink-0 py-1 text-[11px]"
                onClick={() => {
                  setSummaryDraft(props.character.identity?.loreSummary ?? '')
                  setLoreDraft(props.character.identity?.lore ?? '')
                  setEditingLore(true)
                }}
              >
                <span className="material-symbols-outlined text-xs text-accent-gold" aria-hidden="true">edit</span>
                Editar história
              </button>
            ) : null}
          </div>
          {editingLore ? (
            <div className="space-y-3">
              <label className="block space-y-1">
                <span className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="font-semibold uppercase tracking-wider text-secondary">
                    Resumo da história (ficha A4)
                  </span>
                  <span className="font-mono text-on-surface-variant">
                    {summaryLines} / {MAX_LORE_SUMMARY_LINES} linhas · {summaryDraft.length} / {MAX_LORE_SUMMARY_CHARS} caracteres
                  </span>
                </span>
                <textarea
                  className="input-feudal min-h-16 w-full text-xs normal-case"
                  rows={3}
                  maxLength={MAX_LORE_SUMMARY_CHARS}
                  value={summaryDraft}
                  onChange={(e) =>
                    setSummaryDraft(enforceLineAndCharLimit(e.target.value, LORE_SUMMARY_LIMIT))
                  }
                  placeholder="Resumo curto para o campo Passado da Folha 2 (até 3 linhas / 150 caracteres)…"
                />
              </label>

              <label className="block space-y-1">
                <span className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="font-semibold uppercase tracking-wider text-secondary">
                    Lore completa (até 1 folha A4)
                  </span>
                  <span
                    className={`font-mono ${loreOverLimit ? 'font-semibold text-warning' : 'text-on-surface-variant'}`}
                  >
                    {loreLines} / {MAX_LORE_LINES} linhas · {loreDraft.length} / {MAX_LORE_CHARS} caracteres
                  </span>
                </span>
                <textarea
                  className={`input-feudal min-h-28 w-full text-xs normal-case ${loreOverLimit ? 'border-warning/70' : ''}`}
                  value={loreDraft}
                  onChange={(e) => {
                    const nextVal = e.target.value
                    if (
                      loreOverLimit &&
                      nextVal.length < loreDraft.length &&
                      countVisualLines(nextVal, LORE_FULL_LIMIT.charsPerLine) <=
                        Math.max(
                          LORE_FULL_LIMIT.maxLines,
                          countVisualLines(loreDraft, LORE_FULL_LIMIT.charsPerLine),
                        )
                    ) {
                      setLoreDraft(nextVal)
                      return
                    }
                    if (loreOverLimit) {
                      return
                    }
                    setLoreDraft(enforceLineAndCharLimit(nextVal, LORE_FULL_LIMIT))
                  }}
                  placeholder="Descreva a origem, juramentos e acontecimentos marcantes do personagem…"
                />
              </label>

              {loreOverLimit ? (
                <p role="alert" className="rounded border border-warning/45 bg-warning/10 px-3 py-2 text-[11px] text-warning">
                  Esta lore legada ultrapassa o limite atual de {MAX_LORE_LINES} linhas / {MAX_LORE_CHARS} caracteres.
                  O texto original foi preservado; reduza-o abaixo do limite se quiser salvar alterações na lore completa (você ainda pode salvar apenas o resumo).
                </p>
              ) : null}

              <div className="flex flex-wrap items-center justify-end gap-2">
                <button type="button" className="btn-secondary" onClick={() => setEditingLore(false)}>
                  Cancelar
                </button>
                <button
                  type="button"
                  className="btn-primary"
                  disabled={saving || cannotSaveOverLimitLore}
                  onClick={async () => {
                    const patch: ExtendedIdentityPatch = {
                      loreSummary: summaryDraft.trim() || null,
                    }
                    if (!loreOverLimit || loreDraft.trim() === '') {
                      patch.lore = loreDraft.trim() || null
                    }
                    await props.onPatchIdentity?.(patch)
                    setEditingLore(false)
                  }}
                >
                  Salvar
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {currentSummary ? (
                <div className="rounded border border-secondary/30 bg-bg-inset/60 p-3">
                  <p className="text-[10px] font-semibold tracking-wider text-secondary uppercase">
                    Resumo da história (ficha A4)
                  </p>
                  <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-on-surface">
                    {currentSummary}
                  </p>
                </div>
              ) : null}
              <div>
                {currentSummary && currentLore ? (
                  <p className="mb-1 text-[10px] font-semibold tracking-wider text-text-muted uppercase">
                    Lore completa
                  </p>
                ) : null}
                <p className="whitespace-pre-line text-sm leading-relaxed text-on-surface">
                  {currentLore || (!currentSummary ? 'Nenhuma história pessoal registrada ainda.' : '')}
                </p>
              </div>
            </div>
          )}
        </div>
      ) : null}
    </section>
  )
}

function formatSkillAttr(
  skill: CreatedSkill,
  options: { showMana: boolean; showBlood: boolean; manaLabel: string },
) {
  const mod = skill.attributeMod >= 0 ? `+${skill.attributeMod}` : `${skill.attributeMod}`
  const mana =
    options.showMana && (skill.manaCost ?? 0) > 0
      ? ` · ${options.manaLabel.toLowerCase()} ${skill.manaCost}`
      : ''
  const blood = options.showBlood && (skill.bloodCost ?? 0) > 0 ? ` · sangue ${skill.bloodCost}` : ''
  const prereq = skill.prerequisiteKey ? ` · req. ${skill.prerequisiteKey}` : ''
  return `${skill.attribute} ${mod}${mana}${blood}${prereq}`
}

function CreatedSkillsSection({ character }: Props) {
  const skills = character.createdSkills ?? []
  const resolvedClass = resolveCharacterClass(character)
  const resources = resolveResourceProfile(
    character.species,
    resolvedClass,
    character.subclass,
    character.secondarySubclass,
  )

  return (
    <SectionCard title="Habilidades">
      {skills.length === 0 ? (
        <p className="text-sm text-on-surface-variant">
          Nenhuma habilidade — escolha modelos ou crie novas no menu Habilidades.
        </p>
      ) : (
        <ul className="space-y-2">
          {skills.map((s) => (
            <li
              key={s.id}
              className="space-y-1 rounded border border-outline-variant/30 bg-surface-container-lowest/40 px-3 py-2"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-serif text-sm text-on-surface">{s.name}</span>
                <div className="flex flex-wrap items-center gap-2">
                  {(s.maxCharges ?? 0) > 0 ? (
                    <span className="rounded border border-secondary/45 bg-secondary/10 px-1.5 py-0.5 text-[10px] font-semibold text-secondary">
                      {s.resourceName || 'Cargas'} — {s.currentCharges ?? 0} de {s.maxCharges}
                    </span>
                  ) : null}
                  <span className="text-xs tracking-wide text-secondary uppercase">
                    {formatSkillAttr(s, {
                      showMana: resources.showMana,
                      showBlood: resources.showBlood,
                      manaLabel: resources.manaLabel,
                    })}
                  </span>
                </div>
              </div>
              {s.description ? (
                <p className="text-xs text-on-surface-variant">{s.description}</p>
              ) : null}
              {s.howItWorks ? (
                <p className="text-xs text-on-surface">{s.howItWorks}</p>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </SectionCard>
  )
}

function SubclassProgressSection({ character, onSelectSubclass, saving }: Props) {
  const { compendium } = useCompendium()
  const sub1Level = compendium.rules.subclassLevel ?? SUBCLASS_CHOICE_LEVEL
  const sub2Level = compendium.rules.secondarySubclassLevel ?? SECOND_SUBCLASS_CHOICE_LEVEL
  const characterClass = resolveCharacterClass(character)
  const canChoosePrimary = character.level >= sub1Level
  const canChooseSecondary = character.level >= sub2Level
  const hasPendingChoice =
    (canChoosePrimary && !character.subclass) || (canChooseSecondary && !character.secondarySubclass)
  const [pickerOpen, setPickerOpen] = useState(hasPendingChoice)

  const sheetAttributes = useMemo(() => {
    const out: Record<string, number> = {}
    for (const key of ATTRIBUTE_KEYS) {
      const val = character.balanceStats?.[key]
      if (typeof val === 'number' && Number.isFinite(val) && val > 0) out[key] = Math.floor(val)
    }
    return out
  }, [character.balanceStats])
  const faith = character.identity?.faith?.trim() || null

  const { data: catalogSubclasses = [] } = useQuery({
    queryKey: ['catalog-subclasses', characterClass, faith ?? '', character.level, JSON.stringify(sheetAttributes)],
    queryFn: () =>
      api.getCatalogSubclasses(characterClass!, {
        faith,
        level: character.level,
        attributes: sheetAttributes,
      }),
    enabled: Boolean(characterClass) && canChoosePrimary,
  })

  if (!canChoosePrimary || !characterClass) return null

  const chosenCards = [
    character.subclass
      ? { slotLabel: `Subclasse I · nível ${sub1Level}+`, name: character.subclass }
      : null,
    character.secondarySubclass
      ? { slotLabel: `Subclasse II · nível ${sub2Level}+`, name: character.secondarySubclass }
      : null,
  ].filter((entry): entry is { slotLabel: string; name: string } => Boolean(entry))

  const showSelector = Boolean(onSelectSubclass) && (hasPendingChoice || pickerOpen)

  return (
    <SectionCard title={`Subclasses · ${characterClass}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-on-surface-variant">
          {hasPendingChoice
            ? 'Escolha direcionada pelos atributos investidos e pela religião da ficha.'
            : 'Subclasses ativas da ficha — consulte o foco, marco narrativo e habilidades.'}
        </p>
        {onSelectSubclass && !hasPendingChoice ? (
          <button
            type="button"
            className="btn-secondary px-3 py-1.5 text-xs"
            onClick={() => setPickerOpen((v) => !v)}
          >
            {pickerOpen ? 'Ocultar seletor' : 'Alterar subclasse'}
          </button>
        ) : null}
      </div>

      {chosenCards.length > 0 ? (
        <div className="grid gap-3 md:grid-cols-2">
          {chosenCards.map((entry) => {
            const meta = catalogSubclasses.find((item) => item.name === entry.name)
            return (
              <div
                key={entry.slotLabel}
                className="rounded-lg border border-accent-primary/40 bg-accent-primary/8 p-3.5 text-xs"
              >
                <p className="text-[10px] font-semibold tracking-wider text-secondary uppercase">{entry.slotLabel}</p>
                <p className="mt-0.5 font-serif text-base text-on-surface">{entry.name}</p>
                {meta?.focusAttributeLabels.length ? (
                  <p className="mt-1 text-on-surface-variant">
                    <strong className="text-secondary">Foco:</strong> {meta.focusAttributeLabels.join(' · ')}
                  </p>
                ) : null}
                {meta?.marco ? (
                  <p className="mt-1 text-on-surface-variant">
                    <strong className="text-secondary">Marco:</strong> {meta.marco}
                  </p>
                ) : null}
                {meta?.specialization ? (
                  <p className="mt-1 text-on-surface-variant">
                    <strong className="text-secondary">Especialização:</strong> {meta.specialization}
                  </p>
                ) : null}
                {meta?.skills ? (
                  <p className="mt-1 text-on-surface-variant">
                    <strong className="text-secondary">Habilidades:</strong> {meta.skills}
                  </p>
                ) : null}
              </div>
            )
          })}
        </div>
      ) : null}

      {showSelector && onSelectSubclass ? (
        <SubclassSelectorPanel
          character={character}
          characterClass={characterClass}
          sub1Level={sub1Level}
          sub2Level={sub2Level}
          selectedPrimary={character.subclass ?? null}
          selectedSecondary={character.secondarySubclass ?? null}
          busy={saving}
          onSelect={async (slot, subclassName) => {
            await onSelectSubclass(slot, subclassName)
            if (slot === 'primary' && (!canChooseSecondary || character.secondarySubclass)) {
              setPickerOpen(false)
            }
            if (slot === 'secondary') {
              setPickerOpen(false)
            }
          }}
        />
      ) : null}
    </SectionCard>
  )
}

function MortalSheet(props: Props) {
  return (
    <div className="space-y-4">
      <SectionCard title="Identidade e vínculos">
        <IdentityGrid {...props} />
      </SectionCard>
      <SubclassProgressSection {...props} />
      <AttributesAndAbilities {...props} />
      <CreatedSkillsSection {...props} />
      <div className="mesa-paineis-independentes grid gap-4 lg:grid-cols-2">
        <PathAndVirtues {...props} />
        <Patrimony {...props} />
      </div>
      <LoreSection {...props} />
      <BackgroundsAndResources {...props} />
    </div>
  )
}

function VampireSheet(props: Props) {
  return (
    <div className="space-y-4">
      <SectionCard title="Identidade e linhagem">
        <IdentityGrid {...props} />
      </SectionCard>
      <SubclassProgressSection {...props} />
      <AttributesAndAbilities {...props} />
      <CreatedSkillsSection {...props} />
      <div className="mesa-paineis-independentes grid gap-4 lg:grid-cols-2">
        <PathAndVirtues {...props} />
        <Patrimony {...props} />
      </div>
      <LoreSection {...props} />
      <BackgroundsAndResources {...props} />
    </div>
  )
}

function OtherSpeciesSheet(props: Props) {
  const { character } = props
  const resolvedClass = resolveCharacterClass(character)
  const isFae = resolveResourceProfile(
    character.species,
    resolvedClass,
    character.subclass,
    character.secondarySubclass,
  ).showDreamEssence

  return (
    <div className="space-y-4">
      <SectionCard title="Identidade e linhagem">
        <IdentityGrid {...props} />
      </SectionCard>
      <SubclassProgressSection {...props} />
      <AttributesAndAbilities {...props} />
      <CreatedSkillsSection {...props} />
      <div className="mesa-paineis-independentes grid gap-4 lg:grid-cols-2">
        <PathAndVirtues
          {...props}
          virtueLabels={
            isFae
              ? [
                  { key: 'nobreza', label: 'Nobreza' },
                  { key: 'coragem', label: 'Coragem' },
                  { key: 'esperteza', label: 'Esperteza' },
                ]
              : SHEET_VIRTUES
          }
        />
        <Patrimony {...props} />
      </div>
      <LoreSection {...props} />
      <BackgroundsAndResources {...props} />
    </div>
  )
}

const SHEETS: Record<SheetKind, (props: Props) => ReactNode> = {
  mortal: MortalSheet,
  vampire: VampireSheet,
  other: OtherSpeciesSheet,
}

export function CharacterSheetPanel(props: Props) {
  const kind = resolveSheetKind(props.character.species)
  const Sheet = SHEETS[kind]
  return <Sheet {...props} />
}
