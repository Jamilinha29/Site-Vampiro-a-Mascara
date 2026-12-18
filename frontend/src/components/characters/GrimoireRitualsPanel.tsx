import { useMemo, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { api } from '../../services/api'
import { useToast } from '../ui/useToast'
import { resolveCharacterClass } from '../../lib/characterOptions'
import {
  analyzeSpellRitual,
  canAccessGrimoireTab,
  checkRitualComponentsInInventory,
  isGrimoireEntryAllowedForCharacter,
  type AnalyzedRitual,
} from '../../lib/valdombraRules'
import type { ProfileCharacterSummary } from '../../types/profile'

type Props = {
  character: ProfileCharacterSummary
  sessionId?: string
  compact?: boolean
  disabled?: boolean
  onCharacterUpdated?: (updated: ProfileCharacterSummary) => void
}

export function GrimoireRitualsPanel({
  character,
  sessionId,
  compact = false,
  disabled = false,
  onCharacterUpdated,
}: Props) {
  const { push } = useToast()
  const [search, setSearch] = useState('')
  const [onlyReady, setOnlyReady] = useState(false)
  const resolvedClass = resolveCharacterClass(character)
  const canAccess = canAccessGrimoireTab({
    species: character.species,
    characterClass: resolvedClass,
    subclass: character.subclass,
    secondarySubclass: character.secondarySubclass,
    otherSpeciesType: character.identity?.otherSpeciesType ?? null,
  })

  const { data: grimoireData, isLoading } = useQuery({
    queryKey: ['character-grimoire', character.id, resolvedClass, character.species, character.identity?.faith ?? ''],
    queryFn: () => api.getCharacterGrimoire(character.id),
    enabled: Boolean(character.id) && canAccess,
  })

  const spells = useMemo(() => {
    if (grimoireData && grimoireData.accessible === false) return []
    const entries = grimoireData?.entries ?? []
    const out: Array<{
      ritual: AnalyzedRitual
      rarity: string
      lockedByLevel: boolean
      requiredLevel: number
      lockReason?: string
    }> = []
    for (const entry of entries) {
      const meta = (entry.metadata ?? {}) as Record<string, unknown>
      const metaRarity = String(meta.Raridade ?? meta.raridade ?? meta.rarity ?? 'comum')
      const metaMagicType = String(entry.magicType ?? meta.magicType ?? meta['Tipo de Magia'] ?? '')
      const metaCooldown = String(meta.cooldownText ?? meta.cooldown ?? '')
      const check = isGrimoireEntryAllowedForCharacter(
        {
          name: entry.name,
          groupName: entry.groupName || metaMagicType || entry.kind,
          category: entry.kind,
          kind: entry.kind,
          description: entry.description,
          suggestedClass: entry.suggestedClass,
          className: entry.className,
          magicType: entry.magicType,
          restrictionText: entry.restrictionText,
          metadata: meta,
        },
        {
          species: character.species,
          clan: character.clan,
          characterClass: resolvedClass,
          subclass: character.subclass,
          secondarySubclass: character.secondarySubclass,
          religion: character.identity?.faith ?? null,
          otherSpeciesType: character.identity?.otherSpeciesType ?? character.identity?.lineageCondition ?? null,
          level: character.level,
        },
      )
      if (!check.visible) continue
      out.push({
        ritual: analyzeSpellRitual({
          id: entry.id,
          itemKey: entry.itemKey || entry.id,
          name: entry.name,
          description: entry.description,
          groupName: entry.groupName || metaMagicType || entry.kind,
          metadata: {
            ...meta,
            ...(metaMagicType ? { magicType: metaMagicType } : {}),
            ...(metaCooldown ? { cooldownText: metaCooldown } : {}),
            rarity: metaRarity,
          },
        }),
        rarity: metaRarity || 'comum',
        lockedByLevel: entry.lockedByLevel ?? check.lockedByLevel,
        requiredLevel: entry.requiredLevel ?? check.requiredLevel,
        lockReason: entry.lockReason ?? check.reason,
      })
    }
    return out
  }, [
    grimoireData,
    character.species,
    character.clan,
    character.level,
    character.subclass,
    character.secondarySubclass,
    character.identity?.faith,
    character.identity?.otherSpeciesType,
    character.identity?.lineageCondition,
    resolvedClass,
  ])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return spells
      .filter(({ ritual }) => {
        if (!q) return true
        return (
          ritual.name.toLowerCase().includes(q) ||
          ritual.school.toLowerCase().includes(q) ||
          ritual.description.toLowerCase().includes(q)
        )
      })
      .filter(({ ritual, lockedByLevel }) => {
        if (!onlyReady) return true
        return !lockedByLevel && checkRitualComponentsInInventory(character.inventory, ritual).ok
      })
  }, [spells, search, onlyReady, character.inventory])

  const castMutation = useMutation({
    mutationFn: (ritual: AnalyzedRitual) =>
      api.castCharacterRitual(character.id, {
        spellId: ritual.id,
        spellName: ritual.name,
        sessionId,
      }),
    onSuccess: (res) => {
      onCharacterUpdated?.(res.character)
      push(res.summary, 'success')
    },
    onError: (err: Error) => {
      push(err.message || 'Não foi possível conjurar.', 'error')
    },
  })

  if (!canAccess) return null

  const visibleList = compact ? filtered.slice(0, 6) : filtered

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-label-sm text-xs tracking-wider text-secondary uppercase">
            Grimório · {spells.length} disponíveis
          </h3>
          {!compact ? (
            <p className="mt-0.5 text-xs text-on-surface-variant">
              Exibe apenas magias, preces e ritos compatíveis com sua classe, espécie e religião, com checagem automática de componentes na bolsa.
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            aria-label="Buscar magia ou ritual"
            className="input-feudal w-44 py-1 pl-2 text-xs normal-case"
            placeholder="Buscar magia ou rito…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-on-surface-variant">
            <input
              type="checkbox"
              checked={onlyReady}
              onChange={(e) => setOnlyReady(e.target.checked)}
            />
            Apenas prontos
          </label>
        </div>
      </div>

      {isLoading ? (
        <p className="text-xs text-on-surface-variant">Carregando registros do Grimório…</p>
      ) : visibleList.length === 0 ? (
        <p className="text-xs text-on-surface-variant">
          Nenhuma magia ou ritual compatível encontrado no Grimório.
        </p>
      ) : (
        <ul className={`grid gap-2.5 ${compact ? 'grid-cols-1' : 'sm:grid-cols-2 lg:grid-cols-3'}`}>
          {visibleList.map(({ ritual, lockedByLevel, requiredLevel, lockReason }) => {
            const comp = checkRitualComponentsInInventory(character.inventory, ritual)
            const blockedByLevel = lockedByLevel
            const blockedByComponent = ritual.requiresComponents && !comp.ok
            const locked = blockedByLevel || blockedByComponent
            return (
              <li
                key={ritual.id}
                className="flex flex-col justify-between gap-2 rounded-lg border border-outline-variant/35 bg-surface-container-low/45 p-3"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-start justify-between gap-1.5">
                    <p className="font-serif text-sm font-semibold text-on-surface">{ritual.name}</p>
                    <span className="rounded border border-secondary/45 bg-secondary/10 px-1.5 py-0.5 text-[10px] font-semibold text-secondary">
                      -{ritual.resourceCost} {ritual.resourceLabel}
                    </span>
                  </div>
                  <p className="text-[10px] uppercase tracking-wider text-on-surface-variant">
                    {ritual.school}
                  </p>
                  {ritual.description ? (
                    <p className="text-xs leading-relaxed text-on-surface-variant line-clamp-3">
                      {ritual.description}
                    </p>
                  ) : null}
                  {blockedByLevel ? (
                    <p className="mt-1 inline-flex items-center gap-1 rounded border border-primary/50 bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary">
                      <span className="material-symbols-outlined text-[12px]" aria-hidden="true">lock</span>
                      {lockReason || `Libera no Nível ${requiredLevel}`}
                    </p>
                  ) : ritual.requiresComponents ? (
                    <p
                      className={`mt-1 inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium ${
                        comp.ok
                          ? 'border border-success/45 bg-success/10 text-success'
                          : 'border border-primary/50 bg-primary/10 text-primary'
                      }`}
                    >
                      <span className="material-symbols-outlined text-[12px]" aria-hidden="true">
                        {comp.ok ? 'check_circle' : 'lock'}
                      </span>
                      {comp.ok
                        ? `Componente pronto: ${comp.matchedItem?.name}`
                        : comp.missingLabel || 'Requer Componentes rituais no inventário'}
                    </p>
                  ) : null}
                </div>
                <button
                  type="button"
                  className="btn-primary w-full py-1.5 text-xs"
                  disabled={disabled || locked || castMutation.isPending}
                  onClick={() => castMutation.mutate(ritual)}
                >
                  {blockedByLevel
                    ? `Bloqueado · Nível ${requiredLevel}`
                    : blockedByComponent
                      ? 'Bloqueado · Sem componente'
                      : castMutation.isPending
                        ? 'Conjurando…'
                        : 'Conjurar e Rolar'}
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
