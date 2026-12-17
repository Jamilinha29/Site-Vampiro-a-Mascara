import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ATTRIBUTE_KEYS } from '../../lib/characterOptions'
import { api, type SubclassRecommendation } from '../../services/api'
import type { ProfileCharacterSummary } from '../../types/profile'

export type SubclassSlot = 'primary' | 'secondary'

type Props = {
  character: ProfileCharacterSummary
  characterClass: string
  sub1Level: number
  sub2Level: number
  selectedPrimary: string | null
  selectedSecondary: string | null
  activeSlot?: SubclassSlot
  onSelect: (slot: SubclassSlot, subclassName: string) => void | Promise<void>
  busy?: boolean
  compact?: boolean
}

function extractSheetAttributes(balanceStats: Record<string, number> | null | undefined): Record<string, number> {
  const out: Record<string, number> = {}
  if (!balanceStats) return out
  for (const key of ATTRIBUTE_KEYS) {
    const val = balanceStats[key]
    if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
      out[key] = Math.floor(val)
    }
  }
  return out
}

export function SubclassSelectorPanel({
  character,
  characterClass,
  sub1Level,
  sub2Level,
  selectedPrimary,
  selectedSecondary,
  activeSlot: controlledSlot,
  onSelect,
  busy = false,
  compact = false,
}: Props) {
  const canChoosePrimary = character.level >= sub1Level
  const canChooseSecondary = character.level >= sub2Level
  const defaultSlot: SubclassSlot = !selectedPrimary ? 'primary' : canChooseSecondary ? 'secondary' : 'primary'
  const [internalSlot, setInternalSlot] = useState<SubclassSlot>(defaultSlot)
  const slot: SubclassSlot = controlledSlot ?? (canChooseSecondary ? internalSlot : 'primary')
  const [showOther, setShowOther] = useState(false)

  const sheetAttributes = useMemo(
    () => extractSheetAttributes(character.balanceStats),
    [character.balanceStats],
  )
  const attributesKey = useMemo(() => JSON.stringify(sheetAttributes), [sheetAttributes])
  const faith = character.identity?.faith?.trim() || null

  const { data: items = [], isLoading } = useQuery({
    queryKey: ['catalog-subclasses', characterClass, faith ?? '', character.level, attributesKey],
    queryFn: () =>
      api.getCatalogSubclasses(characterClass, {
        faith,
        level: character.level,
        attributes: sheetAttributes,
      }),
    enabled: Boolean(characterClass) && canChoosePrimary,
  })

  const eligibleItems = useMemo(
    () =>
      items.filter(
        (item) =>
          item.religionEligible !== false &&
          (!item.className ||
            item.className.trim().toLowerCase() === characterClass.trim().toLowerCase()),
      ),
    [items, characterClass],
  )
  const focusedItems = useMemo(
    () => eligibleItems.filter((item) => item.focused && item.eligible),
    [eligibleItems],
  )
  const otherItems = useMemo(
    () => eligibleItems.filter((item) => !(item.focused && item.eligible)),
    [eligibleItems],
  )

  const currentSelection = slot === 'primary' ? selectedPrimary : selectedSecondary
  const oppositeSelection = slot === 'primary' ? selectedSecondary : selectedPrimary

  if (!canChoosePrimary) return null

  return (
    <div className="space-y-4">
      {canChooseSecondary && !controlledSlot ? (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setInternalSlot('primary')}
            className={`tab-feudal text-xs ${slot === 'primary' ? 'tab-feudal--active' : ''}`}
          >
            Subclasse I · nível {sub1Level}+{selectedPrimary ? ` · ${selectedPrimary}` : ''}
          </button>
          <button
            type="button"
            onClick={() => setInternalSlot('secondary')}
            className={`tab-feudal text-xs ${slot === 'secondary' ? 'tab-feudal--active' : ''}`}
          >
            Subclasse II · nível {sub2Level}+{selectedSecondary ? ` · ${selectedSecondary}` : ''}
          </button>
        </div>
      ) : null}

      {isLoading ? (
        <p className="text-xs text-on-surface-variant">Calculando afinidade de subclasses para {characterClass}…</p>
      ) : eligibleItems.length === 0 ? (
        <p className="text-xs text-on-surface-variant">
          Nenhuma subclasse compatível com a classe {characterClass} e a religião atual foi encontrada no catálogo.
        </p>
      ) : (
        <>
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="font-label-sm text-xs tracking-wider text-secondary uppercase">
                  Subclasses focadas para seus atributos · {focusedItems.length}
                </h4>
                <p className="mt-0.5 text-[11px] text-on-surface-variant">
                  Ordenadas por afinidade com os atributos desenvolvidos na ficha e compatíveis com sua religião.
                </p>
              </div>
              {faith ? (
                <span className="badge-neutral">Religião: {faith}</span>
              ) : (
                <span className="badge-neutral">Sem religião declarada</span>
              )}
            </div>

            {focusedItems.length === 0 ? (
              <div className="rounded-lg border border-border-subtle bg-bg-inset/50 px-3.5 py-3 text-xs text-on-surface-variant">
                Nenhuma subclasse de {characterClass} atende simultaneamente ao foco de atributos e religião atuais.
                Expanda <strong>Outras subclasses da classe</strong> abaixo para ver os requisitos necessários.
              </div>
            ) : (
              <div className={`grid gap-3 ${compact ? 'sm:grid-cols-1' : 'md:grid-cols-2'}`}>
                {focusedItems.map((item) => (
                  <SubclassCard
                    key={item.name}
                    item={item}
                    selected={currentSelection === item.name}
                    usedInOtherSlot={oppositeSelection === item.name}
                    slot={slot}
                    busy={busy}
                    onPick={() => void onSelect(slot, item.name)}
                  />
                ))}
              </div>
            )}
          </div>

          {otherItems.length > 0 ? (
            <div className="rounded-lg border border-border-subtle bg-bg-inset/40">
              <button
                type="button"
                aria-expanded={showOther}
                onClick={() => setShowOther((v) => !v)}
                className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left text-xs font-semibold text-on-surface transition hover:bg-surface-elevated/60"
              >
                <span className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-base text-secondary" aria-hidden="true">
                    folder_open
                  </span>
                  <span>Outras subclasses elegíveis da classe · {otherItems.length}</span>
                </span>
                <span className="material-symbols-outlined text-base text-on-surface-variant" aria-hidden="true">
                  {showOther ? 'expand_less' : 'expand_more'}
                </span>
              </button>
              {showOther ? (
                <div className={`grid gap-3 border-t border-border-subtle p-3.5 ${compact ? 'sm:grid-cols-1' : 'md:grid-cols-2'}`}>
                  {otherItems.map((item) => (
                    <SubclassCard
                      key={item.name}
                      item={item}
                      selected={currentSelection === item.name}
                      usedInOtherSlot={oppositeSelection === item.name}
                      slot={slot}
                      busy={busy}
                      onPick={() => void onSelect(slot, item.name)}
                    />
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}
        </>
      )}
    </div>
  )
}

function SubclassCard({
  item,
  selected,
  usedInOtherSlot,
  slot,
  busy,
  onPick,
}: {
  item: SubclassRecommendation
  selected: boolean
  usedInOtherSlot: boolean
  slot: SubclassSlot
  busy: boolean
  onPick: () => void
}) {
  const canPick = item.eligible && !usedInOtherSlot && !busy

  return (
    <article
      className={`flex h-full flex-col justify-between gap-3 rounded-lg border p-3.5 transition ${
        selected
          ? 'border-accent-primary bg-accent-primary/12 shadow-[inset_0_0_0_1px_rgba(158,42,43,0.35)]'
          : item.eligible
            ? 'border-border-subtle bg-surface hover:border-border-strong'
            : 'border-border-subtle/70 bg-bg-inset/60 opacity-90'
      }`}
    >
      <div className="space-y-2">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h5 className="font-serif text-base text-on-surface">{item.name}</h5>
            {item.role || item.type ? (
              <p className="text-[11px] text-on-surface-variant">
                {[item.type, item.role].filter(Boolean).join(' · ')}
              </p>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {selected ? (
              <span className="badge-crimson">Selecionada</span>
            ) : item.focused && item.eligible ? (
              <span className="badge-success">Recomendada · {item.matchedScore} pts</span>
            ) : item.eligible ? (
              <span className="badge-neutral">Elegível</span>
            ) : (
              <span className="badge-warning">Requisitos pendentes</span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5 text-[11px]">
          {item.focusAttributeLabels.length > 0 ? (
            <span className="rounded border border-border-subtle bg-bg-inset px-2 py-0.5 text-text-secondary">
              Foco: <strong className="text-on-surface">{item.focusAttributeLabels.join(' · ')}</strong>
            </span>
          ) : null}
          <span
            className={`rounded border px-2 py-0.5 ${
              item.religionEligible
                ? 'border-border-subtle bg-bg-inset text-text-secondary'
                : 'border-danger/40 bg-danger/10 text-danger'
            }`}
          >
            Religião: {item.religion}
          </span>
          {item.unlockLevel != null ? (
            <span className="rounded border border-border-subtle bg-bg-inset px-2 py-0.5 text-text-secondary">
              Nível {item.unlockLevel}+
            </span>
          ) : null}
        </div>

        {item.requirements ? (
          <p className={`text-xs ${item.eligible ? 'text-success' : 'text-on-surface-variant'}`}>
            <span className="font-semibold">Requisitos:</span> {item.requirements}
            {item.eligible ? ' — atendidos' : ''}
          </p>
        ) : null}

        {item.missingRequirements.length > 0 ? (
          <ul className="space-y-1 rounded border border-warning/35 bg-warning/8 px-2.5 py-2 text-[11px] text-warning">
            {item.missingRequirements.map((reason) => (
              <li key={reason} className="flex items-start gap-1.5">
                <span className="material-symbols-outlined text-xs leading-4" aria-hidden="true">info</span>
                <span>{reason}</span>
              </li>
            ))}
          </ul>
        ) : null}

        {item.marco ? (
          <p className="text-xs text-on-surface-variant">
            <strong className="text-secondary">Marco narrativo:</strong> {item.marco}
          </p>
        ) : null}

        {item.specialization ? (
          <p className="text-xs text-on-surface-variant">
            <strong className="text-secondary">Especialização:</strong> {item.specialization}
          </p>
        ) : null}

        {item.skills ? (
          <p className="text-xs text-on-surface-variant">
            <strong className="text-secondary">Habilidades:</strong> {item.skills}
          </p>
        ) : null}

        {!item.marco && !item.skills && item.description ? (
          <p className="text-xs text-on-surface-variant">{item.description}</p>
        ) : null}
      </div>

      <div className="flex items-center justify-end border-t border-border-subtle/70 pt-2.5">
        {usedInOtherSlot ? (
          <span className="text-[11px] text-text-muted">
            Já escolhida na {slot === 'primary' ? 'Subclasse II' : 'Subclasse I'}
          </span>
        ) : selected ? (
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-accent-primary-hover">
            <span className="material-symbols-outlined text-sm" aria-hidden="true">check_circle</span>
            Ativa na {slot === 'primary' ? 'Subclasse I' : 'Subclasse II'}
          </span>
        ) : (
          <button
            type="button"
            disabled={!canPick}
            onClick={onPick}
            className={canPick ? (item.focused ? 'btn-primary px-3 py-1.5 text-xs' : 'btn-secondary px-3 py-1.5 text-xs') : 'btn-secondary cursor-not-allowed px-3 py-1.5 text-xs opacity-50'}
          >
            {item.eligible
              ? `Escolher para Subclasse ${slot === 'primary' ? 'I' : 'II'}`
              : 'Requisitos pendentes'}
          </button>
        )}
      </div>
    </article>
  )
}
