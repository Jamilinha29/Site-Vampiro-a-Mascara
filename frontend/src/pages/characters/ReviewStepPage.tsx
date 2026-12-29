import { useMemo, type ReactNode } from 'react'
import { DotRating } from '../../components/domain/DotRating'
import { useCompendium } from '../../hooks/useCompendium'
import {
  initialVirtuesForClass,
  MAX_INITIAL_ATTRIBUTE,
  OTHER_SPECIES_OPTIONS,
} from '../../lib/characterOptions'
import { formatSpeciesDisplay, resolveResourceProfile } from '../../lib/characterSheetKind'
import { normalizeKeySlug } from '../../lib/compendiumWorkbookParser'
import {
  computeCaBaseFromRoll,
  computeInitiativeSpec,
  computeMaxHp,
  computeMaxMana,
  craftIncomeTierForFamily,
  foldLookup,
  getManaAttributeForClass,
  getOfficialClassProfile,
  initialToolForCraft,
  isCaitiffLineageCondition,
  OFFICIAL_ATTRIBUTE_LABELS,
  resolveCanonicalCraftFamily,
  virtueLabelsForClass,
} from '../../lib/rpgRulesEngine'
import {
  ABILITY_GROUPS,
  ATTRIBUTE_GROUPS,
  useCharacterWizardStore,
} from '../../stores/characterWizardStore'
import { CharacterWizardLayout } from './CharacterWizardLayout'

const SPECIES_LABELS: Record<string, string> = {
  vampiro: 'Vampiros',
  mortal: 'Caçadores',
  outros: 'Outras espécies',
}

function bondLabelForSpecies(species: string | null): string {
  if (species === 'mortal') return 'Juramento e Alvo da Caçada'
  if (species === 'outros') return 'Pacto ou Código de Origem'
  return 'Vínculo com o Criador — Sire'
}

function normalizeGroupTitle(raw: string | null | undefined): string | null {
  const s = (raw ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
  if (s.startsWith('talent')) return 'Talentos'
  if (s.startsWith('peric')) return 'Perícias'
  if (s.startsWith('conhec')) return 'Conhecimentos'
  return null
}

export default function ReviewStepPage() {
  const { compendium } = useCompendium()
  const store = useCharacterWizardStore()

  const virtues = useMemo(() => initialVirtuesForClass(store.characterClass), [store.characterClass])
  const virtueLabels = useMemo(() => virtueLabelsForClass(store.characterClass), [store.characterClass])
  const humanity = store.species === 'vampiro' ? 0 : 10

  const otherLabel = OTHER_SPECIES_OPTIONS.find((o) => o.id === store.otherSpeciesKind)?.label
  const speciesResolved =
    store.species === 'vampiro'
      ? 'Vampiro'
      : store.species === 'mortal'
        ? 'Mortal'
        : otherLabel
          ? `Outras espécies · ${otherLabel}${store.otherSpeciesType ? ` · ${store.otherSpeciesType}` : ''}`
          : 'Outras espécies'
  const resources = resolveResourceProfile(speciesResolved, store.characterClass)
  const startingXp = compendium.rules.startingXp ?? 0

  const abilityLabelMap = useMemo(() => {
    const map = new Map<string, string>()
    for (const g of ABILITY_GROUPS) {
      for (const it of g.items) map.set(it.key, it.label)
    }
    for (const row of compendium.aptitudes ?? []) {
      const k = row.itemKey || normalizeKeySlug(row.name)
      if (k) map.set(k, row.name)
    }
    for (const row of compendium.abilities) {
      if (row.itemKey) map.set(row.itemKey, row.name)
    }
    return map
  }, [compendium.aptitudes, compendium.abilities])

  const activeAbilitiesByGroup = useMemo(() => {
    const groups: Record<string, Array<{ key: string; label: string; value: number; specs: string[] }>> = {
      Talentos: [],
      Perícias: [],
      Conhecimentos: [],
    }
    const knownGroupForKey = new Map<string, string>()
    for (const g of ABILITY_GROUPS) {
      for (const it of g.items) knownGroupForKey.set(it.key, g.category)
    }
    for (const row of compendium.aptitudes ?? []) {
      const k = row.itemKey || normalizeKeySlug(row.name)
      const grp = normalizeGroupTitle(row.groupName)
      if (k && grp) knownGroupForKey.set(k, grp)
    }
    for (const row of compendium.abilities) {
      const grp = normalizeGroupTitle(row.groupName)
      if (row.itemKey && grp) {
        knownGroupForKey.set(row.itemKey, grp)
      }
    }
    for (const [key, val] of Object.entries(store.abilities)) {
      if (!val || val <= 0) continue
      const grp = knownGroupForKey.get(key) ?? 'Perícias'
      if (!groups[grp]) groups[grp] = []
      groups[grp].push({
        key,
        label: abilityLabelMap.get(key) ?? key,
        value: val,
        specs: store.specialties[key] ?? [],
      })
    }
    return groups
  }, [store.abilities, store.specialties, abilityLabelMap, compendium.aptitudes, compendium.abilities])

  const maskRows = [
    { label: 'Natureza', value: store.archetype },
    { label: 'Comportamento', value: store.demeanor },
    { label: 'Conceito', value: store.concept },
    { label: 'Objetivo', value: store.ambition },
    { label: 'Fraqueza pessoal', value: store.secretWeakness },
    { label: bondLabelForSpecies(store.species), value: store.sireRelation },
  ].filter((row) => Boolean(row.value?.trim()))

  const devotionRows = [
    { label: 'Orientação da fé', value: faithOrientationLabel(store.faithOrientation) },
    { label: 'Caminho', value: faithPathLabel(store.faithPath) },
    { label: 'Catedral', value: store.cathedralName },
    ...(store.species === 'vampiro'
      ? [
          { label: 'Estágio vampírico', value: store.vampireStage },
          {
            label: 'Natureza especial',
            value: store.lineageCondition && store.lineageCondition !== 'Nenhuma' ? store.lineageCondition : null,
          },
          { label: 'Bloodline', value: store.bloodlineName },
        ]
      : []),
    { label: 'Condição social', value: store.socialRank },
    { label: 'Classe', value: store.characterClass },
    {
      label: 'Ofícios escolhidos',
      value: store.craftFamilies.length > 0 ? store.craftFamilies.join(' · ') : null,
    },
    {
      label: 'Especializações de ofício — até 2',
      value:
        store.craftSpecializations.length > 0
          ? store.craftSpecializations
              .map((s) => `${s.craftName} · ${s.oficioOrigemId}${s.competenceKey ? ` · +1 ${s.competenceKey}` : ''}`)
              .join(' · ')
          : store.craftName,
    },
    { label: 'Idioma adicional', value: store.extraLanguage },
    { label: 'Apelido ou alcunha', value: store.title },
    { label: 'Origem', value: store.origin },
    { label: 'Resumo da história', value: store.loreSummary.trim() || null },
    { label: 'Lore completa', value: store.lore.trim() || null },
  ].filter((row) => Boolean(row.value?.trim()))

  const classProfile = getOfficialClassProfile(store.characterClass)
  const hpRollVal = store.hpRoll ?? store.hpValue
  const manaRollVal = store.manaRoll ?? store.manaValue
  const caRollVal = store.caBaseRoll ?? store.caValue
  const caBaseCalculated = caRollVal != null ? computeCaBaseFromRoll(caRollVal) : null
  const vigorMod = Math.max(0, Math.floor(store.attributes.vigor ?? 0))
  const manaAttrKey = getManaAttributeForClass(store.characterClass)
  const manaAttrLabel = OFFICIAL_ATTRIBUTE_LABELS[manaAttrKey]
  const manaAttrMod = Math.max(0, Math.floor(store.attributes[manaAttrKey] ?? 0))
  const finalHp = hpRollVal != null ? computeMaxHp(hpRollVal, store.attributes) : null
  const finalMana = resources.showMana && manaRollVal != null ? computeMaxMana(manaRollVal, store.characterClass, store.attributes) : null
  const hpDieLabel = classProfile?.hpDie ?? store.hpDie
  const manaDieLabel = classProfile?.manaDie ?? store.manaDie
  const caDieLabel = classProfile?.caDie ?? store.caDie
  const initiativeMode = compendium.rules.initiativeRule ?? 'by_class'
  const initSpec = computeInitiativeSpec({
    mode: initiativeMode,
    characterClass: store.characterClass,
    attributes: store.attributes,
  })
  const primarySpec = store.craftSpecializations[0] ?? null
  const primaryFamily =
    resolveCanonicalCraftFamily(primarySpec?.oficioOrigemId) ??
    resolveCanonicalCraftFamily(store.craftFamilies[0]) ??
    null
  const starterTool = primaryFamily
    ? initialToolForCraft({
        family: primaryFamily,
        craftKey: primarySpec?.craftKey ?? store.craftKey,
        craftName: primarySpec?.craftName ?? store.craftName,
      })
    : null
  const craftIncome = craftIncomeTierForFamily(primaryFamily)
  const weaponOrigin =
    store.species === 'vampiro'
      ? store.clanName
      : store.hunterOrderName || store.playableFactionName || store.clanName || store.otherSpeciesType
  const clanWeaponLink =
    weaponOrigin?.trim() &&
    !(store.species === 'vampiro' && (
      foldLookup(store.clanName) === 'caitiff' || isCaitiffLineageCondition(store.lineageCondition)
    ))
      ? (compendium.rules.clanWeaponLinks ?? []).find(
          (link) =>
            link.active &&
            (foldLookup(link.clanKey) === foldLookup(weaponOrigin) ||
              foldLookup(link.clanName) === foldLookup(weaponOrigin)),
        ) ?? null
      : null

  const reserveRows = [
    {
      label: 'HP',
      value:
        finalHp != null && hpRollVal != null
          ? `${finalHp} — ${hpRollVal} + ${vigorMod} Vigor · ${hpDieLabel}`
          : null,
    },
    ...(resources.showMana
      ? [
          {
            label: resources.manaLabel,
            value:
              finalMana != null && manaRollVal != null
                ? `${finalMana} — ${manaRollVal} + ${manaAttrMod} ${manaAttrLabel} · ${manaDieLabel}`
                : null,
          },
        ]
      : []),
    ...(resources.showBlood ? [{ label: 'Pontos de Sangue', value: '10 de 10' }] : []),
    ...(resources.showWill
      ? [
          {
            label: 'Força de Vontade',
            value: `${virtues.courage} de ${Math.max(5, virtues.courage || 5)}`,
          },
        ]
      : []),
    ...(resources.showDreamEssence ? [{ label: 'Essência dos Sonhos', value: '10 de 10' }] : []),
    {
      label: 'CA Base',
      value:
        caBaseCalculated != null && caRollVal != null
          ? `${caBaseCalculated} — metade inteira do dado ${caRollVal}${caDieLabel ? ` · ${caDieLabel}` : ''}`
          : null,
    },
    {
      label: `Iniciativa — ${initiativeMode === 'uniform' ? 'Regra Única' : 'Por Classe'}`,
      value: `${initSpec.formula} · mod +${initSpec.modifier}`,
    },
    ...(starterTool
      ? [{ label: 'Ferramenta inicial — Comum', value: starterTool.name }]
      : []),
    ...(clanWeaponLink
      ? [
          {
            label: `Arma representativa (${clanWeaponLink.clanName})`,
            value: `${clanWeaponLink.weaponName}${clanWeaponLink.weaponRarity ? ` · ${clanWeaponLink.weaponRarity}` : ''}${clanWeaponLink.handsText ? ` · ${clanWeaponLink.handsText}` : ''} · entregue no Inventário sem equipar`,
          },
        ]
      : []),
    ...(craftIncome
      ? [{ label: 'Renda de ofício', value: `${craftIncome.label} — ${craftIncome.family}` }]
      : []),
  ].filter((row) => Boolean(row.value?.trim()))

  return (
    <CharacterWizardLayout>
      <div className="mb-6 flex flex-col gap-4 rounded-lg border border-border-subtle bg-bg-inset/70 p-5 sm:flex-row sm:items-center">
        <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-lg border border-border-subtle bg-surface">
          <span className="material-symbols-outlined text-4xl text-secondary" aria-hidden="true">person</span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-serif text-2xl text-on-surface md:text-3xl">
              {store.name.trim() || 'Personagem sem nome'}
            </h2>
            <span className="badge-gold">
              Nível {compendium.rules.allowLevelZero !== false ? (store.startLevel ?? 0) : 1}
            </span>
          </div>
          <p className="mt-1 text-sm text-on-surface-variant">
            {formatSpeciesDisplay(speciesResolved, otherLabel) || SPECIES_LABELS[store.species ?? ''] || 'Espécie indefinida'}
            {store.otherSpeciesType ? ` · ${store.otherSpeciesType}` : ''}
            {store.clanName ? ` · ${store.clanName}` : ''}
            {store.bloodlineName ? ` · ${store.bloodlineName}` : ''}
            {store.title ? ` · ${store.title}` : ''}
          </p>
          <p className="mt-1 text-xs text-on-surface-variant">
            {[
              store.socialRank ? `Condição: ${store.socialRank}` : null,
              store.characterClass ? `Classe: ${store.characterClass}` : null,
              store.craftName ? `Ofício: ${store.craftName}` : null,
              store.sire ? `Senhor e Sire: ${store.sire}` : null,
              store.concept ? `Conceito: ${store.concept}` : null,
            ]
              .filter(Boolean)
              .join(' · ') || 'Complete os dados nas etapas superiores.'}
          </p>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2 lg:items-stretch">
        <div className="flex h-full flex-col gap-5">
          <Panel title="Atributos em destaque">
            <div className="grid gap-3 xl:grid-cols-3 xl:items-stretch">
              {ATTRIBUTE_GROUPS.map((group) => (
                <div
                  key={group.category}
                  className="flex h-full min-w-0 flex-col rounded-lg border border-border-subtle bg-surface p-2.5"
                >
                  <p className="mb-2 border-b border-border-subtle pb-1 text-[10px] font-bold tracking-wider text-secondary uppercase">
                    {group.category}
                  </p>
                  <ul className="space-y-1.5">
                    {group.items.map((a) => (
                      <li key={a.key} className="flex min-w-0 items-center justify-between gap-2 text-xs">
                        <span className="min-w-0 truncate text-on-surface-variant" title={a.label}>
                          {a.label}
                        </span>
                        <DotRating
                          value={store.attributes[a.key] ?? 0}
                          min={0}
                          max={MAX_INITIAL_ATTRIBUTE}
                          readOnly
                          size="sm"
                          label={a.label}
                        />
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </Panel>

          <Panel title="Aptidões e especialidades">
            <div className="grid gap-4 sm:grid-cols-3">
              {(['Talentos', 'Perícias', 'Conhecimentos'] as const).map((cat) => {
                const list = activeAbilitiesByGroup[cat] ?? []
                return (
                  <div key={cat}>
                    <p className="mb-2 text-[10px] font-bold tracking-wider text-secondary uppercase">
                      {cat}
                    </p>
                    {list.length === 0 ? (
                      <p className="text-[11px] text-on-surface-variant">Nenhuma pontuada.</p>
                    ) : (
                      <ul className="space-y-2 text-xs">
                        {list.map((a) => (
                          <li key={a.key}>
                            <div className="flex justify-between gap-2">
                              <span>{a.label}</span>
                              <span className="text-secondary">{a.value}</span>
                            </div>
                            {a.specs.length > 0 ? (
                              <p className="text-[10px] text-secondary/90">
                                Especialidades: {a.specs.join(', ')}
                              </p>
                            ) : null}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )
              })}
            </div>
          </Panel>

          {store.createdSkills.length > 0 ? (
            <Panel title="Habilidades da ficha">
              <ul className="space-y-3">
                {store.createdSkills.map((skill) => (
                  <li key={skill.id} className="rounded border border-outline-variant/30 bg-surface-container-lowest/40 p-3">
                    <p className="font-serif text-sm text-on-surface">{skill.name}</p>
                    <p className="text-[10px] tracking-wide text-secondary uppercase">
                      {skill.die} · {skill.attribute}{' '}
                      {skill.attributeMod >= 0 ? `+${skill.attributeMod}` : skill.attributeMod}
                      {resources.showMana && skill.manaCost ? ` · ${skill.manaCost} ${resources.manaLabel}` : ''}
                      {resources.showBlood && skill.bloodCost ? ` · ${skill.bloodCost} Sangue` : ''}
                      {(skill.maxCharges ?? 0) > 0 && skill.resourceName
                        ? ` · ${skill.resourceName} — até ${skill.maxCharges}`
                        : ''}
                    </p>
                    {skill.description ? (
                      <p className="mt-1 text-xs text-on-surface-variant">{skill.description}</p>
                    ) : null}
                    {skill.howItWorks ? (
                      <p className="mt-1 text-xs text-on-surface">{skill.howItWorks}</p>
                    ) : null}
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}

          <Panel title="Virtudes">
            <ul className="space-y-2">
              <li className="flex items-center justify-between gap-2 text-sm">
                <span>{virtueLabels.consciencia}</span>
                <DotRating value={virtues.conscience} min={0} readOnly tone="gold" label={virtueLabels.consciencia} />
              </li>
              <li className="flex items-center justify-between gap-2 text-sm">
                <span>{virtueLabels.autocontrole}</span>
                <DotRating value={virtues.selfControl} min={0} readOnly tone="gold" label={virtueLabels.autocontrole} />
              </li>
              <li className="flex items-center justify-between gap-2 text-sm">
                <span>{virtueLabels.coragem}</span>
                <DotRating value={virtues.courage} min={0} readOnly tone="gold" label={virtueLabels.coragem} />
              </li>
            </ul>
            <div className="mt-4 grid grid-cols-1 gap-2 text-center min-[360px]:grid-cols-3">
              <MiniStat label="Humanidade" value={humanity} />
              <MiniStat label="Vontade" value={virtues.courage} />
              <MiniStat label="XP Inicial" value={startingXp} />
            </div>
          </Panel>

          <Panel title="Reservas e defesa · travadas após criar" className="flex-1">
            {reserveRows.length > 0 ? (
              <dl className="space-y-2 text-sm">
                {reserveRows.map((r) => (
                  <Row key={r.label} label={r.label} value={r.value} />
                ))}
              </dl>
            ) : (
              <p className="text-xs text-on-surface-variant">Informe os dados rolados na Etapa 04 — Atributos.</p>
            )}
            <p className="mt-2 text-[11px] text-on-surface-variant">
              Após concluir, as rolagens base ficam travadas. Ao subir de nível, o HP rola novamente o Dado HP da classe + Vigor; armaduras e escudos equipados somam à CA Base no inventário.
            </p>
          </Panel>
        </div>

        <div className="flex h-full flex-col gap-5">
          {maskRows.length > 0 ? (
            <Panel title="Máscara">
              <dl className="space-y-2 text-sm">
                {maskRows.map((r) => (
                  <Row key={r.label} label={r.label} value={r.value} />
                ))}
              </dl>
            </Panel>
          ) : null}

          {devotionRows.length > 0 ? (
            <Panel title="Identidade e Devoção" className="flex-1">
              <dl className="space-y-2 text-sm">
                {devotionRows.map((r) => (
                  <Row key={r.label} label={r.label} value={r.value} />
                ))}
              </dl>
            </Panel>
          ) : null}
        </div>
      </div>
    </CharacterWizardLayout>
  )
}

function Panel({ title, children, className = '' }: { title: string; children: ReactNode; className?: string }) {
  return (
    <section className={`flex min-w-0 flex-col overflow-hidden rounded-lg border border-border-subtle bg-bg-inset/50 p-4 ${className}`}>
      <h3 className="mb-3 font-serif text-lg text-on-surface">{title}</h3>
      {children}
    </section>
  )
}

function Row({ label, value }: { label: string; value: string | null | undefined }) {
  const clean = value?.trim()
  if (!clean || clean === '—') return null
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-on-surface-variant">{label}</dt>
      <dd className="text-right text-on-surface">{clean}</dd>
    </div>
  )
}

function MiniStat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg border border-border-subtle bg-surface px-2 py-2">
      <p className="text-[10px] tracking-wider text-on-surface-variant uppercase">{label}</p>
      <p className="font-serif text-xl text-on-surface">{value}</p>
    </div>
  )
}

function faithOrientationLabel(v: string | null): string | null {
  if (v === 'depois') return 'Decidir depois'
  if (v === 'verdadeira') return 'Luz'
  if (v === 'paganismo') return 'Trevas'
  return null
}

function faithPathLabel(v: string | null): string | null {
  if (v === 'luz') return 'Caminho Iluminado'
  if (v === 'trevas') return 'Caminho Negro'
  return null
}
