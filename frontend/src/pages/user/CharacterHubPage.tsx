import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useLocation, NavLink, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useEffect, useRef, useState } from 'react'
import { CharacterResourceBars } from '../../components/characters/CharacterResourceBars'
import { CharacterSheetPanel } from '../../components/characters/CharacterSheetPanel'
import {
  CharacterPrintDialog,
  CharacterPrintSheet,
  type SheetPrintTheme,
} from '../../components/characters/CharacterPrintSheet'
import { buildSpecialtyDescriptionsMap } from '../../components/characters/characterPrintHelpers'
import { formatSpeciesDisplay } from '../../lib/characterSheetKind'
import {
  exportCharacterSheetPdf,
  formatSheetEmissionStamp,
} from '../../components/characters/downloadCharacterSheet'
import { useAccessibleDialog } from '../../hooks/useAccessibleDialog'
import { CharacterInventoryPanel } from '../../components/characters/CharacterInventoryPanel'
import { CreatedSkillsPanel } from '../../components/characters/CreatedSkillsPanel'
import { GrimoireRitualsPanel } from '../../components/characters/GrimoireRitualsPanel'
import { CraftWorkbenchPanel } from '../../components/characters/CraftWorkbenchPanel'
import { MigrationPendingBanner } from '../../components/characters/MigrationPendingBanner'
import { PendingRewardsBanner } from '../../components/characters/PendingRewardsBanner'
import { SpeciesTraitsPanel } from '../../components/characters/SpeciesTraitsPanel'
import { HunterStudiesPanel } from '../../components/session/HunterStudiesPanel'
import {
  canAccessGrimoireTab,
  describeConditionCurePaths,
  isPersistentCondition,
  itemCanRemoveCondition,
} from '../../lib/valdombraRules'
import { SubclassSelectorPanel, type SubclassSlot } from '../../components/characters/SubclassSelectorPanel'
import { mergeCharacterIntoProfileCache, useCharacterPortraitEditor } from '../../components/characters/useCharacterPortraitEditor'
import { useCompendium } from '../../hooks/useCompendium'
import { api } from '../../services/api'
import { playerQueryKeys } from '../../lib/queryKeys'
import {
  SECOND_SUBCLASS_CHOICE_LEVEL,
  SUBCLASS_CHOICE_LEVEL,
  normalizeProgression,
} from '../../lib/characterProgression'
import { resolveCharacterClass } from '../../lib/characterOptions'
import type { CharacterInventoryItem, CreatedSkill, ProfileCharacterSummary } from '../../types/profile'
import { useAuthStore } from '../../stores/authStore'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { useToast } from '../../components/ui/useToast'

const TABS = [
  { id: 'inventario', label: 'Inventário' },
  { id: 'ficha', label: 'Ficha' },
  { id: 'tracos', label: 'Traços de Espécie' },
  { id: 'grimorio', label: 'Grimório' },
  { id: 'bancada', label: 'Bancada de Ofício' },
  { id: 'estudos', label: 'Estudos' },
  { id: 'habilidades', label: 'Habilidades' },
  { id: 'historico', label: 'Histórico' },
] as const

type TabId = (typeof TABS)[number]['id']

export default function CharacterHubPage() {
  const { characterId = '' } = useParams()
  const navigate = useNavigate()
  const [printStamp, setPrintStamp] = useState<string | null>(null)
  const [printOpen, setPrintOpen] = useState(false)
  const [printTheme, setPrintTheme] = useState<SheetPrintTheme>('white')
  const [downloadingSheet, setDownloadingSheet] = useState(false)
  const sheetContainerRef = useRef<HTMLDivElement | null>(null)
  const location = useLocation()
  const [searchParams, setSearchParams] = useSearchParams()
  const rawView = searchParams.get('view')
  const view: TabId = TABS.some((t) => t.id === rawView) ? (rawView as TabId) : 'inventario'
  const displayName = useAuthStore((s) => s.session?.displayName)
  const qc = useQueryClient()
  const { push } = useToast()

  useEffect(() => {
    if (location.pathname.endsWith('/inventory') && searchParams.get('view') !== 'inventario') {
      setSearchParams({ view: 'inventario' }, { replace: true })
    }
  }, [location.pathname, searchParams, setSearchParams])

  const [editOpen, setEditOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [inventoryBusy, setInventoryBusy] = useState(false)
  const [submitBusy, setSubmitBusy] = useState(false)
  const [forwardOpen, setForwardOpen] = useState(false)
  const [forwardNote, setForwardNote] = useState('')
  const editDialogRef = useRef<HTMLDivElement | null>(null)
  const forwardDialogRef = useRef<HTMLDivElement | null>(null)
  useAccessibleDialog(editOpen && !deleteOpen, () => setEditOpen(false), editDialogRef)
  useAccessibleDialog(forwardOpen, () => setForwardOpen(false), forwardDialogRef)

  useEffect(() => {
    const clearPrintMode = () => {
      document.body.classList.remove('sheet-print', 'sheet-theme-white', 'sheet-theme-beige', 'sheet-theme-dark')
    }
    const onBeforePrint = () => {
      document.body.classList.remove('sheet-theme-white', 'sheet-theme-beige', 'sheet-theme-dark')
      document.body.classList.add('sheet-print', `sheet-theme-${printTheme}`)
    }
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') {
        e.preventDefault()
        setPrintOpen(true)
      }
    }
    window.addEventListener('beforeprint', onBeforePrint)
    window.addEventListener('afterprint', clearPrintMode)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('beforeprint', onBeforePrint)
      window.removeEventListener('afterprint', clearPrintMode)
      window.removeEventListener('keydown', onKey)
      clearPrintMode()
    }
  }, [printTheme])

  async function handleSheetPdfExport() {
    if (!character || downloadingSheet) return
    setDownloadingSheet(true)
    const freshStamp = formatSheetEmissionStamp(compendium.rules.defaultTimeZone)
    setPrintStamp(freshStamp)
    try {
      setPrintOpen(false)
      await exportCharacterSheetPdf(sheetContainerRef.current, {
        characterId: character.id,
        characterName: character.name,
        theme: printTheme,
        stamp: freshStamp,
        timeZone: compendium.rules.defaultTimeZone,
      })
    } catch (err) {
      push(err instanceof Error ? err.message : 'Não foi possível gerar o PDF da ficha.', 'error')
    } finally {
      setDownloadingSheet(false)
    }
  }

  const { data: profile, isLoading } = useQuery({
    queryKey: playerQueryKeys.profile,
    queryFn: () => api.getMeProfile(),
  })
  const character = profile?.characters.find((c) => c.id === characterId)
  const portrait = useCharacterPortraitEditor(characterId)
  const [dismissedReviewKey, setDismissedReviewKey] = useState<string | null>(null)
  const ackedReviewKeyRef = useRef<string | null>(null)
  const activeReviewNoteKey = character?.reviewNote ? `${character.id}:${character.reviewNote}` : null
  const showReviewNote = Boolean(activeReviewNoteKey && dismissedReviewKey !== activeReviewNoteKey)

  useEffect(() => {
    if (!character || !activeReviewNoteKey) return
    const charId = character.id
    const shownNote = character.reviewNote
    if (ackedReviewKeyRef.current !== activeReviewNoteKey) {
      ackedReviewKeyRef.current = activeReviewNoteKey
      void Promise.resolve(api.ackCharacterReviewNote?.(charId)).catch(() => undefined)
    }
    return () => {
      qc.setQueryData<import('../../types/profile').UserProfile | undefined>(
        playerQueryKeys.profile,
        (prev) =>
          prev
            ? {
                ...prev,
                characters: prev.characters.map((c) =>
                  c.id === charId && c.reviewNote === shownNote ? { ...c, reviewNote: null } : c,
                ),
              }
            : prev,
      )
    }
  }, [character, activeReviewNoteKey, qc])

  const [draft, setDraft] = useState({
    name: '',
    clan: '',
    subclass: '',
    secondarySubclass: '',
  })

  const { compendium } = useCompendium()
  const specialtyDescriptions = buildSpecialtyDescriptionsMap(compendium.abilities)
  const sub1Level = compendium.rules.subclassLevel ?? SUBCLASS_CHOICE_LEVEL
  const sub2Level = compendium.rules.secondarySubclassLevel ?? SECOND_SUBCLASS_CHOICE_LEVEL

  const characterClass = character ? resolveCharacterClass(character) : null
  const canAccessGrimoire = character
    ? canAccessGrimoireTab({
        species: character.species,
        characterClass,
        subclass: character.subclass,
        secondarySubclass: character.secondarySubclass,
        otherSpeciesType: character.identity?.otherSpeciesType ?? null,
      })
    : false

  useEffect(() => {
    if (character && view === 'grimorio' && !canAccessGrimoire) {
      setSearchParams({ view: 'ficha' }, { replace: true })
    }
  }, [character, view, canAccessGrimoire, setSearchParams])

  const canViewStudies = Boolean(
    character &&
      (character.identity?.hunterOrderKey ||
        character.identity?.hunterOrderName ||
        (character.studyGrants?.length ?? 0) > 0 ||
        /mortal|cacador|caçador/i.test(character.species)),
  )

  const visibleTabs = TABS.filter(
    (tab) => (tab.id !== 'grimorio' || canAccessGrimoire) && (tab.id !== 'estudos' || canViewStudies),
  )

  function openEdit() {
    if (!character) return
    setDraft({
      name: character.name,
      clan: character.clan ?? '',
      subclass: character.subclass ?? '',
      secondarySubclass: character.secondarySubclass ?? '',
    })
    setEditOpen(true)
  }

  async function handleSelectSubclass(slot: SubclassSlot, subclassName: string) {
    try {
      await portrait.patchCharacter(
        slot === 'primary'
          ? { subclass: subclassName }
          : { secondarySubclass: subclassName },
      )
      push(
        slot === 'primary'
          ? `Subclasse I definida: ${subclassName}.`
          : `Subclasse II definida: ${subclassName}.`,
        'success',
      )
    } catch (err) {
      push(err instanceof Error ? err.message : 'Não foi possível definir a subclasse.', 'error')
    }
  }

  async function saveEdit() {
    const level = character?.level ?? 0
    const canSetSubclass = level >= sub1Level
    const canSetSecondary = level >= sub2Level
    try {
      await portrait.patchCharacter({
        name: draft.name.trim() || character!.name,
        subclass: canSetSubclass ? draft.subclass.trim() || null : undefined,
        secondarySubclass: canSetSecondary ? draft.secondarySubclass.trim() || null : undefined,
      })
      setEditOpen(false)
    } catch (err) {
      push(err instanceof Error ? err.message : 'Não foi possível salvar os dados.', 'error')
    }
  }

  async function confirmDelete() {
    if (!character || deleting) return
    setDeleting(true)
    try {
      await api.deleteCharacter(character.id)
      setDeleteOpen(false)
      setEditOpen(false)
      void qc.invalidateQueries({ queryKey: playerQueryKeys.profile })
      void qc.invalidateQueries({ queryKey: playerQueryKeys.dashboard })
      push(`${character.name} foi excluído.`, 'success')
      navigate('/user/characters')
    } catch (err) {
      push(err instanceof Error ? err.message : 'Não foi possível excluir o personagem.', 'error')
    } finally {
      setDeleting(false)
    }
  }

  async function saveInventory(items: CharacterInventoryItem[]) {
    await portrait.patchCharacter({ inventory: items })
  }

  async function handleInventoryAction(
    item: CharacterInventoryItem,
    action: 'equip' | 'unequip' | 'use' | 'consume' | 'discard' | 'dismantle',
  ): Promise<boolean> {
    if (inventoryBusy) return false
    setInventoryBusy(true)
    try {
      const updated = await api.performInventoryItemAction(characterId, item.id, { action })
      mergeCharacterIntoProfileCache(qc, updated)
      void qc.invalidateQueries({ queryKey: playerQueryKeys.profile })
      void qc.invalidateQueries({ queryKey: playerQueryKeys.dashboard })
      void qc.invalidateQueries({ queryKey: ['shop-stock'] })
      return true
    } catch (err) {
      push(err instanceof Error ? err.message : 'Não foi possível executar ação no item.', 'error')
      return false
    } finally {
      setInventoryBusy(false)
    }
  }

  async function saveCreatedSkills(skills: CreatedSkill[]) {
    if (character?.deceased) return
    await portrait.patchCharacter({ createdSkills: skills })
  }

  if (isLoading) {
    return <p className="text-sm text-on-surface-variant">Abrindo linhagem…</p>
  }

  if (!character) {
    return (
      <div className="card-surface space-y-4 p-8 text-center">
        <p className="text-on-surface-variant">Personagem não encontrado nesta conta.</p>
        <Link to="/user/characters" className="btn-primary inline-flex">
          Meus personagens
        </Link>
      </div>
    )
  }

  const progression = normalizeProgression(
    {
      level: character.level,
      xp: character.xp,
      subclass: character.subclass,
      secondarySubclass: character.secondarySubclass,
      characterClass: character.characterClass,
      identity: character.identity,
    },
    {
      maxLevel: compendium.rules.maxLevel,
      subclassLevel: sub1Level,
      secondarySubclassLevel: sub2Level,
    },
  )

  const tabClass = (active: boolean) =>
    [
      'tab-feudal uppercase tracking-wider',
      active ? 'tab-feudal--active' : '',
    ].join(' ')

  return (
    <>
      <div ref={sheetContainerRef} className="character-print-sheet">
        <CharacterPrintSheet
          character={character}
          playerName={displayName}
          theme={printTheme}
          stamp={printStamp}
          specialtyDescriptions={specialtyDescriptions}
        />
      </div>
      <div className="character-screen space-y-5 pb-8">
        <MigrationPendingBanner character={character} />
        <PendingRewardsBanner
          character={character}
          onOpenSkillsTab={() => setSearchParams({ view: 'habilidades' })}
        />
        <input
          ref={portrait.inputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="sr-only"
          onChange={(e) => {
            portrait.onFile(e.target.files?.[0])
            e.target.value = ''
          }}
        />

        <header className="mesa-panel overflow-hidden">
          <div className="flex flex-col gap-4 p-4 sm:flex-row sm:p-6">
            <button
              type="button"
              disabled={portrait.saving}
              onClick={portrait.openPicker}
              className="group relative h-36 w-28 shrink-0 overflow-hidden rounded-lg border border-border-strong bg-bg-inset shadow-lg transition hover:border-accent-gold/60 sm:h-44 sm:w-32"
              title="Clique para alterar o retrato"
            >
              {character.portraitUrl ? (
                <img src={character.portraitUrl} alt="" className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full flex-col items-center justify-center gap-1 px-2 text-center">
                  <span className="material-symbols-outlined text-3xl text-outline-variant" aria-hidden="true">add_a_photo</span>
                  <span className="text-xs text-on-surface-variant">Adicionar retrato</span>
                </div>
              )}
              <span className="pointer-events-none absolute inset-x-0 bottom-0 bg-black/55 py-1 text-center text-xs tracking-wide text-white uppercase opacity-0 transition group-hover:opacity-100">
                {portrait.saving ? 'Salvando…' : 'Trocar retrato'}
              </span>
            </button>

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-label-sm text-[0.65rem] text-secondary uppercase">Nível {progression.level}</p>
                {progression.needsSubclassChoice ? (
                  <button
                    type="button"
                    onClick={() => setSearchParams({ view: 'ficha' })}
                    className="rounded border border-secondary/50 bg-secondary/15 px-2 py-0.5 text-xs font-semibold tracking-wide text-secondary uppercase transition hover:bg-secondary/25"
                  >
                    Escolha a subclasse I
                  </button>
                ) : null}
                {progression.needsSecondarySubclassChoice ? (
                  <button
                    type="button"
                    onClick={() => setSearchParams({ view: 'ficha' })}
                    className="rounded border border-secondary/50 bg-secondary/15 px-2 py-0.5 text-xs font-semibold tracking-wide text-secondary uppercase transition hover:bg-secondary/25"
                  >
                    Escolha a subclasse II
                  </button>
                ) : null}
                {character.needsRuleReview ? (
                  <span className="rounded border border-primary/50 bg-primary/15 px-2 py-0.5 text-xs font-semibold tracking-wide text-primary uppercase">
                    Em revisão de regra
                  </span>
                ) : null}
              </div>
              <h1 className="font-headline-lg text-2xl text-on-surface">{character.name}</h1>
              {showReviewNote && character.reviewNote ? (
                <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 rounded border border-secondary/35 bg-secondary/10 px-2.5 py-1.5 text-sm text-secondary">
                  <span>
                    <strong>Mestre:</strong> {character.reviewNote}
                  </span>
                  <button
                    type="button"
                    className="text-xs font-semibold underline hover:text-on-surface"
                    onClick={() => {
                      setDismissedReviewKey(activeReviewNoteKey)
                      qc.setQueryData<import('../../types/profile').UserProfile | undefined>(
                        playerQueryKeys.profile,
                        (prev) =>
                          prev
                            ? {
                                ...prev,
                                characters: prev.characters.map((c) =>
                                  c.id === character.id ? { ...c, reviewNote: null } : c,
                                ),
                              }
                            : prev,
                      )
                    }}
                  >
                    Ciente
                  </button>
                </div>
              ) : null}
              {character.approval === 'submitted' ? (
                <p className="mt-1 rounded border border-secondary/35 bg-secondary/10 px-2.5 py-1 text-xs text-secondary">
                  <strong>Aguardando atualização presencial pelo mestre</strong>
                  {character.pendingUpdateRequest ? ` — ${character.pendingUpdateRequest}` : ''}
                </p>
              ) : null}
              {character.isActiveInTable ? (
                <p className="mt-1 rounded border border-primary/40 bg-primary/10 px-2.5 py-1 text-xs text-primary">
                  Em sessão ao vivo aberta
                  {character.activeTable?.title ? ` (${character.activeTable.title})` : ''} — a ficha já está sendo
                  atualizada ao vivo pela mesa do sistema.
                </p>
              ) : null}
              {character.effects?.length ? (
                <ul className="mt-2 flex flex-wrap gap-1.5 text-xs text-on-surface">
                  {character.effects
                    .filter((e) => e.visibility !== 'private' && e.visibility !== 'hidden_gm')
                    .map((effect) => {
                      const persistent = isPersistentCondition(effect)
                      const cureItems = (character.inventory ?? []).filter((it) => itemCanRemoveCondition(it, effect))
                      const cureHint = describeConditionCurePaths(effect)
                      return (
                        <li
                          key={effect.id}
                          title={persistent ? cureHint : (effect.effectText || effect.removalRule || undefined)}
                          className="flex flex-wrap items-center gap-1.5 rounded border border-primary/40 bg-primary/10 px-2.5 py-1"
                        >
                          <strong className="text-primary">{effect.name}</strong>
                          {persistent ? (
                            <span className="rounded bg-primary/20 px-1 py-0.5 text-[9px] font-semibold uppercase text-primary">
                              Persistente
                            </span>
                          ) : null}
                          {effect.source ? ` · ${effect.source}` : ''}
                          {effect.remainingTurns != null
                            ? ` · ${effect.remainingTurns} ${effect.remainingTurns === 1 ? 'turno' : 'turnos'}`
                            : ''}
                          {effect.endsAt ? ` · até ${new Date(effect.endsAt).toLocaleTimeString('pt-BR')}` : ''}
                          {effect.pausedAt ? ' · pausado' : ''}
                          {persistent && cureItems.length > 0 ? (
                            <button
                              type="button"
                              className="ml-1 rounded border border-secondary/60 bg-secondary/15 px-1.5 py-0.5 text-[10px] font-semibold text-secondary hover:bg-secondary/25"
                              onClick={() => {
                                void api
                                  .removeCharacterCondition(character.id, {
                                    conditionId: effect.id,
                                    method: 'consumable',
                                    itemId: cureItems[0]!.id,
                                  })
                                  .then((res) => {
                                    mergeCharacterIntoProfileCache(qc, res.character)
                                    void qc.invalidateQueries({ queryKey: playerQueryKeys.profile })
                                    push(
                                      `Condição ${effect.name} removida com ${res.consumedItemName ?? cureItems[0]!.name}.`,
                                      'success',
                                    )
                                  })
                                  .catch((err: Error) => push(err.message || 'Falha ao usar consumível.', 'error'))
                              }}
                            >
                              Usar Consumível — {cureItems[0]!.name}
                            </button>
                          ) : persistent ? (
                            <span className="text-[10px] text-on-surface-variant">· {cureHint}</span>
                          ) : null}
                        </li>
                      )
                    })}
                </ul>
              ) : null}
              <p className="mt-1 text-sm text-on-surface-variant">
                {formatSpeciesDisplay(character.species, character.identity?.otherSpeciesType)}
                {character.clan ? ` · ${character.clan}` : ''}
                {character.identity?.craftSpecializations && character.identity.craftSpecializations.length > 0
                  ? ` · ${character.identity.craftSpecializations.map((s) => `${s.craftName} — ${s.oficioOrigemId}`).join(' · ')}`
                  : character.identity?.craftName
                    ? ` · ${character.identity.craftName}`
                    : ''}
                {character.identity?.faith ? ` · ${character.identity.faith}` : ''}
                {character.subclass ? ` · ${character.subclass}` : ''}
                {character.secondarySubclass ? ` · ${character.secondarySubclass}` : ''}
              </p>
              <CharacterResourceBars character={character} />
            </div>

            <div className="flex shrink-0 flex-wrap items-stretch gap-2 sm:w-48 sm:flex-col">
              <button type="button" className="btn-secondary justify-center text-xs" onClick={openEdit}>
                <span className="material-symbols-outlined text-sm text-accent-gold" aria-hidden="true">edit</span>
                Editar dados
              </button>
              <button
                type="button"
                className="btn-secondary justify-center text-xs"
                disabled={
                  submitBusy ||
                  Boolean(character.deceased) ||
                  Boolean(character.isActiveInTable) ||
                  character.approval === 'submitted'
                }
                title={
                  character.isActiveInTable
                    ? 'Personagem em sessão ao vivo aberta — a ficha já é atualizada ao vivo pela mesa do sistema.'
                    : character.approval === 'approved'
                      ? 'Solicitar atualização presencial pelo mestre (sincronizar mudanças da ficha impressa fora de sessão online)'
                      : undefined
                }
                onClick={() => {
                  setForwardNote(character.pendingUpdateRequest ?? '')
                  setForwardOpen(true)
                }}
              >
                <span className="material-symbols-outlined text-sm text-accent-gold" aria-hidden="true">send</span>
                {submitBusy
                  ? 'Enviando…'
                  : character.isActiveInTable
                    ? 'Em mesa ao vivo'
                    : character.approval === 'submitted'
                      ? 'Aguardando atualização presencial'
                      : character.approval === 'approved'
                        ? 'Solicitar atualização (mesa presencial)'
                        : 'Enviar ao mestre'}
              </button>
              <button
                type="button"
                className="btn-secondary justify-center text-xs no-print"
                onClick={() => setPrintOpen(true)}
              >
                <span className="material-symbols-outlined text-sm text-accent-gold" aria-hidden="true">print</span>
                Baixar Ficha A4
              </button>
            </div>
          </div>
        </header>

        {character.deceased ? (
          <section className="mesa-panel border border-primary/40 bg-primary/10 px-4 py-3 text-sm text-on-surface no-print">
            <p className="font-semibold text-primary">Personagem falecido · Consulta em modo de leitura</p>
            <p className="mt-1 text-xs text-on-surface-variant">
              {character.deathDate ? `Registrado em ${new Date(character.deathDate).toLocaleDateString('pt-BR')}. ` : ''}
              {character.successorCharacterName ? `Sucessor: ${character.successorCharacterName}. ` : ''}
              {character.inheritanceSummary || 'Ficha preservada no memorial de Mortos.'}
            </p>
          </section>
        ) : null}

        {portrait.error ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-primary/40 bg-primary/10 px-4 py-2 text-sm text-primary">
            <span>{portrait.error}</span>
            {portrait.conflict ? (
              <button
                type="button"
                className="btn-secondary text-xs"
                onClick={() => portrait.clearConflict()}
              >
                Recarregar ficha
              </button>
            ) : null}
          </div>
        ) : null}

        <div className="space-y-4">
          <nav className="flex flex-wrap items-center justify-start gap-2" aria-label="Seções do personagem">
            {visibleTabs.map((tab) => (
              <NavLink
                key={tab.id}
                to={`/user/characters/${characterId}?view=${tab.id}`}
                className={() => tabClass(view === tab.id)}
                onClick={() => setSearchParams({ view: tab.id })}
              >
                {tab.label}
              </NavLink>
            ))}
          </nav>

          <div className="min-w-0">
            {view === 'inventario' ? (
              <CharacterInventoryPanel
                character={character}
                onChangeInventory={saveInventory}
                onItemAction={handleInventoryAction}
                busy={portrait.saving || inventoryBusy}
              />
            ) : null}
            {view === 'ficha' ? (
              <CharacterSheetPanel
                character={character}
                playerName={displayName}
                onPatchIdentity={async (identityPatch) => {
                  await portrait.patchCharacter({ identityPatch })
                }}
                onSelectSubclass={handleSelectSubclass}
                saving={portrait.saving}
              />
            ) : null}
            {view === 'tracos' ? <SpeciesTraitsPanel character={character} /> : null}
            {view === 'grimorio' && canAccessGrimoire ? (
              <section className="mesa-panel p-5">
                <GrimoireRitualsPanel
                  character={character}
                  onCharacterUpdated={(updated) => mergeCharacterIntoProfileCache(qc, updated)}
                />
              </section>
            ) : null}
            {view === 'bancada' ? (
              <CraftWorkbenchPanel
                character={character}
                onCharacterUpdated={(updated) => mergeCharacterIntoProfileCache(qc, updated)}
              />
            ) : null}
            {view === 'estudos' && canViewStudies ? (
              <section className="mesa-panel p-5">
                <HunterStudiesPanel character={character} readOnly />
              </section>
            ) : null}
            {view === 'habilidades' ? (
              <section className="mesa-panel p-5">
                <h2 className="font-label-sm mb-3 text-xs text-secondary uppercase">Habilidades</h2>
                <p className="mb-4 text-xs text-on-surface-variant">
                  Escolha habilidades prontas ou crie novas aqui. Na ficha, os valores permanecem em consulta.
                </p>
                <div className="rounded border border-outline-variant/35 bg-surface-container-lowest/30 p-4">
                  <h3 className="mb-3 font-label-sm text-xs tracking-wider text-secondary uppercase">
                    Habilidades escolhidas e criadas
                  </h3>
                  <CreatedSkillsPanel
                    skills={character.createdSkills ?? []}
                    characterLevel={character.level}
                    species={character.species}
                    characterClass={characterClass}
                    subclass={character.subclass}
                    secondarySubclass={character.secondarySubclass}
                    abilities={character.balanceStats}
                    craftSpecializations={character.identity?.craftSpecializations}
                    onChange={saveCreatedSkills}
                    busy={portrait.saving || Boolean(character.deceased)}
                  />
                </div>
              </section>
            ) : null}
            {view === 'historico' ? <CharacterHistoryPanel character={character} /> : null}
          </div>
        </div>

        <nav
          aria-label="Navegação rápida mobile da ficha"
          className="safe-pb fixed right-0 bottom-0 left-0 z-40 grid grid-cols-4 border-t border-outline-variant/50 bg-surface/95 backdrop-blur-md md:hidden no-print"
        >
          {(
            [
              ['combate', 'swords', 'Combate', 'habilidades'],
              ['atributos', 'assignment', 'Atributos', 'ficha'],
              ['inventario', 'backpack', 'Inventário', 'inventario'],
              canAccessGrimoire
                ? ['magia_oficio', 'auto_awesome', 'Grimório', view === 'grimorio' ? 'bancada' : 'grimorio']
                : ['magia_oficio', 'construction', 'Ofício', 'bancada'],
            ] as const
          ).map(([key, icon, label, targetView]) => {
            const isActive =
              (key === 'combate' && view === 'habilidades') ||
              (key === 'atributos' && view === 'ficha') ||
              (key === 'inventario' && view === 'inventario') ||
              (key === 'magia_oficio' && (view === 'grimorio' || view === 'bancada'))
            return (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setSearchParams({ view: targetView })
                  if (key === 'combate') window.scrollTo({ top: 0, behavior: 'smooth' })
                }}
                className={`flex flex-col items-center justify-center gap-0.5 py-2 text-[10px] font-medium transition ${
                  isActive ? 'text-secondary' : 'text-on-surface-variant'
                }`}
              >
                <span className="material-symbols-outlined text-base" aria-hidden="true">{icon}</span>
                <span>{label}</span>
              </button>
            )
          })}
        </nav>

        {editOpen ? (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Editar personagem"
            onClick={() => setEditOpen(false)}
          >
            <div
              ref={editDialogRef}
              className={`card-surface w-full space-y-4 overflow-y-auto p-6 ${
                progression.level >= sub1Level && characterClass ? 'max-h-[88vh] max-w-2xl' : 'max-w-md'
              }`}
              onClick={(e) => e.stopPropagation()}
            >
              <h2 className="font-headline-sm text-lg text-on-surface">Editar personagem</h2>
              <label className="block text-xs uppercase text-on-surface-variant">
                Nome
                <input
                  className="input-feudal mt-1 normal-case"
                  value={draft.name}
                  onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
                />
              </label>
              <div className="rounded border border-outline-variant/40 bg-surface-container-lowest/40 px-3 py-2">
                <p className="text-xs uppercase text-on-surface-variant">Religião</p>
                <p className="mt-1 text-sm text-on-surface">{character.identity?.faith || '—'}</p>
                <p className="mt-1 text-xs text-on-surface-variant">
                  A fé só muda quando o narrador altera na sessão.
                </p>
              </div>
              <div className="rounded border border-outline-variant/40 bg-surface-container-lowest/40 px-3 py-2">
                <p className="text-xs uppercase text-on-surface-variant">Linhagem</p>
                <p className="mt-1 text-sm text-on-surface">{draft.clan || '—'}</p>
              </div>
              {progression.level >= sub1Level ? (
                characterClass ? (
                  <div className="rounded-lg border border-border-subtle bg-bg-inset/40 p-3.5">
                    <SubclassSelectorPanel
                      character={character}
                      characterClass={characterClass}
                      sub1Level={sub1Level}
                      sub2Level={sub2Level}
                      selectedPrimary={draft.subclass || null}
                      selectedSecondary={draft.secondarySubclass || null}
                      compact
                      busy={portrait.saving || deleting}
                      onSelect={(slot, subclassName) => {
                        setDraft((d) =>
                          slot === 'primary'
                            ? {
                                ...d,
                                subclass: subclassName,
                                secondarySubclass: d.secondarySubclass === subclassName ? '' : d.secondarySubclass,
                              }
                            : { ...d, secondarySubclass: subclassName },
                        )
                      }}
                    />
                  </div>
                ) : (
                  <p className="text-sm text-on-surface-variant">Este personagem não tem classe definida.</p>
                )
              ) : null}
              <div className="flex justify-end gap-2">
                <button type="button" className="btn-secondary text-xs" onClick={() => setEditOpen(false)}>
                  Cancelar
                </button>
                <button type="button" className="btn-primary text-xs" disabled={portrait.saving || deleting} onClick={() => void saveEdit()}>
                  Salvar
                </button>
              </div>
              <div className="border-t border-outline-variant/40 pt-3">
                <button
                  type="button"
                  className="btn-ghost-danger text-xs"
                  onClick={() => setDeleteOpen(true)}
                >
                  Excluir personagem
                </button>
              </div>
            </div>
          </div>
        ) : null}
        <ConfirmDialog
          open={deleteOpen}
          title="Excluir personagem"
          description={`Excluir ${character.name}? A ficha, o inventário e o histórico saem desta conta. O personagem também deixa qualquer mesa em que esteja sentado. Essa exclusão não pode ser desfeita.`}
          confirmLabel="Excluir"
          busy={deleting}
          onCancel={() => {
            if (!deleting) setDeleteOpen(false)
          }}
          onConfirm={() => void confirmDelete()}
        />
        {forwardOpen ? (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="forward-sheet-title"
            onClick={() => !submitBusy && setForwardOpen(false)}
          >
            <div
              ref={forwardDialogRef}
              className="card-surface w-full max-w-md space-y-4 p-6"
              onClick={(e) => e.stopPropagation()}
            >
              <div>
                <h2 id="forward-sheet-title" className="font-headline-sm text-lg text-on-surface">
                  Solicitar atualização (mesa presencial)
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-on-surface-variant">
                  Uso exclusivo para sincronizar o que mudou na ficha impressa fora do sistema em sessão presencial
                  (XP, vitais, atributos, aptidões, ofícios, habilidades, itens, moedas ou favores). Os dados oficiais
                  só mudam quando o mestre aplicar.
                </p>
              </div>
              <label className="block space-y-1">
                <span className="text-xs uppercase text-on-surface-variant">
                  Resumo da sessão presencial (opcional)
                </span>
                <textarea
                  className="input-feudal min-h-24 w-full text-xs normal-case"
                  maxLength={1000}
                  value={forwardNote}
                  onChange={(e) => setForwardNote(e.target.value)}
                  placeholder="Ex.: Ganhamos 40 XP, 2 moedas de prata, 1 poção de cura e evoluí Escriba para Nv. 1…"
                />
              </label>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  className="btn-secondary text-xs"
                  disabled={submitBusy}
                  onClick={() => setForwardOpen(false)}
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  className="btn-primary text-xs"
                  disabled={submitBusy}
                  onClick={() => {
                    if (submitBusy) return
                    setSubmitBusy(true)
                    void api
                      .submitCharacter(character.id, { note: forwardNote.trim() || undefined })
                      .then((updated) => {
                        mergeCharacterIntoProfileCache(qc, updated)
                        setForwardOpen(false)
                        push('Ficha encaminhada ao mestre.', 'success')
                        void qc.invalidateQueries({ queryKey: playerQueryKeys.profile })
                        void qc.invalidateQueries({ queryKey: playerQueryKeys.dashboard })
                      })
                      .catch((err: Error) => push(err.message || 'Não foi possível encaminhar a ficha.', 'error'))
                      .finally(() => setSubmitBusy(false))
                  }}
                >
                  {submitBusy ? 'Enviando…' : 'Encaminhar ao mestre'}
                </button>
              </div>
            </div>
          </div>
        ) : null}

        <CharacterPrintDialog
          open={printOpen}
          theme={printTheme}
          character={character}
          playerName={displayName}
          specialtyDescriptions={specialtyDescriptions}
          downloading={downloadingSheet}
          onTheme={setPrintTheme}
          onClose={() => setPrintOpen(false)}
          onDownload={() => void handleSheetPdfExport()}
        />
      </div>
    </>
  )
}

const HISTORY_BADGES: Record<string, string> = {
  creation: 'Criação',
  session: 'Sessão',
  reward: 'Recompensa',
  humanity: 'Humanidade',
  condition: 'Condição',
  system: 'Crônica',
}

function CharacterHistoryPanel({ character }: { character: ProfileCharacterSummary }) {
  const entries = character.history ?? []
  return (
    <section className="mesa-panel space-y-4 p-5">
      <div>
        <h2 className="font-label-sm text-xs text-secondary uppercase">Histórico do personagem</h2>
        <p className="mt-1 text-xs text-on-surface-variant">
          Registro cronológico de criação, atos concluídos, recompensas, mudanças de Humanidade e condições aplicadas.
        </p>
      </div>
      {entries.length === 0 ? (
        <div className="rounded border border-outline-variant/35 bg-surface-container-lowest/40 p-4 text-sm text-on-surface-variant">
          Nenhum evento registrado ainda além da ficha atual — {formatSpeciesDisplay(character.species, character.identity?.otherSpeciesType)} · Nível {character.level}. Os próximos
          atos encerrados, concessões de XP, relíquias vinculadas e condições aparecerão aqui automaticamente.
        </div>
      ) : (
        <ol className="space-y-2.5">
          {entries.map((ev) => (
            <li
              key={ev.id}
              className="rounded border border-outline-variant/35 bg-surface-container-lowest/40 px-4 py-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="rounded bg-secondary/15 px-2 py-0.5 text-[10px] font-semibold tracking-wider text-secondary uppercase">
                  {HISTORY_BADGES[ev.kind] ?? ev.kind}
                </span>
                <time className="text-[11px] text-on-surface-variant">
                  {new Date(ev.at).toLocaleString('pt-BR')}
                </time>
              </div>
              <p className="mt-1.5 font-serif text-sm text-on-surface">{ev.title}</p>
              {ev.detail ? <p className="mt-1 text-xs text-on-surface-variant">{ev.detail}</p> : null}
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
