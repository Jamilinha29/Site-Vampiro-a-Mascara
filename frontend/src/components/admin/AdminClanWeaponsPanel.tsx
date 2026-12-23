import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../../services/api'
import { foldLookup, type ClanWeaponLink } from '../../lib/valdombraRules'
import { useToast } from '../ui/useToast'

/**
 * Painel de armas representativas de clãs, ordens e facções (Seção 13.8).
 */
export function AdminClanWeaponsPanel() {
  const qc = useQueryClient()
  const { push } = useToast()
  const [clanKey, setClanKey] = useState('')
  const [weaponEntityId, setWeaponEntityId] = useState('')
  const [note, setNote] = useState('')
  const [selectedLegacyIds, setSelectedLegacyIds] = useState<string[]>([])

  const rulesQuery = useQuery({
    queryKey: ['campaign-rules'],
    queryFn: () => api.adminGetRules(),
  })
  const clansQuery = useQuery({
    queryKey: ['admin-reference', 'vampire_clan'],
    queryFn: () => api.adminListReference('vampire_clan'),
  })
  const equipmentQuery = useQuery({
    queryKey: ['admin-entities', 'equipment'],
    queryFn: () => api.adminListEntities('equipment'),
  })
  const legacyPreviewQuery = useQuery({
    queryKey: ['admin-clan-weapons-legacy-preview'],
    queryFn: () => api.adminPreviewLegacyClanWeapons(),
  })

  const links = useMemo(() => rulesQuery.data?.clanWeaponLinks ?? [], [rulesQuery.data?.clanWeaponLinks])
  const clans = useMemo(() => clansQuery.data ?? [], [clansQuery.data])
  const equipment = useMemo(() => equipmentQuery.data ?? [], [equipmentQuery.data])
  const linkIdentity = (link: ClanWeaponLink) =>
    `${link.originType ?? 'vampire_clan'}:${foldLookup(link.clanKey || link.clanName)}`

  const saveLinksMutation = useMutation({
    mutationFn: (nextLinks: ClanWeaponLink[]) => {
      const r = rulesQuery.data
      if (!r || rulesQuery.isError || rulesQuery.isLoading) {
        throw new Error('Regras da campanha ainda não carregadas.')
      }
      return api.adminSaveRules({
        expectedVersion: r.version,
        maxLevel: r.maxLevel,
        subclassLevel: r.subclassLevel,
        secondarySubclassLevel: r.secondarySubclassLevel,
        startingXp: r.startingXp,
        shopBudgetCopper: r.shopBudgetCopper,
        era: r.era,
        allowEpochDependent: r.allowEpochDependent,
        allowLevelZero: r.allowLevelZero,
        initiativeRule: r.initiativeRule,
        combatTurnOrderMode: r.combatTurnOrderMode,
        defaultTimeZone: r.defaultTimeZone,
        enabledOptionalGroups: r.enabledOptionalGroups,
        clanWeaponLinks: nextLinks,
        decision: 'keep-existing',
      })
    },
    onSuccess: () => {
      setClanKey('')
      setWeaponEntityId('')
      setNote('')
      void qc.invalidateQueries({ queryKey: ['campaign-rules'] })
      void qc.invalidateQueries({ queryKey: ['compendium'] })
      void qc.invalidateQueries({ queryKey: ['admin-clan-weapons-legacy-preview'] })
      push('Vínculos de arma representativa de clã atualizados.', 'success')
    },
    onError: (e: Error) => push(e.message || 'Falha ao salvar vínculo.', 'error'),
  })

  const grantLegacyMutation = useMutation({
    mutationFn: (ids: string[]) => api.adminGrantLegacyClanWeapons(ids),
    onSuccess: (res) => {
      setSelectedLegacyIds([])
      void qc.invalidateQueries({ queryKey: ['admin-clan-weapons-legacy-preview'] })
      void qc.invalidateQueries({ queryKey: ['me-profile'] })
      push(
        res.granted.length > 0
          ? `${res.granted.length} arma(s) entregue(s) ao inventário das fichas legadas.`
          : 'Nenhuma concessão nova aplicada.',
        res.granted.length > 0 ? 'success' : 'info',
      )
    },
    onError: (e: Error) => push(e.message || 'Falha ao conceder armas ao legado.', 'error'),
  })

  function handleAddLink() {
    const clan = clans.find((c) => (c.itemKey || c.name) === clanKey)
    const weapon = equipment.find((e) => e.id === weaponEntityId)
    if (!clan || !weapon) return
    const nextItem: ClanWeaponLink = {
      originType: 'vampire_clan',
      clanKey: clan.itemKey || foldLookup(clan.name),
      clanName: clan.name,
      weaponEntityId: weapon.id,
      weaponName: weapon.name,
      active: true,
      handsText: weapon.handsText || undefined,
      note: note.trim() || undefined,
      updatedAt: new Date().toISOString(),
    }
    const filtered = links.filter((link) => linkIdentity(link) !== linkIdentity(nextItem))
    saveLinksMutation.mutate([...filtered, nextItem])
  }

  const pendingLegacy = (legacyPreviewQuery.data?.candidates ?? []).filter((c) => !c.alreadyGranted)

  return (
    <div className="space-y-4">
      <section className="mesa-panel space-y-3 p-4 sm:p-5">
        <div>
          <h2 className="font-serif text-lg text-text-primary">Armas representativas</h2>
          <p className="mt-1 text-xs text-text-secondary">
            As associações aprovadas de clãs, ordens e facções entregam uma arma sem custo e sem equipá-la. Use a lista para ativar ou desativar cada vínculo.
          </p>
          {rulesQuery.isError ? (
            <div role="alert" className="mt-2 flex flex-wrap items-center gap-2 rounded border border-error/50 bg-error/10 px-3 py-2 text-xs text-error">
              <span>Não foi possível carregar as regras da campanha para editar armas representativas.</span>
              <button type="button" className="btn-secondary text-xs" onClick={() => void rulesQuery.refetch()}>
                Tentar novamente
              </button>
            </div>
          ) : null}
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-xs uppercase text-text-secondary">
            Clã vampírico (vínculo personalizado)
            <select
              aria-label="Clã vampírico"
              className="input-feudal mt-1 w-full text-xs normal-case"
              value={clanKey}
              onChange={(e) => setClanKey(e.target.value)}
            >
              <option value="">Selecionar clã…</option>
              {clans.map((c) => (
                <option key={c.id} value={c.itemKey || c.name}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>

          <label className="text-xs uppercase text-text-secondary lg:col-span-2">
            Arma do catálogo (Equipamentos)
            <select
              aria-label="Arma representativa do catálogo"
              className="input-feudal mt-1 w-full text-xs normal-case"
              value={weaponEntityId}
              onChange={(e) => setWeaponEntityId(e.target.value)}
            >
              <option value="">Selecionar equipamento…</option>
              {equipment.map((eq) => (
                <option key={eq.id} value={eq.id}>
                  {eq.name}
                  {eq.handsText ? ` · ${eq.handsText}` : ''}
                  {eq.rarity ? ` · ${eq.rarity}` : ''}
                </option>
              ))}
            </select>
          </label>

          <label className="text-xs uppercase text-text-secondary">
            Nota estética (opcional)
            <input
              className="input-feudal mt-1 w-full text-xs normal-case"
              placeholder="Ex: Selo do clã na guarda"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            className="btn-primary text-xs"
            disabled={!clanKey || !weaponEntityId || saveLinksMutation.isPending}
            onClick={handleAddLink}
          >
            {saveLinksMutation.isPending ? 'Salvando…' : 'Salvar vínculo ativo'}
          </button>
        </div>

        {links.length === 0 ? (
          <p className="rounded border border-outline-variant/30 bg-surface-container-lowest/40 p-3 text-xs text-text-secondary">
            Nenhum vínculo disponível.
          </p>
        ) : (
          <ul className="space-y-2 text-xs">
            {links.map((link) => (
              <li
                key={linkIdentity(link)}
                className="flex flex-wrap items-center justify-between gap-2 rounded border border-outline-variant/35 bg-surface-container-low/40 px-3 py-2"
              >
                <div>
                  <span className="font-serif text-sm font-semibold text-on-surface">{link.clanName}</span>
                  <span className="ml-2 text-[10px] uppercase text-text-muted">
                    {link.originType === 'mortal_order'
                      ? 'Ordem mortal'
                      : link.originType === 'playable_faction'
                        ? 'Facção'
                        : 'Clã vampírico'}
                    {link.builtIn ? ' · padrão aprovado' : ''}
                  </span>
                  <span className="mx-2 text-outline">→</span>
                  <span className="text-secondary">{link.weaponName}</span>
                  {link.weaponRarity ? <span className="ml-2 text-text-muted">({link.weaponRarity})</span> : null}
                  {link.handsText ? <span className="ml-2 text-text-muted">({link.handsText})</span> : null}
                  {link.note ? <p className="text-[11px] text-text-secondary">{link.note}</p> : null}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    className="btn-secondary px-2 py-0.5 text-[11px]"
                    disabled={saveLinksMutation.isPending}
                    onClick={() =>
                      saveLinksMutation.mutate(
                        links.map((item) =>
                          linkIdentity(item) === linkIdentity(link) ? { ...item, active: !item.active } : item,
                        ),
                      )
                    }
                  >
                    {link.active ? 'Ativo · Desativar' : 'Inativo · Ativar'}
                  </button>
                  <button
                    type="button"
                    className="btn-ghost px-2 py-0.5 text-[11px] text-primary"
                    disabled={saveLinksMutation.isPending}
                    onClick={() =>
                      saveLinksMutation.mutate(
                        link.builtIn
                          ? links.map((item) =>
                              linkIdentity(item) === linkIdentity(link) ? { ...item, active: false } : item,
                            )
                          : links.filter((item) => linkIdentity(item) !== linkIdentity(link)),
                      )
                    }
                  >
                    Remover
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mesa-panel space-y-3 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-serif text-base text-text-primary">Prévia de concessões para fichas legadas</h3>
            <p className="text-xs text-text-secondary">
              Fichas antigas sem registro prévio de arma do clã. Nada é concedido sem sua seleção explícita.
            </p>
          </div>
          <button
            type="button"
            className="btn-primary text-xs"
            disabled={selectedLegacyIds.length === 0 || grantLegacyMutation.isPending}
            onClick={() => grantLegacyMutation.mutate(selectedLegacyIds)}
          >
            {grantLegacyMutation.isPending
              ? 'Entregando…'
              : `Conceder selecionadas (${selectedLegacyIds.length})`}
          </button>
        </div>

        {pendingLegacy.length === 0 ? (
          <p className="text-xs text-text-secondary">Nenhuma ficha legada pendente para os vínculos ativos.</p>
        ) : (
          <ul className="space-y-1.5 text-xs">
            {pendingLegacy.map((cand) => {
              const checked = selectedLegacyIds.includes(cand.characterId)
              return (
                <li
                  key={cand.characterId}
                  className="flex flex-wrap items-center justify-between gap-2 rounded border border-outline-variant/30 px-3 py-2"
                >
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setSelectedLegacyIds((prev) =>
                          checked ? prev.filter((id) => id !== cand.characterId) : [...prev, cand.characterId],
                        )
                      }
                    />
                    <span className="font-semibold text-on-surface">{cand.characterName}</span>
                    <span className="text-text-secondary">
                      ({cand.ownerName}) · {cand.clan} → {cand.weaponName}
                    </span>
                  </label>
                  {cand.hasMatchingCopyInInventory ? (
                    <span className="text-[11px] text-secondary">Já tem peça igual na bolsa</span>
                  ) : null}
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </div>
  )
}
