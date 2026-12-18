import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { api } from '../../services/api'
import { useCompendium } from '../../hooks/useCompendium'
import { playerQueryKeys } from '../../lib/queryKeys'
import { resolveCharacterClass } from '../../lib/characterOptions'
import { resolveResourceProfile } from '../../lib/characterSheetKind'
import {
  MAX_APTITUDE_DOTS,
  OFFICIAL_APTITUDE_KEYS,
  OFFICIAL_APTITUDE_LABELS,
  OFFICIAL_ATTRIBUTE_KEYS,
  OFFICIAL_ATTRIBUTE_LABELS,
  canonicalizeAptitudeKey,
  evaluatePlayerSkillLimit,
  getManaAttributeForClass,
  type OfficialAttributeKey,
} from '../../lib/valdombraRules'
import type { ProfileCharacterSummary } from '../../types/profile'
import { mergeCharacterIntoProfileCache } from './useCharacterPortraitEditor'
import { SubclassSelectorPanel } from './SubclassSelectorPanel'
import { useToast } from '../ui/useToast'

const FALLBACK_APTITUDES = OFFICIAL_APTITUDE_KEYS.map((key) => ({
  key,
  label: OFFICIAL_APTITUDE_LABELS[key],
}))

type Props = {
  character: ProfileCharacterSummary
  onOpenSkillsTab: () => void
}

export function PendingRewardsBanner({ character, onOpenSkillsTab }: Props) {
  const [modal, setModal] = useState<'attribute' | 'aptitude' | 'primary_subclass' | 'secondary_subclass' | null>(null)

  const pending = character.pendingRewards
  const aptitudePts = Math.max(0, Math.trunc(pending?.aptitudePoints ?? 0))
  const attributePts = Math.max(0, Math.trunc(pending?.attributePoints ?? 0))
  const needsSub1 = Boolean(pending?.pendingPrimarySubclass) || (character.level >= 5 && !character.subclass)
  const needsSub2 = Boolean(pending?.pendingSecondarySubclass) || (character.level >= 10 && !character.secondarySubclass)
  const skillLimit = evaluatePlayerSkillLimit(character.level, character.createdSkills)

  const hasAnyReward =
    aptitudePts > 0 || attributePts > 0 || needsSub1 || needsSub2 || skillLimit.remaining > 0
  const openFavors = (character.churchFavors ?? []).filter((favor) => favor.status === 'open')
  const pendingStudies = (character.studyGrants ?? []).filter((g) => g.status === 'pending_review')

  if (!hasAnyReward && openFavors.length === 0 && pendingStudies.length === 0) return null

  return (
    <>
      {hasAnyReward ? <section
        aria-label="Recompensas pendentes de evolução"
        className="rounded-lg border border-primary/45 bg-primary/10 p-4 shadow-sm"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-base text-secondary" aria-hidden="true">
              stars
            </span>
            <p className="font-serif text-sm font-semibold text-on-surface">
              Recompensas Pendentes — Nível {character.level}
            </p>
          </div>
          <span className="rounded-full border border-outline-variant/50 bg-surface px-2.5 py-0.5 text-[11px] font-medium text-secondary">
            Habilidades · {skillLimit.label}
          </span>
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          {aptitudePts > 0 ? (
            <button
              type="button"
              className="btn-primary text-xs"
              onClick={() => setModal('aptitude')}
            >
              +1 Aptidão · {aptitudePts} pendente{aptitudePts > 1 ? 's' : ''}
            </button>
          ) : null}

          {attributePts > 0 ? (
            <button
              type="button"
              className="btn-primary text-xs"
              onClick={() => setModal('attribute')}
            >
              +1 Atributo · {attributePts} pendente{attributePts > 1 ? 's' : ''}
            </button>
          ) : null}

          {skillLimit.remaining > 0 ? (
            <button
              type="button"
              className="btn-secondary text-xs"
              onClick={onOpenSkillsTab}
            >
              Habilidades · {skillLimit.used} de {skillLimit.max} · +{skillLimit.remaining} livre{skillLimit.remaining > 1 ? 's' : ''}
            </button>
          ) : null}

          {needsSub1 ? (
            <button
              type="button"
              className="btn-secondary text-xs"
              onClick={() => setModal('primary_subclass')}
            >
              Escolher 1ª Subclasse — Nível 5
            </button>
          ) : null}

          {needsSub2 ? (
            <button
              type="button"
              className="btn-secondary text-xs"
              onClick={() => setModal('secondary_subclass')}
            >
              Escolher 2ª Subclasse — Nível 10
            </button>
          ) : null}
        </div>
      </section> : null}
      {openFavors.length > 0 || pendingStudies.length > 0 ? (
        <section aria-label="Pendências" className="rounded-lg border border-outline-variant/50 bg-surface-container-low/40 p-4">
          <p className="font-serif text-sm font-semibold text-on-surface">Pendências</p>
          <ul className="mt-2 space-y-2 text-xs text-on-surface">
            {openFavors.map((favor) => (
              <li key={favor.id}>
                Favor à igreja {favor.churchName}. Faixa {favor.levelBand}, dificuldade {favor.difficulty}. {favor.objective}
              </li>
            ))}
            {pendingStudies.map((grant) => (
              <li key={grant.grantKey}>
                Estudo pendente de revisão do narrador ({grant.targetLabel}): {grant.reason || 'teto atingido ou aptidão não localizada — sem ponto solto automático.'}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {modal === 'attribute' ? (
        <SpendAttributeModal character={character} onClose={() => setModal(null)} />
      ) : null}
      {modal === 'aptitude' ? (
        <SpendAptitudeModal character={character} onClose={() => setModal(null)} />
      ) : null}
      {modal === 'primary_subclass' || modal === 'secondary_subclass' ? (
        <SpendSubclassModal
          character={character}
          slot={modal === 'primary_subclass' ? 'primary' : 'secondary'}
          onClose={() => setModal(null)}
        />
      ) : null}
    </>
  )
}

function SpendAttributeModal({
  character,
  onClose,
}: {
  character: ProfileCharacterSummary
  onClose: () => void
}) {
  const qc = useQueryClient()
  const { push } = useToast()
  const [selected, setSelected] = useState<OfficialAttributeKey>('vigor')
  const [busy, setBusy] = useState(false)
  const stats = character.balanceStats ?? {}
  const resolvedClass = resolveCharacterClass(character)
  const resources = resolveResourceProfile(
    character.species,
    resolvedClass,
    character.subclass,
    character.secondarySubclass,
  )
  const manaAttr = getManaAttributeForClass(resolvedClass)
  const usesMana = resources.showMana

  async function confirm() {
    if (busy) return
    setBusy(true)
    try {
      const updated = await api.spendCharacterPendingReward(character.id, {
        kind: 'attribute',
        attributeKey: selected,
      })
      mergeCharacterIntoProfileCache(qc, updated)
      void qc.invalidateQueries({ queryKey: playerQueryKeys.profile })
      push(`+1 ponto aplicado em ${OFFICIAL_ATTRIBUTE_LABELS[selected]}.`, 'success')
      onClose()
    } catch (err) {
      push(err instanceof Error ? err.message : 'Falha ao aplicar ponto de atributo.', 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="card-surface w-full max-w-lg space-y-4 p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex items-start justify-between gap-2 border-b border-outline-variant/40 pb-3">
          <div>
            <p className="font-label-sm text-[10px] text-secondary uppercase">Evolução de Personagem</p>
            <h2 className="font-serif text-lg text-on-surface">Distribuir +1 Ponto de Atributo</h2>
          </div>
          <button type="button" className="btn-secondary px-2 py-1 text-xs" onClick={onClose}>
            Fechar
          </button>
        </header>

        <div className="grid grid-cols-3 gap-2">
          {OFFICIAL_ATTRIBUTE_KEYS.map((key) => {
            const cur = Math.trunc(stats[key] ?? 0)
            const active = selected === key
            return (
              <button
                key={key}
                type="button"
                aria-pressed={active}
                onClick={() => setSelected(key)}
                className={`rounded border px-2.5 py-2 text-left text-xs transition ${
                  active
                    ? 'border-primary bg-primary/15 text-on-surface'
                    : 'border-outline-variant/40 bg-surface-container-low/40 text-on-surface-variant'
                }`}
              >
                <span className="block font-medium text-on-surface">{OFFICIAL_ATTRIBUTE_LABELS[key]}</span>
                <span className="text-[11px] text-secondary">
                  {cur} → {cur + 1}
                </span>
              </button>
            )
          })}
        </div>

        {selected === 'vigor' ? (
          <p className="rounded border border-secondary/35 bg-secondary/10 px-3 py-2 text-xs text-on-surface">
            Recálculo automático: aumentar <strong>Vigor</strong> recalcula seu HP máximo e adiciona <strong>+1 HP atual</strong>.
          </p>
        ) : null}
        {selected === manaAttr && usesMana ? (
          <p className="rounded border border-secondary/35 bg-secondary/10 px-3 py-2 text-xs text-on-surface">
            Recálculo automático: aumentar <strong>{OFFICIAL_ATTRIBUTE_LABELS[manaAttr]}</strong> recalcula {resources.manaLabel} no máximo e adiciona <strong>+1 atual</strong>.
          </p>
        ) : null}

        <div className="flex justify-end gap-2 border-t border-outline-variant/35 pt-3">
          <button type="button" className="btn-secondary text-xs" onClick={onClose}>
            Cancelar
          </button>
          <button type="button" className="btn-primary text-xs" disabled={busy} onClick={() => void confirm()}>
            {busy ? 'Aplicando…' : `Aplicar +1 em ${OFFICIAL_ATTRIBUTE_LABELS[selected]}`}
          </button>
        </div>
      </div>
    </div>
  )
}

function SpendAptitudeModal({
  character,
  onClose,
}: {
  character: ProfileCharacterSummary
  onClose: () => void
}) {
  const qc = useQueryClient()
  const { push } = useToast()
  const { compendium } = useCompendium()
  const rawOptions = (() => {
    if (compendium.aptitudes && compendium.aptitudes.length > 0) {
      const seen = new Set<string>()
      const mapped: Array<{ key: string; label: string }> = []
      for (const a of compendium.aptitudes) {
        const canonical = canonicalizeAptitudeKey(a.itemKey || a.name)
        if (!canonical || seen.has(canonical)) continue
        seen.add(canonical)
        mapped.push({ key: canonical, label: a.name || OFFICIAL_APTITUDE_LABELS[canonical] })
      }
      if (mapped.length > 0) return mapped
    }
    return FALLBACK_APTITUDES
  })()

  const stats = character.balanceStats ?? {}
  const options = rawOptions.filter((opt) => Math.trunc(stats[opt.key] ?? 0) < MAX_APTITUDE_DOTS)
  const [selected, setSelected] = useState(options[0]?.key ?? 'prontidao')
  const [busy, setBusy] = useState(false)
  const effectiveSelected = options.some((opt) => opt.key === selected)
    ? selected
    : (options[0]?.key ?? '')

  async function confirm() {
    if (busy || !effectiveSelected) return
    setBusy(true)
    try {
      const updated = await api.spendCharacterPendingReward(character.id, {
        kind: 'aptitude',
        aptitudeKey: effectiveSelected,
      })
      mergeCharacterIntoProfileCache(qc, updated)
      void qc.invalidateQueries({ queryKey: playerQueryKeys.profile })
      push('+1 ponto de aptidão aplicado.', 'success')
      onClose()
    } catch (err) {
      push(err instanceof Error ? err.message : 'Falha ao aplicar ponto de aptidão.', 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="card-surface w-full max-w-md space-y-4 p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex items-start justify-between gap-2 border-b border-outline-variant/40 pb-3">
          <div>
            <p className="font-label-sm text-[10px] text-secondary uppercase">Evolução de Personagem</p>
            <h2 className="font-serif text-lg text-on-surface">Distribuir +1 Ponto de Aptidão</h2>
          </div>
          <button type="button" className="btn-secondary px-2 py-1 text-xs" onClick={onClose}>
            Fechar
          </button>
        </header>

        <label className="block text-xs uppercase text-on-surface-variant">
          Escolha a Aptidão
          <select
            className="input-feudal mt-1 w-full normal-case"
            value={effectiveSelected}
            onChange={(e) => setSelected(e.target.value)}
          >
            {options.map((opt) => {
              const cur = Math.trunc(stats[opt.key] ?? 0)
              return (
                <option key={opt.key} value={opt.key}>
                  {opt.label} · {cur} para {cur + 1}
                </option>
              )
            })}
          </select>
        </label>

        <div className="flex justify-end gap-2 border-t border-outline-variant/35 pt-3">
          <button type="button" className="btn-secondary text-xs" onClick={onClose}>
            Cancelar
          </button>
          <button type="button" className="btn-primary text-xs" disabled={busy} onClick={() => void confirm()}>
            {busy ? 'Aplicando…' : 'Confirmar +1 Aptidão'}
          </button>
        </div>
      </div>
    </div>
  )
}

function SpendSubclassModal({
  character,
  slot,
  onClose,
}: {
  character: ProfileCharacterSummary
  slot: 'primary' | 'secondary'
  onClose: () => void
}) {
  const qc = useQueryClient()
  const { push } = useToast()
  const { compendium } = useCompendium()
  const [busy, setBusy] = useState(false)
  const characterClass = resolveCharacterClass(character)
  const sub1Level = compendium.rules.subclassLevel ?? 5
  const sub2Level = compendium.rules.secondarySubclassLevel ?? 10

  async function handleSelect(_slot: 'primary' | 'secondary', subclassName: string) {
    if (busy) return
    setBusy(true)
    try {
      const updated = await api.spendCharacterPendingReward(character.id, {
        kind: slot === 'primary' ? 'primary_subclass' : 'secondary_subclass',
        subclass: subclassName,
      })
      mergeCharacterIntoProfileCache(qc, updated)
      void qc.invalidateQueries({ queryKey: playerQueryKeys.profile })
      push(`${slot === 'primary' ? '1ª' : '2ª'} Subclasse definida: ${subclassName}.`, 'success')
      onClose()
    } catch (err) {
      push(err instanceof Error ? err.message : 'Não foi possível definir a subclasse.', 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="card-surface max-h-[90vh] w-full max-w-2xl space-y-4 overflow-y-auto p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex items-start justify-between gap-2 border-b border-outline-variant/40 pb-3">
          <div>
            <p className="font-label-sm text-[10px] text-secondary uppercase">
              {slot === 'primary' ? 'Marco do Nível 5' : 'Marco do Nível 10'}
            </p>
            <h2 className="font-serif text-lg text-on-surface">
              Escolher {slot === 'primary' ? '1ª Subclasse' : '2ª Subclasse'}
            </h2>
          </div>
          <button type="button" className="btn-secondary px-2 py-1 text-xs" onClick={onClose}>
            Fechar
          </button>
        </header>

        {characterClass ? (
          <SubclassSelectorPanel
            character={character}
            characterClass={characterClass}
            sub1Level={sub1Level}
            sub2Level={sub2Level}
            selectedPrimary={character.subclass ?? null}
            selectedSecondary={character.secondarySubclass ?? null}
            activeSlot={slot}
            busy={busy}
            compact
            onSelect={(s, name) => void handleSelect(s, name)}
          />
        ) : (
          <p className="text-xs text-on-surface-variant">
            Defina uma classe para visualizar as subclasses elegíveis.
          </p>
        )}
      </div>
    </div>
  )
}
