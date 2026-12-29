import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { SessionHandout } from '../../types/sessionsAndCatalog'
import { api } from '../../services/api'
import { adminQueryKeys } from '../../lib/queryKeys'
import {
  FOG_OF_WAR_MONSTER_FIELDS,
  FOG_OF_WAR_NPC_FIELDS,
  type FogOfWarFieldKey,
} from '../../lib/rpgRulesEngine'
import { useToast } from '../ui/useToast'

type Props = {
  sessionId: string
  live: boolean
  handout: SessionHandout
}

export function MesaFogOfWarPanel({ sessionId, live, handout }: Props) {
  const qc = useQueryClient()
  const { push } = useToast()
  const [kindTab, setKindTab] = useState<'npc' | 'monster'>('npc')
  const [search, setSearch] = useState('')
  const [noteCategory, setNoteCategory] = useState<'locais' | 'pistas'>('pistas')
  const [noteTitle, setNoteTitle] = useState('')
  const [noteContent, setNoteContent] = useState('')
  const [excerpt, setExcerpt] = useState('')

  const { data: npcs = [] } = useQuery({
    queryKey: adminQueryKeys.entities('npc'),
    queryFn: () => api.adminListEntities('npc'),
  })
  const { data: monsters = [] } = useQuery({
    queryKey: adminQueryKeys.entities('monster'),
    queryFn: () => api.adminListEntities('monster'),
  })

  const revealMutation = useMutation({
    mutationFn: (payload: { entityId: string; fieldKey: FogOfWarFieldKey; reveal: boolean; customContent?: string }) =>
      api.adminRevealEntityField(sessionId, payload),
    onSuccess: (res) => {
      qc.setQueryData(adminQueryKeys.mesaHandout(sessionId), res.handout)
      void qc.invalidateQueries({ queryKey: adminQueryKeys.entities(kindTab) })
      void qc.invalidateQueries({ queryKey: ['session-live-state', sessionId] })
      void qc.invalidateQueries({ queryKey: ['admin-session-actions', sessionId] })
      push(
        res.revealed
          ? 'Informação destrancada e salva no Diário do Grupo.'
          : 'Informação ocultada novamente pela Névoa.',
        'success',
      )
    },
    onError: (err: Error) => push(err.message || 'Falha ao alternar revelação.', 'error'),
  })

  const addJournalMutation = useMutation({
    mutationFn: () =>
      api.adminAddGroupJournalEntry(sessionId, {
        category: noteCategory,
        title: noteTitle.trim(),
        content: noteContent.trim(),
      }),
    onSuccess: (res) => {
      qc.setQueryData(adminQueryKeys.mesaHandout(sessionId), res.handout)
      void qc.invalidateQueries({ queryKey: ['session-live-state', sessionId] })
      setNoteTitle('')
      setNoteContent('')
      push('Entrada adicionada ao Diário Descoberto do Grupo.', 'success')
    },
    onError: (err: Error) => push(err.message || 'Falha ao salvar entrada.', 'error'),
  })

  const sceneIds = useMemo(() => {
    const ids = new Set<string>()
    for (const n of handout.sceneNpcs ?? []) ids.add(n.entityId)
    for (const t of handout.sceneThreats ?? []) ids.add(t.entityId)
    return ids
  }, [handout.sceneNpcs, handout.sceneThreats])

  const list = useMemo(() => {
    const raw = kindTab === 'npc' ? npcs : monsters
    const q = search.trim().toLowerCase()
    return raw
      .filter((e) => !q || e.name.toLowerCase().includes(q) || e.description.toLowerCase().includes(q))
      .sort((a, b) => Number(sceneIds.has(b.id)) - Number(sceneIds.has(a.id)))
      .slice(0, 12)
  }, [kindTab, npcs, monsters, search, sceneIds])

  const fields = kindTab === 'npc' ? FOG_OF_WAR_NPC_FIELDS : FOG_OF_WAR_MONSTER_FIELDS

  return (
    <section className="mesa-panel space-y-3 p-3.5 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-label-sm text-xs text-secondary uppercase">
            Névoa de Informação · Revelação Progressiva
          </h2>
          <p className="mt-0.5 text-xs text-on-surface-variant">
            Clique nos cadeados para destrancar segredos de NPCs ou fraquezas/Fase 2 de Monstros no Diário do Grupo.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            className={`btn-secondary px-2.5 py-1 text-xs ${kindTab === 'npc' ? 'border-secondary text-secondary' : ''}`}
            onClick={() => setKindTab('npc')}
          >
            NPCs ({npcs.length})
          </button>
          <button
            type="button"
            className={`btn-secondary px-2.5 py-1 text-xs ${kindTab === 'monster' ? 'border-secondary text-secondary' : ''}`}
            onClick={() => setKindTab('monster')}
          >
            Monstros ({monsters.length})
          </button>
        </div>
      </div>

      <label className="block text-xs text-on-surface-variant">
        Trecho a revelar
        <input
          aria-label="Trecho a revelar ao grupo"
          className="input-feudal mt-1 w-full py-1.5 pl-2.5 text-xs normal-case"
          placeholder="Ex.: Fogo intenso. Vazio revela ou oculta o campo inteiro."
          value={excerpt}
          onChange={(e) => setExcerpt(e.target.value)}
        />
      </label>
      <input
        aria-label="Filtrar NPCs ou Monstros na Névoa"
        className="input-feudal w-full py-1.5 pl-2.5 text-xs normal-case"
        placeholder={`Buscar ${kindTab === 'npc' ? 'NPC' : 'Monstro'} para revelar campos…`}
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />

      {list.length === 0 ? (
        <p className="text-xs text-on-surface-variant">Nenhum registro encontrado.</p>
      ) : (
        <ul className="grid gap-2 md:grid-cols-2">
          {list.map((entity) => {
            const unlockedSet = new Set<string>([
              ...(entity.revealedFields ?? []),
              ...(handout.revealedFields?.[entity.id] ?? []),
            ])
            const inScene = sceneIds.has(entity.id)
            return (
              <li
                key={entity.id}
                className="rounded border border-outline-variant/35 bg-surface-container-low/45 p-2.5 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="font-serif text-sm text-on-surface">{entity.name}</p>
                  {inScene ? (
                    <span className="rounded border border-secondary/45 bg-secondary/10 px-1.5 py-0.5 text-[10px] text-secondary">
                      Em cena
                    </span>
                  ) : null}
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {fields.map((f) => {
                    const isUnlocked = unlockedSet.has(f.key)
                    return (
                      <button
                        key={f.key}
                        type="button"
                        disabled={!live || revealMutation.isPending}
                        aria-pressed={isUnlocked}
                        title={
                          isUnlocked
                            ? `${f.label}: visível para jogadores (clique para ocultar)`
                            : `${f.label}: bloqueado pela Névoa (clique para revelar)`
                        }
                        className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] transition ${
                          isUnlocked
                            ? 'border-success/50 bg-success/15 text-success'
                            : 'border-outline-variant/45 bg-surface text-on-surface-variant hover:border-secondary/60 hover:text-secondary'
                        }`}
                        onClick={() =>
                          revealMutation.mutate({
                            entityId: entity.id,
                            fieldKey: f.key,
                            reveal: excerpt.trim() ? true : !isUnlocked,
                            customContent: excerpt.trim() || undefined,
                          })
                        }
                      >
                        <span className="material-symbols-outlined text-[13px]" aria-hidden="true">
                          {isUnlocked ? 'lock_open' : 'lock'}
                        </span>
                        {f.label}
                      </button>
                    )
                  })}
                </div>
              </li>
            )
          })}
        </ul>
      )}

      {live ? (
        <form
          className="grid gap-2 border-t border-outline-variant/30 pt-3 sm:grid-cols-12"
          onSubmit={(e) => {
            e.preventDefault()
            if (!noteTitle.trim() || !noteContent.trim()) return
            addJournalMutation.mutate()
          }}
        >
          <select
            aria-label="Aba do Diário do Grupo"
            className="input-feudal py-1.5 pl-2 text-xs normal-case sm:col-span-3"
            value={noteCategory}
            onChange={(e) => setNoteCategory(e.target.value as 'locais' | 'pistas')}
          >
            <option value="pistas">Pista descoberta</option>
            <option value="locais">Local descoberto</option>
          </select>
          <input
            aria-label="Título no Diário do Grupo"
            className="input-feudal py-1.5 pl-2 text-xs normal-case sm:col-span-4"
            placeholder="Título — ex: Cripta de Morvain"
            value={noteTitle}
            onChange={(e) => setNoteTitle(e.target.value)}
          />
          <input
            aria-label="Descrição da descoberta"
            className="input-feudal py-1.5 pl-2 text-xs normal-case sm:col-span-3"
            placeholder="Detalhe revelado ao grupo…"
            value={noteContent}
            onChange={(e) => setNoteContent(e.target.value)}
          />
          <button
            type="submit"
            className="btn-secondary text-xs sm:col-span-2"
            disabled={!noteTitle.trim() || !noteContent.trim() || addJournalMutation.isPending}
          >
            Revelar
          </button>
        </form>
      ) : null}
    </section>
  )
}
