import { useRef, useState, type ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { useToast } from '../../components/ui/useToast'
import { useCompendium } from '../../hooks/useCompendium'
import { STARTING_CHARACTER_XP, countTotalAbilityPoints, INITIAL_APTITUDE_POINTS } from '../../lib/characterAbilityRules'
import {
  ATTRIBUTE_KEYS,
  formatMortalFaithValue,
  INITIAL_ATTRIBUTE_POINTS,
  initialVirtuesForClass,
  MORTAL_FAITH_PATHS,
  OTHER_SPECIES_OPTIONS,
} from '../../lib/characterOptions'
import { resolveResourceProfile } from '../../lib/characterSheetKind'
import {
  LORE_FULL_LIMIT,
  LORE_SUMMARY_LIMIT,
  MAX_LORE_CHARS,
  MAX_LORE_LINES,
  exceedsLineOrCharLimit,
} from '../../lib/loreLimits'
import {
  computeCaBaseFromRoll,
  computeMaxHp,
  computeMaxMana,
  dieSidesFromNotation,
  getOfficialClassProfile,
  isCaitiffLineageCondition,
} from '../../lib/rpgRulesEngine'
import {
  isWizardDraftSessionScoped,
  useCharacterWizardStore,
  wizardHasFaith,
  type WizardStepId,
} from '../../stores/characterWizardStore'
import { ApiError } from '../../services/api'

const steps: {
  path: string
  short: string
  title: string
  stepId: WizardStepId
  subtitle: string
}[] = [
  {
    path: '/user/characters/new/lineage',
    short: 'Etapa 01',
    title: 'Linhagem',
    stepId: 'lineage',
    subtitle: 'Dê vida a um cainita ou mortal no coração da Idade das Trevas.',
  },
  {
    path: '/user/characters/new/identity',
    short: 'Etapa 02',
    title: 'Identidade',
    stepId: 'identity',
    subtitle: 'Registre o nome, o senhor e a orientação espiritual do personagem.',
  },
  {
    path: '/user/characters/new/archetype',
    short: 'Etapa 03',
    title: 'Arquétipo',
    stepId: 'archetype',
    subtitle: 'Defina a essência da alma, a máscara social perante a corte e a força motriz.',
  },
  {
    path: '/user/characters/new/attributes',
    short: 'Etapa 04',
    title: 'Atributos',
    stepId: 'attributes',
    subtitle: 'Distribua os 6 pontos iniciais entre os 9 atributos fundamentais e confira as virtudes da classe.',
  },
  {
    path: '/user/characters/new/powers',
    short: 'Etapa 05',
    title: 'Aptidões',
    stepId: 'powers',
    subtitle: 'Defina aptidões, escolha até 2 especialidades — 1 por aptidão — e adicione habilidades se desejar.',
  },
  {
    path: '/user/characters/new/review',
    short: 'Etapa 06',
    title: 'Consagração',
    stepId: 'review',
    subtitle: 'Revise a ficha completa e corrija o que estiver errado antes de concluir.',
  },
]

export function CharacterWizardLayout({ children }: { title?: string; children: ReactNode }) {
  const location = useLocation()
  const querySuffix = location.search || ''
  const idx = Math.max(
    0,
    steps.findIndex((s) => location.pathname.startsWith(s.path)),
  )
  const searchParams = new URLSearchParams(location.search)
  const replaceSessionId = searchParams.get('replaceSessionId')
  const replaceCharacterId = searchParams.get('replaceCharacterId')
  const isPostDeathReplacement = Boolean(replaceSessionId && replaceCharacterId)
  const [confirmDiscard, setConfirmDiscard] = useState(false)

  // R25: calcula status real por validação de campos (não por índice da etapa!)
  const wSpecies = useCharacterWizardStore((s) => s.species)
  const wClan = useCharacterWizardStore((s) => s.clanName)
  const wLineageCond = useCharacterWizardStore((s) => s.lineageCondition)
  const wOtherKind = useCharacterWizardStore((s) => s.otherSpeciesKind)
  const wOtherType = useCharacterWizardStore((s) => s.otherSpeciesType)
  const wName = useCharacterWizardStore((s) => s.name)
  const wClass = useCharacterWizardStore((s) => s.characterClass)
  const wSocial = useCharacterWizardStore((s) => s.socialRank)
  const wSire = useCharacterWizardStore((s) => s.sire)
  const wCraftFams = useCharacterWizardStore((s) => s.craftFamilies)
  const wCraftSpecs = useCharacterWizardStore((s) => s.craftSpecializations)
  const wLoreSummary = useCharacterWizardStore((s) => s.loreSummary)
  const wLore = useCharacterWizardStore((s) => s.lore)
  const wArchetype = useCharacterWizardStore((s) => s.archetype)
  const wDemeanor = useCharacterWizardStore((s) => s.demeanor)
  const wAttrs = useCharacterWizardStore((s) => s.attributes)
  const wAbilities = useCharacterWizardStore((s) => s.abilities)
  const wToken = useCharacterWizardStore((s) => s.draftRollToken)
  const wHpOk = useCharacterWizardStore((s) => s.hpRolledLocked && (s.hpRoll ?? s.hpValue ?? 0) >= 1)
  const wManaOk = useCharacterWizardStore((s) => s.manaRolledLocked && (s.manaRoll ?? s.manaValue ?? 0) >= 1)
  const wCaOk = useCharacterWizardStore((s) => s.caRolledLocked && (s.caBaseRoll ?? s.caValue ?? 0) >= 1)
  const resetWizard = useCharacterWizardStore((s) => s.reset)

  const otherLbl = OTHER_SPECIES_OPTIONS.find((o) => o.id === wOtherKind)?.label ?? wOtherKind ?? undefined
  const resolvedSp =
    wSpecies === 'vampiro'
      ? 'Vampiro'
      : wSpecies === 'mortal'
        ? 'Mortal'
        : otherLbl
          ? `Outras espécies · ${otherLbl}${wOtherType ? ` · ${wOtherType}` : ''}`
          : 'Outras espécies'
  const wRes = resolveResourceProfile(resolvedSp, wClass)
  const totalAttrPts = ATTRIBUTE_KEYS.reduce((sum, key) => sum + (wAttrs[key] ?? 0), 0)
  const totalAptPts = countTotalAbilityPoints(wAbilities)

  const stepStatusMap: Record<WizardStepId, 'complete' | 'invalid' | 'pending'> = {
    lineage: !wSpecies
      ? 'pending'
      : (wSpecies === 'vampiro' && !wClan?.trim() && !isCaitiffLineageCondition(wLineageCond)) ||
          (wSpecies === 'mortal' && !wClan?.trim()) ||
          (wSpecies === 'outros' && !wOtherKind)
        ? 'invalid'
        : 'complete',
    identity:
      wName.trim() &&
      Boolean(wClass) &&
      !(wSocial === 'Nobre' && !wSire.trim()) &&
      !(wCraftFams.length >= 2 && wCraftSpecs.length < 2) &&
      !exceedsLineOrCharLimit(wLoreSummary, LORE_SUMMARY_LIMIT) &&
      !exceedsLineOrCharLimit(wLore, LORE_FULL_LIMIT)
        ? 'complete'
        : wName.trim() ||
            wClass ||
            wSocial ||
            exceedsLineOrCharLimit(wLoreSummary, LORE_SUMMARY_LIMIT) ||
            exceedsLineOrCharLimit(wLore, LORE_FULL_LIMIT)
          ? 'invalid'
          : 'pending',
    archetype: wArchetype || wDemeanor ? 'complete' : 'pending',
    attributes:
      totalAttrPts > INITIAL_ATTRIBUTE_POINTS
        ? 'invalid'
        : Boolean(wToken) && wHpOk && wCaOk && (!wRes.showMana || wManaOk)
          ? 'complete'
          : totalAttrPts > 0 || Boolean(wToken)
            ? 'invalid'
            : 'pending',
    powers: totalAptPts > INITIAL_APTITUDE_POINTS ? 'invalid' : totalAptPts > 0 ? 'complete' : 'pending',
    review: 'pending',
  }
  const allPreReviewValid =
    stepStatusMap.lineage === 'complete' &&
    stepStatusMap.identity === 'complete' &&
    stepStatusMap.attributes === 'complete' &&
    stepStatusMap.powers !== 'invalid'
  if (allPreReviewValid) stepStatusMap.review = 'complete'

  const sessionScoped = isWizardDraftSessionScoped()

  return (
    <div className="min-w-0 space-y-5">
      <header className="flex flex-col gap-3 border-b border-border-subtle pb-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <p className="flex items-center gap-2 font-label-sm text-[10px] tracking-[0.18em] text-secondary uppercase">
            <span className="material-symbols-outlined text-sm text-secondary" aria-hidden="true">menu_book</span>
            Grimório de criação de personagem
          </p>
          <h1 className="mt-1 font-headline-lg text-2xl text-on-surface md:text-3xl">Forjar Novo Personagem</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 lg:justify-end">
          <span
            className="inline-flex items-center gap-1.5 rounded-full border border-border-subtle bg-bg-inset px-3 py-1.5 text-[11px] font-medium text-text-muted"
            role="status"
            title={
              sessionScoped
                ? 'Como "Lembrar sessão" não está marcado, o rascunho fica apenas nesta aba e some ao fechá-la.'
                : 'Rascunho isolado para sua conta neste navegador.'
            }
          >
            <span className="material-symbols-outlined text-sm text-success" aria-hidden="true">cloud_done</span>
            {sessionScoped ? 'Rascunho salvo nesta aba' : 'Rascunho salvo na conta'}
          </span>
          {confirmDiscard ? (
            <span className="inline-flex items-center gap-1.5">
              <button
                type="button"
                className="btn-ghost-danger px-3 py-1.5 text-xs"
                onClick={() => {
                  resetWizard()
                  setConfirmDiscard(false)
                }}
              >
                Confirmar descarte
              </button>
              <button
                type="button"
                className="btn-secondary px-2.5 py-1.5 text-xs"
                onClick={() => setConfirmDiscard(false)}
              >
                Manter
              </button>
            </span>
          ) : (
            <button
              type="button"
              className="btn-secondary px-3 py-2 text-xs"
              onClick={() => setConfirmDiscard(true)}
            >
              Descartar rascunho
            </button>
          )}
          <Link to="/user/characters" className="btn-secondary px-4 py-2 text-xs">
            Cancelar
          </Link>
        </div>
      </header>

      {isPostDeathReplacement ? (
        <div
          className="rounded-lg border border-secondary/45 bg-secondary/10 px-4 py-2.5 text-xs text-on-surface"
          role="status"
        >
          <strong className="text-secondary">Substituição pós-morte vinculada à sessão ativa:</strong> este novo
          personagem não receberá os 40 de Bronze iniciais, pois herdará integralmente o inventário e o saldo de moedas do
          personagem caído ao retornar à mesa.
        </div>
      ) : null}

      <ol className="grid auto-rows-fr gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {steps.map((step, i) => {
          const active = i === idx
          const status = stepStatusMap[step.stepId]
          const done = !active && status === 'complete'
          const invalid = !active && i < idx && status !== 'complete' && step.stepId !== 'archetype' && step.stepId !== 'powers'
          return (
            <li key={step.path} className="h-full">
              <Link
                to={`${step.path}${querySuffix}`}
                aria-current={active ? 'step' : undefined}
                data-step-status={active ? 'active' : invalid ? 'invalid' : status}
                className={`flex h-full flex-col justify-between rounded-lg border px-3 py-2.5 transition ${
                  active
                    ? 'border-accent-primary-hover bg-accent-primary text-white shadow-[0_8px_18px_-12px_rgba(158,42,43,0.85)]'
                    : done
                      ? 'border-success/35 bg-success/10 text-text-primary hover:border-success/55 hover:bg-success/15'
                      : invalid || status === 'invalid'
                        ? 'border-warning/45 bg-warning/10 text-text-primary hover:border-warning/70'
                        : 'border-border-subtle bg-bg-inset text-text-muted hover:border-border-strong hover:bg-surface-elevated hover:text-text-secondary'
                }`}
              >
                <span
                  className={`flex items-center justify-between gap-1 text-[10px] font-semibold tracking-wider uppercase ${
                    active ? 'text-white/90' : done ? 'text-success' : invalid || status === 'invalid' ? 'text-warning' : 'text-text-muted'
                  }`}
                >
                  <span>{step.short}</span>
                  {done ? (
                    <span className="material-symbols-outlined text-sm text-success" aria-hidden="true">check_circle</span>
                  ) : invalid || status === 'invalid' ? (
                    <span className="material-symbols-outlined text-sm text-warning" aria-hidden="true">error</span>
                  ) : active ? (
                    <span className="h-1.5 w-1.5 rounded-full bg-white" aria-hidden="true" />
                  ) : null}
                </span>
                <span
                  className={`mt-1.5 block text-xs font-semibold leading-snug ${
                    active ? 'text-white' : done ? 'text-text-primary' : 'text-text-secondary'
                  }`}
                >
                  {step.title}
                </span>
              </Link>
            </li>
          )
        })}
      </ol>

      <div className="card-surface p-4 md:p-6">{children}</div>
      <WizardNav
        stepIndex={idx}
        querySuffix={querySuffix}
        replaceSessionId={replaceSessionId}
        replaceCharacterId={replaceCharacterId}
      />
    </div>
  )
}

function WizardNav({
  stepIndex,
  querySuffix,
  replaceSessionId,
  replaceCharacterId,
}: {
  stepIndex: number
  querySuffix: string
  replaceSessionId: string | null
  replaceCharacterId: string | null
}) {
  const prev = steps[stepIndex - 1]
  const next = steps[stepIndex + 1]
  const current = steps[stepIndex]
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { push } = useToast()
  const species = useCharacterWizardStore((s) => s.species)
  const name = useCharacterWizardStore((s) => s.name)
  const reset = useCharacterWizardStore((s) => s.reset)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const createdIdRef = useRef<string | null>(null)
  const opAttemptRef = useRef<{ sig: string; id: string } | null>(null)
  const clearExpiredRollsPreservingDraft = useCharacterWizardStore((s) => s.clearExpiredRollsPreservingDraft)

  const speciesLabels: Record<string, string> = {
    vampiro: 'Vampiros',
    mortal: 'Caçadores',
    outros: 'Outras espécies',
  }

  const { compendium } = useCompendium()
  const clanName = useCharacterWizardStore((s) => s.clanName)
  const lineageCondition = useCharacterWizardStore((s) => s.lineageCondition)
  const attributes = useCharacterWizardStore((s) => s.attributes)
  const hpValue = useCharacterWizardStore((s) => s.hpRoll ?? s.hpValue)
  const manaValue = useCharacterWizardStore((s) => s.manaRoll ?? s.manaValue)
  const caValue = useCharacterWizardStore((s) => s.caBaseRoll ?? s.caValue)
  const hpRolledLocked = useCharacterWizardStore((s) => s.hpRolledLocked)
  const manaRolledLocked = useCharacterWizardStore((s) => s.manaRolledLocked)
  const caRolledLocked = useCharacterWizardStore((s) => s.caRolledLocked)
  const draftRollToken = useCharacterWizardStore((s) => s.draftRollToken)
  const abilities = useCharacterWizardStore((s) => s.abilities)
  const craftFamilies = useCharacterWizardStore((s) => s.craftFamilies)
  const craftSpecializations = useCharacterWizardStore((s) => s.craftSpecializations)
  const characterClass = useCharacterWizardStore((s) => s.characterClass)
  const socialRank = useCharacterWizardStore((s) => s.socialRank)
  const sire = useCharacterWizardStore((s) => s.sire)
  const otherSpeciesKind = useCharacterWizardStore((s) => s.otherSpeciesKind)
  const otherSpeciesType = useCharacterWizardStore((s) => s.otherSpeciesType)
  const loreSummary = useCharacterWizardStore((s) => s.loreSummary)
  const lore = useCharacterWizardStore((s) => s.lore)

  const otherLabelForProfile =
    OTHER_SPECIES_OPTIONS.find((o) => o.id === otherSpeciesKind)?.label ?? otherSpeciesKind ?? undefined
  const previewSpeciesFinal =
    species === 'vampiro'
      ? 'Vampiro'
      : species === 'mortal'
        ? 'Mortal'
        : otherLabelForProfile
          ? `Outras espécies · ${otherLabelForProfile}${otherSpeciesType ? ` · ${otherSpeciesType}` : ''}`
          : 'Outras espécies'

  const resources = resolveResourceProfile(previewSpeciesFinal, characterClass)
  const totalAttributePoints = ATTRIBUTE_KEYS.reduce((sum, key) => sum + (attributes[key] ?? 0), 0)
  const totalAptitudePoints = countTotalAbilityPoints(abilities)

  const missingItems: Array<{ label: string; to: string }> = []
  if (!species) missingItems.push({ label: 'escolha a espécie na etapa 01', to: `/user/characters/new/lineage${querySuffix}` })
  else if (
    species === 'vampiro' &&
    !clanName?.trim() &&
    !isCaitiffLineageCondition(lineageCondition)
  ) {
    missingItems.push({ label: 'escolha o clã ou marque Caitiff na etapa 01', to: `/user/characters/new/lineage${querySuffix}` })
  } else if (species === 'mortal' && !clanName?.trim()) {
    missingItems.push({ label: 'escolha a ordem mortal na etapa 01', to: `/user/characters/new/lineage${querySuffix}` })
  } else if (species === 'outros' && !otherSpeciesKind) {
    missingItems.push({ label: 'escolha a raça jogável na etapa 01', to: `/user/characters/new/lineage${querySuffix}` })
  }
  if (!name.trim()) missingItems.push({ label: 'informe o nome na etapa 02', to: `/user/characters/new/identity${querySuffix}` })
  if (socialRank === 'Nobre' && !sire.trim()) missingItems.push({ label: 'informe o senhor na etapa 02', to: `/user/characters/new/identity${querySuffix}` })
  if (craftFamilies.length >= 2 && craftSpecializations.length < 2) {
    missingItems.push({ label: 'selecione 1 especialização para cada um dos 2 ofícios na etapa 02', to: `/user/characters/new/identity${querySuffix}` })
  }
  if (
    exceedsLineOrCharLimit(loreSummary, LORE_SUMMARY_LIMIT) ||
    exceedsLineOrCharLimit(lore, LORE_FULL_LIMIT)
  ) {
    missingItems.push({
      label: `reduza a história para até ${MAX_LORE_LINES} linhas / ${MAX_LORE_CHARS} caracteres na etapa 02`,
      to: `/user/characters/new/identity${querySuffix}`,
    })
  }
  if (totalAttributePoints > INITIAL_ATTRIBUTE_POINTS) {
    missingItems.push({ label: `reduza os atributos para até ${INITIAL_ATTRIBUTE_POINTS} pontos na etapa 04`, to: `/user/characters/new/attributes${querySuffix}` })
  }
  if (totalAptitudePoints > INITIAL_APTITUDE_POINTS) {
    missingItems.push({ label: `reduza as aptidões para até ${INITIAL_APTITUDE_POINTS} pontos na etapa 05`, to: `/user/characters/new/powers${querySuffix}` })
  }
  if (!draftRollToken || !hpRolledLocked || hpValue == null || hpValue < 1) {
    missingItems.push({ label: 'execute a rolagem de HP na etapa 04', to: `/user/characters/new/attributes${querySuffix}` })
  }
  if (resources.showMana && (!draftRollToken || !manaRolledLocked || manaValue == null || manaValue < 1)) {
    missingItems.push({ label: `execute a rolagem de ${resources.manaLabel} na etapa 04`, to: `/user/characters/new/attributes${querySuffix}` })
  }
  if (!characterClass) missingItems.push({ label: 'escolha a classe na etapa 02', to: `/user/characters/new/identity${querySuffix}` })
  else if (!draftRollToken || !caRolledLocked || caValue == null || caValue < 1) {
    missingItems.push({ label: 'execute a rolagem de CA Base na etapa 04', to: `/user/characters/new/attributes${querySuffix}` })
  }
  const missing = missingItems.map((m) => m.label)

  const displayedError = missing.length === 0 ? null : error

  const onFinish = async () => {
    if (missing.length) {
      const message = `Para criar o personagem, ${missing.join(', ')}.`
      setError(message)
      push(message, 'error')
      return
    }
    const state = useCharacterWizardStore.getState()
    const speciesLabel = speciesLabels[species!] ?? species!
    setPending(true)
    setError(null)
    try {
      const { api } = await import('../../services/api')
      const otherLabel =
        OTHER_SPECIES_OPTIONS.find((o) => o.id === state.otherSpeciesKind)?.label ?? state.otherSpeciesKind ?? undefined
      const speciesFinal =
        species === 'outros' && otherLabel
          ? `${speciesLabel} · ${otherLabel}${state.otherSpeciesType ? ` · ${state.otherSpeciesType}` : ''}`
          : speciesLabel
      const finalResources = resolveResourceProfile(speciesFinal, state.characterClass)

      const computedVirtues = initialVirtuesForClass(state.characterClass)
      const willValue = Math.max(0, computedVirtues.courage)
      const classProfile = getOfficialClassProfile(state.characterClass)
      const hpDieResolved = classProfile?.hpDie ?? state.hpDie
      const manaDieResolved = classProfile?.manaDie ?? state.manaDie
      const caDieResolved = classProfile?.caDie ?? state.caDie
      const hpMaxAllowed = dieSidesFromNotation(hpDieResolved) ?? 12
      const manaMaxAllowed = dieSidesFromNotation(manaDieResolved) ?? 12
      const caMaxAllowed = caDieResolved ? (dieSidesFromNotation(caDieResolved) ?? 10) : 20
      const rawHpRoll = state.hpRoll ?? state.hpValue ?? 1
      const rawManaRoll = state.manaRoll ?? state.manaValue ?? 1
      const rawCaRoll = state.caBaseRoll ?? state.caValue
      const hpRoll = Math.max(1, Math.min(hpMaxAllowed, Math.floor(rawHpRoll)))
      const manaRoll = Math.max(1, Math.min(manaMaxAllowed, Math.floor(rawManaRoll)))
      const caBaseRoll =
        rawCaRoll != null ? Math.max(1, Math.min(caMaxAllowed, Math.floor(rawCaRoll))) : undefined
      const totalHp = computeMaxHp(hpRoll, state.attributes)
      const totalMana = computeMaxMana(manaRoll, state.characterClass, state.attributes)

      const sanitizedBalanceStats: Record<string, number> = {}
      for (const [k, raw] of Object.entries({ ...state.attributes, ...state.abilities })) {
        const num = Number(raw)
        if (!k.trim() || !Number.isFinite(num)) continue
        sanitizedBalanceStats[k] = Math.max(0, Math.min(10, Math.floor(num)))
      }
      sanitizedBalanceStats.consciencia = computedVirtues.conscience
      sanitizedBalanceStats.autocontrole = computedVirtues.selfControl
      sanitizedBalanceStats.coragem = computedVirtues.courage
      sanitizedBalanceStats.nobreza = computedVirtues.conscience
      sanitizedBalanceStats.esperteza = computedVirtues.selfControl
      sanitizedBalanceStats.humanidade = species === 'vampiro' ? 0 : 10

      const sanitizedSkills = (state.createdSkills ?? [])
        .filter((s) => Boolean(s?.name?.trim()))
        .slice(0, 20)
        .map((s) => ({
          id: s.id || crypto.randomUUID(),
          name: s.name.trim().slice(0, 120),
          die: (s.die || 'D10').trim().slice(0, 40),
          attribute: (s.attribute || 'Força').trim().slice(0, 80),
          attributeMod: Math.max(-10, Math.min(10, Math.floor(Number(s.attributeMod) || 0))),
          howItWorks: (s.howItWorks ?? '').slice(0, 2000),
          ...(s.description?.trim() ? { description: s.description.trim().slice(0, 2000) } : {}),
          ...(s.readySkillKey?.trim() ? { readySkillKey: s.readySkillKey.trim().slice(0, 120) } : {}),
          ...(s.resourceName?.trim() ? { resourceName: s.resourceName.trim().slice(0, 80) } : {}),
          ...(s.maxCharges !== undefined
            ? { maxCharges: Math.max(0, Math.min(5, Math.floor(Number(s.maxCharges) || 0))) }
            : {}),
          ...(s.currentCharges !== undefined
            ? { currentCharges: Math.max(0, Math.min(5, Math.floor(Number(s.currentCharges) || 0))) }
            : {}),
          ...(s.manaCost !== undefined ? { manaCost: Math.max(0, Math.min(100, Math.floor(Number(s.manaCost) || 0))) } : {}),
          ...(s.bloodCost !== undefined ? { bloodCost: Math.max(0, Math.min(10, Math.floor(Number(s.bloodCost) || 0))) } : {}),
          ...(s.prerequisiteKey?.trim() ? { prerequisiteKey: s.prerequisiteKey.trim().slice(0, 120) } : {}),
        }))
      let faith: string | null = null
      if (wizardHasFaith(state) && (state.faithPath === 'luz' || state.faithPath === 'trevas')) {
        const path = MORTAL_FAITH_PATHS.find((p) => p.id === state.faithPath)
        if (path && state.cathedralName) {
          faith = formatMortalFaithValue(path.label, state.cathedralName, '')
        } else if (path) {
          faith = path.label
        }
      }

      const identityPatch = {
        concept: state.concept.trim().slice(0, 240) || null,
        nature: state.archetype ? state.archetype.slice(0, 120) : null,
        demeanor: state.demeanor ? state.demeanor.slice(0, 120) : null,
        house: [state.title, state.socialRank, state.characterClass].filter(Boolean).join(' · ').slice(0, 160) || null,
        residence: state.origin.trim().slice(0, 160) || null,
        extraLanguage: state.extraLanguage.trim().slice(0, 80) || null,
        sire: state.sire.trim().slice(0, 160) || null,
        ambition: state.ambition.trim().slice(0, 240) || null,
        secretWeakness: state.secretWeakness.trim().slice(0, 240) || null,
        sireRelation: state.sireRelation.trim().slice(0, 240) || null,
        craftKey: state.craftKey ? state.craftKey.slice(0, 120) : null,
        craftName: state.craftName ? state.craftName.slice(0, 160) : null,
        hunterOrderKey: species === 'mortal' ? (state.hunterOrderKey?.slice(0, 120) || null) : null,
        hunterOrderName: species === 'mortal' ? (state.hunterOrderName?.slice(0, 160) || state.clanName?.slice(0, 160) || null) : null,
        craftFamilies: state.craftFamilies.length > 0 ? state.craftFamilies : undefined,
        craftSpecializations:
          state.craftSpecializations.length > 0 ? state.craftSpecializations : undefined,
        socialRank: state.socialRank ? state.socialRank.slice(0, 120) : null,
        vampireStage: species === 'vampiro' ? (state.vampireStage?.slice(0, 80) || null) : null,
        lineageCondition:
          species === 'vampiro' && state.lineageCondition && state.lineageCondition !== 'Nenhuma'
            ? state.lineageCondition.slice(0, 120)
            : null,
        bloodline: species === 'vampiro' ? (state.bloodlineName?.slice(0, 120) || null) : null,
        specialties: state.specialties,
        loreSummary: state.loreSummary.trim() || null,
        lore: state.lore.trim() || null,
      }

      const startLevel = compendium.rules.allowLevelZero !== false ? (state.startLevel ?? 0) : 1
      const startingXp = compendium.rules.startingXp ?? STARTING_CHARACTER_XP
      const attemptSig = JSON.stringify([
        name.trim(),
        speciesFinal,
        state.clanName,
        state.characterClass,
        startLevel,
        state.draftRollToken,
        sanitizedSkills.map((s) => s.name),
      ])
      if (!opAttemptRef.current || opAttemptRef.current.sig !== attemptSig) {
        opAttemptRef.current = {
          sig: attemptSig,
          id: `create-char-${typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : Date.now()}`,
        }
      }

      const createdId =
        createdIdRef.current ??
        (
          await api.createCharacter({
            operationId: opAttemptRef.current.id,
            name: name.trim(),
            species: speciesFinal,
            clan:
              (species === 'outros' ? state.playableFactionName : state.clanName) ??
              (species === 'vampiro' && isCaitiffLineageCondition(state.lineageCondition)
                ? 'Caitiff'
                : undefined),
            faith,
            level: startLevel,
            isPrimary: true,
            hp: { current: totalHp, max: totalHp },
            blood: finalResources.showBlood ? { current: 10, max: 10 } : undefined,
            mana: finalResources.showMana ? { current: totalMana, max: totalMana } : undefined,
            will:
              finalResources.showWill
                ? { current: willValue || 0, max: Math.max(5, willValue || 5) }
                : undefined,
            dreamEssence: finalResources.showDreamEssence ? { current: 10, max: 10 } : undefined,
            startingXp,
            characterClass: state.characterClass,
            draftRollToken: state.draftRollToken ?? undefined,
            vitals: {
              hpDie: hpDieResolved,
              hpRoll,
              manaDie: finalResources.showMana ? manaDieResolved : undefined,
              manaRoll: finalResources.showMana ? manaRoll : undefined,
              caDie: caDieResolved ?? undefined,
              caBaseRoll,
              caValue: caBaseRoll != null ? computeCaBaseFromRoll(caBaseRoll) : undefined,
              locked: true,
            },
            balanceStats: sanitizedBalanceStats,
            identityPatch,
            createdSkills: sanitizedSkills,
            ...(replaceSessionId && replaceCharacterId
              ? { replacingSessionId: replaceSessionId, replacingCharacterId: replaceCharacterId }
              : {}),
          })
        ).id

      createdIdRef.current = null
      reset()
      void queryClient.invalidateQueries({ queryKey: ['me-profile'] })
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] })
      if (replaceSessionId && replaceCharacterId) {
        push('Personagem substituto criado. Retornando à mesa para concluir a herança.', 'success')
        navigate(`/user/sessions/${encodeURIComponent(replaceSessionId)}/table`)
      } else {
        push('Personagem forjado com sucesso.', 'success')
        navigate(`/user/characters/${createdId}`)
      }
    } catch (e) {
      if (e instanceof ApiError && (e.status === 410 || e.code === 'ROLL_TOKEN_EXPIRED')) {
        clearExpiredRollsPreservingDraft()
        const msg =
          'Suas rolagens vitais expiraram, mas seus textos e escolhas foram preservados. Volte à Etapa 04 para revalidar apenas as rolagens.'
        setError(msg)
        push(msg, 'error')
      } else {
        const message = e instanceof Error ? e.message : 'Não foi possível criar o personagem.'
        setError(message)
        push(message, 'error')
      }
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="space-y-2 rounded-lg border border-border-subtle bg-surface px-4 py-3.5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        {prev ? (
          <Link to={`${prev.path}${querySuffix}`} className="btn-secondary text-xs">
            <span className="material-symbols-outlined text-base" aria-hidden="true">arrow_back</span>
            Voltar para {prev.title}
          </Link>
        ) : (
          <Link to={replaceSessionId ? `/user/sessions/${encodeURIComponent(replaceSessionId)}/table` : '/user/characters'} className="btn-secondary text-xs">
            <span className="material-symbols-outlined text-base" aria-hidden="true">arrow_back</span>
            {replaceSessionId ? 'Voltar à mesa' : 'Voltar ao Painel'}
          </Link>
        )}

        {next ? (
          <Link to={`${next.path}${querySuffix}`} className="btn-primary text-xs">
            Avançar para {next.title}
            <span className="material-symbols-outlined text-base" aria-hidden="true">arrow_forward</span>
          </Link>
        ) : (
          <button type="button" className="btn-primary text-xs" disabled={pending} onClick={() => void onFinish()}>
            {pending ? 'Criando…' : 'Confirmar ficha'}
            <span className="material-symbols-outlined text-base" aria-hidden="true">check</span>
          </button>
        )}
      </div>
      {current?.stepId === 'review' && (displayedError || error) ? (
        <p className="border-t border-border-subtle pt-2 text-right text-sm text-danger">{displayedError ?? error}</p>
      ) : null}
      {current?.stepId === 'review' && !displayedError && !error && missingItems.length ? (
        <div className="border-t border-border-subtle pt-2 text-right text-xs text-text-muted">
          <span>Pendências para criar: </span>
          {missingItems.map((item, idxItem) => (
            <span key={item.label}>
              {idxItem > 0 ? ' · ' : ''}
              <Link to={item.to} className="text-secondary underline hover:text-on-surface">
                {item.label}
              </Link>
            </span>
          ))}
        </div>
      ) : null}
    </div>
  )
}
