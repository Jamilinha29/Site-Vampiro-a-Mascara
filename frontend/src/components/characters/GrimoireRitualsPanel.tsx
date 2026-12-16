import { useMemo, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { api } from '../../services/api'
import { useToast } from '../ui/useToast'
import {
  analyzeSpellRitual,
  checkRitualComponentsInInventory,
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

const FALLBACK_RITUALS: AnalyzedRitual[] = [
  analyzeSpellRitual({
    id: 'rito-circulo-protecao',
    name: 'Círculo de Proteção',
    groupName: 'Rituais',
    description: 'Ritual com componentes e recitação exata (sal e velas) que repele presenças profanas. Custo: 2.',
  }),
  analyzeSpellRitual({
    id: 'magia-centelha-arcana',
    name: 'Centelha Arcana',
    groupName: 'Magia Arcana',
    description: 'Disparo imediato de energia arcana pura. Custo: 1.',
  }),
  analyzeSpellRitual({
    id: 'rito-bencao-alvorada',
    name: 'Bênção da Alvorada',
    groupName: 'Fé Ritual',
    description: 'Oração consagrada com incenso e recitação exata para aliviar aflições. Custo: 2.',
  }),
]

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

  const { data: catalogMagic = [] } = useQuery({
    queryKey: ['catalog-reference', 'magic'],
    queryFn: () => api.listReferenceCatalog('magic', { includeProposed: true }),
  })

  const spells = useMemo(() => {
    const analyzed = catalogMagic.map((entry) =>
      analyzeSpellRitual({
        id: entry.id,
        itemKey: entry.itemKey,
        name: entry.name,
        description: entry.description,
        groupName: entry.groupName,
        metadata: entry.metadata,
      }),
    )
    return analyzed.length > 0 ? analyzed : FALLBACK_RITUALS
  }, [catalogMagic])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return spells
      .filter((s) => {
        if (!q) return true
        return (
          s.name.toLowerCase().includes(q) ||
          s.school.toLowerCase().includes(q) ||
          s.description.toLowerCase().includes(q)
        )
      })
      .filter((s) => {
        if (!onlyReady) return true
        return checkRitualComponentsInInventory(character.inventory, s).ok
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

  const visibleList = compact ? filtered.slice(0, 6) : filtered

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-label-sm text-xs tracking-wider text-secondary uppercase">
            Grimório & Rituais ({spells.length})
          </h3>
          {!compact ? (
            <p className="mt-0.5 text-xs text-on-surface-variant">
              Checagem automática de Componentes rituais no inventário, desconto da reserva e rolagem direta.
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

      {visibleList.length === 0 ? (
        <p className="text-xs text-on-surface-variant">
          Nenhuma magia ou ritual encontrado com os filtros atuais.
        </p>
      ) : (
        <ul className={`grid gap-2.5 ${compact ? 'grid-cols-1' : 'sm:grid-cols-2 lg:grid-cols-3'}`}>
          {visibleList.map((ritual) => {
            const comp = checkRitualComponentsInInventory(character.inventory, ritual)
            const blockedByComponent = ritual.requiresComponents && !comp.ok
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
                  {ritual.requiresComponents ? (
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
                  disabled={disabled || blockedByComponent || castMutation.isPending}
                  onClick={() => castMutation.mutate(ritual)}
                >
                  {blockedByComponent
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
