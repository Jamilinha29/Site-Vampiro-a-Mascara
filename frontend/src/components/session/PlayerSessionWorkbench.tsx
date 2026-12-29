import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { StatBar } from '../domain/StatBar'
import { CreatedSkillsPanel } from '../characters/CreatedSkillsPanel'
import { GrimoireRitualsPanel } from '../characters/GrimoireRitualsPanel'
import { api } from '../../services/api'
import { playerQueryKeys } from '../../lib/queryKeys'
import { useAuthStore } from '../../stores/authStore'
import { evaluateClientLiveGate, formatScheduledDateTime, mesaDisplayName } from '../../lib/sessionScheduleGate'
import { type FerreiroTab } from './BlacksmithAndAuctionPanel'
import { SessionTableInfoPanel } from './SessionTableInfoPanel'
import { PhasedCombatPlayerBar } from './PhasedCombatPlayerBar'
import { GroupJournalPanel } from './GroupJournalPanel'
import { PartyTreasuryPanel } from './PartyTreasuryPanel'
import { SessionInGameDrawers, type SessionDrawerTab } from './SessionInGameDrawers'
import { DEFAULT_CHRONICLE_AMBIENCE, formatAmbienceChip } from '../../lib/sceneAmbience'
import { useToast } from '../ui/useToast'
import { formatSpeciesDisplay, resolveResourceProfile } from '../../lib/characterSheetKind'
import { xpRequiredToAdvance } from '../../lib/characterProgression'
import { useCompendium } from '../../hooks/useCompendium'
import { useSessionRealtime } from '../../hooks/useSessionRealtime'
import { resolveCharacterClass } from '../../lib/characterOptions'
import {
  computeArmorClass,
  isSessionDead,
  setSessionDead,
  sumEquippedBonuses,
} from '../../lib/equipmentMods'
import {
  COMBAT_TURN_ORDER_MODES,
  DEFAULT_TURN_ECONOMY,
  canAccessGrimoireTab,
  computeInitiativeSpec,
  evaluateVampireHunger,
  formatInitiativeDisplay,
  getCraftCompetenceBonuses,
  getSpeciesPowersForCharacter,
  isBloodReserveItem,
  isConditionHidden,
  normalizeActorEconomyKey,
  normalizeCraftCompetenceKey,
  resolveCharacterWorkshopShortcuts,
  sumConditionRollModifiers,
} from '../../lib/rpgRulesEngine'
import type { CreatedSkill, ProfileCharacterSummary } from '../../types/profile'
import type { SceneThreat } from '../../types/sessionsAndCatalog'

const EMPTY_THREATS: SceneThreat[] = []

type Props = {
  sessionId: string
}

export function PlayerSessionWorkbench({ sessionId }: Props) {
  const auth = useAuthStore((s) => s.session)
  const navigate = useNavigate()
  const qc = useQueryClient()
  const { push } = useToast()
  const [elapsed, setElapsed] = useState('00h 00m')
  const [replaceId, setReplaceId] = useState('')
  const [deathReplacementId, setDeathReplacementId] = useState('')
  const [declareText, setDeclareText] = useState('')
  const [usedLog, setUsedLog] = useState<string[]>([])
  const [skillBusy, setSkillBusy] = useState(false)
  const [damageInput, setDamageInput] = useState(5)
  const [vitalsBusy, setVitalsBusy] = useState(false)
  const [actionBusy, setActionBusy] = useState(false)
  const [initRolling, setInitRolling] = useState(false)
  const [deadTick, setDeadTick] = useState(0)
  const [nowMs, setNowMs] = useState(() => Date.now())
  const [mobileTab, setMobileTab] = useState<'combate' | 'atributos' | 'inventario' | 'magia_oficio'>('combate')
  const [drawerTab, setDrawerTab] = useState<SessionDrawerTab | null>(null)
  const [ferreiroInitialTab, setFerreiroInitialTab] = useState<FerreiroTab>('comercio')
  const [activeWorkshopCraftKey, setActiveWorkshopCraftKey] = useState<string | null>(null)
  const [glossaryInitialPanel, setGlossaryInitialPanel] = useState<'glossary' | 'studies' | 'compendium'>('glossary')
  const { compendium } = useCompendium()

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 15_000)
    return () => window.clearInterval(id)
  }, [])

  const { data: scheduled = [], isLoading: loadingScheduled } = useQuery({
    queryKey: playerQueryKeys.scheduledSessions,
    queryFn: () => api.getScheduledSessions(),
  })
  const session = scheduled.find((s) => s.id === sessionId)
  const isStaff = auth?.role === 'admin' || auth?.role === 'narrator'
  const gate = session ? evaluateClientLiveGate(session, auth?.email, nowMs) : null
  const seat =
    session?.mySeat ??
    session?.seats?.find((s) => auth?.email && s.email?.toLowerCase() === auth.email.toLowerCase() && !s.leftAt)
  const isSpectator = seat?.mode === 'spectator'
  const isPresencial = session?.modalidade === 'presencial'
  const isLive = Boolean(session && !isPresencial && (isStaff ? session.status === 'open' : gate?.canEnterLive))
  const canPollLive = Boolean(session && !isPresencial && (isStaff || (gate?.canEnterLive && seat)))
  const realtime = useSessionRealtime(sessionId, canPollLive)
  const turnBarRef = useRef<HTMLElement | null>(null)
  const [turnBarReserve, setTurnBarReserve] = useState(92)

  // Reserva única dinâmica sincronizada via ResizeObserver com a altura real da barra fixa de turno
  useEffect(() => {
    const el = turnBarRef.current
    if (!el) return
    const updateHeight = () => {
      const h = Math.ceil(el.getBoundingClientRect().height)
      if (h > 0) setTurnBarReserve(h + 16)
    }
    updateHeight()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(updateHeight)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const { data: profile } = useQuery({
    queryKey: playerQueryKeys.profile,
    queryFn: () => api.getMeProfile(),
    refetchInterval: canPollLive ? 10_000 : false,
    refetchIntervalInBackground: false,
  })

  const { data: liveState } = useQuery({
    queryKey: ['session-live-state', sessionId],
    queryFn: () => api.getSessionLiveState(sessionId),
    enabled: canPollLive,
    refetchInterval: canPollLive ? 10_000 : false,
    refetchIntervalInBackground: false,
  })
  const { data: d5State } = useQuery({
    queryKey: ['session-d5', sessionId],
    queryFn: () => api.playerD5Rights(sessionId),
    enabled: canPollLive,
    refetchInterval: canPollLive ? 10_000 : false,
  })
  const [d5Faces, setD5Faces] = useState<Record<string, string>>({})
  const claimD5 = useMutation({
    mutationFn: ({ rightId, face }: { rightId: string; face: number }) => api.playerClaimD5(sessionId, rightId, face),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['session-d5', sessionId] })
      void qc.invalidateQueries({ queryKey: playerQueryKeys.profile })
    },
  })
  const threats = liveState?.threats ?? EMPTY_THREATS
  const liveBrief = liveState?.liveBrief ?? null
  const myBag = liveState?.myBag
  const persistedActions = liveState?.actions ?? []
  const sessionRolls = liveState?.rolls ?? []

  const confirmPresence = useMutation({
    mutationFn: () => api.confirmSessionPresence(sessionId),
    onSuccess: () => {
      push('Participação confirmada!', 'success')
      void qc.invalidateQueries({ queryKey: playerQueryKeys.scheduledSessions })
      void qc.invalidateQueries({ queryKey: playerQueryKeys.dashboard })
      void qc.invalidateQueries({ queryKey: ['session-board'] })
    },
    onError: (e: Error) => push(e.message, 'error'),
  })

  const character: ProfileCharacterSummary | undefined =
    profile?.characters.find((c) => c.id === seat?.characterId) ??
    profile?.characters.find((c) => c.isPrimary) ??
    profile?.characters[0]

  const workshopShortcuts = useMemo(
    () => resolveCharacterWorkshopShortcuts(character?.identity),
    [character?.identity],
  )

  function openFerreiroDrawer(initial: FerreiroTab) {
    setFerreiroInitialTab(initial)
    setDrawerTab('ferreiro')
  }

  function openWorkshopShortcut(craftKey: string) {
    if (craftKey === 'ferreiro') {
      openFerreiroDrawer('ferraria')
      return
    }
    setActiveWorkshopCraftKey(craftKey)
    setDrawerTab('workshop')
  }

  function openGlossaryDrawer(panel: 'glossary' | 'studies' | 'compendium' = 'glossary') {
    setGlossaryInitialPanel(panel)
    setDrawerTab('glossary')
  }

  function syncCharacterInCache(updated: ProfileCharacterSummary) {
    qc.setQueryData<import('../../types/profile').UserProfile>(playerQueryKeys.profile, (prev) =>
      prev
        ? {
            ...prev,
            characters: prev.characters.map((c) => (c.id === updated.id ? updated : c)),
          }
        : prev,
    )
    void qc.invalidateQueries({ queryKey: playerQueryKeys.profile })
    void qc.invalidateQueries({ queryKey: playerQueryKeys.dashboard })
  }

  const leave = useMutation({
    mutationFn: () => api.leaveSession(sessionId),
    onSuccess: () => {
      push('Saiu da sala. Você pode entrar novamente enquanto a mesa estiver aberta.', 'success')
      void qc.invalidateQueries({ queryKey: playerQueryKeys.scheduledSessions })
      void qc.invalidateQueries({ queryKey: playerQueryKeys.dashboard })
      void qc.invalidateQueries({ queryKey: playerQueryKeys.profile })
      void qc.invalidateQueries({ queryKey: ['session-board'] })
      void qc.invalidateQueries({ queryKey: ['session-live-state', sessionId] })
      navigate('/user/sessions')
    },
    onError: (e: Error) => push(e.message, 'error'),
  })

  const replaceChar = useMutation({
    mutationFn: (characterId: string) => api.replaceSessionCharacter(sessionId, characterId),
    onSuccess: () => {
      push('Personagem da sessão atualizado.', 'success')
      void qc.invalidateQueries({ queryKey: playerQueryKeys.scheduledSessions })
      void qc.invalidateQueries({ queryKey: playerQueryKeys.profile })
      void qc.invalidateQueries({ queryKey: playerQueryKeys.dashboard })
      void qc.invalidateQueries({ queryKey: ['session-live-state', sessionId] })
      void qc.invalidateQueries({ queryKey: ['ferreiro', sessionId] })
      setReplaceId('')
    },
    onError: (e: Error) => push(e.message, 'error'),
  })

  const deathChoiceMutation = useMutation({
    mutationFn: (body: { mode: 'replace' | 'spectator'; nextCharacterId?: string }) =>
      api.sessionDeathChoice(sessionId, body),
    onSuccess: (res, vars) => {
      if (character) setSessionDead(sessionId, character.id, false)
      if (res.replacementCharacter) syncCharacterInCache(res.replacementCharacter)
      setDeadTick((n) => n + 1)
      setDeathReplacementId('')
      push(
        res.summary ||
          (vars.mode === 'spectator'
            ? 'Modo Espectador ativado para o restante desta sessão.'
            : 'Personagem substituto assumiu a mesa com herança de itens e moedas.'),
        'success',
      )
      void qc.invalidateQueries({ queryKey: playerQueryKeys.scheduledSessions })
      void qc.invalidateQueries({ queryKey: playerQueryKeys.profile })
      void qc.invalidateQueries({ queryKey: playerQueryKeys.dashboard })
      void qc.invalidateQueries({ queryKey: ['session-live-state', sessionId] })
      void qc.invalidateQueries({ queryKey: ['wallet', 'active'] })
      void qc.invalidateQueries({ queryKey: ['wallet', 'ledger'] })
      void qc.invalidateQueries({ queryKey: ['ferreiro', sessionId] })
    },
    onError: (e: Error) => push(e.message || 'Não foi possível concluir a escolha.', 'error'),
  })

  const respondMissionMutation = useMutation({
    mutationFn: ({ missionId, decision }: { missionId: string; decision: 'accept' | 'decline' }) =>
      api.respondNpcMission(sessionId, missionId, { decision, characterId: character?.id }),
    onSuccess: (_res, vars) => {
      push(vars.decision === 'accept' ? 'Missão aceita e registrada na Crônica.' : 'Missão recusada.', 'success')
      void qc.invalidateQueries({ queryKey: ['session-live-state', sessionId] })
    },
    onError: (e: Error) => push(e.message || 'Não foi possível responder à missão.', 'error'),
  })

  const chronicle = session ? mesaDisplayName(session) : 'Crônica'
  const ambience = liveBrief?.chronicleAmbience ?? DEFAULT_CHRONICLE_AMBIENCE
  const restMode = liveBrief?.restMode ?? false
  const teatroText =
    liveBrief?.theaterPublishedText?.trim() ||
    liveBrief?.narrativeSummary?.trim() ||
    'A cena se desenrola conforme a voz do narrador. Aguarde o texto do Teatro da mente na mesa ao vivo.'
  const characterClassResolved = character ? resolveCharacterClass(character) : null
  const resources = resolveResourceProfile(
    character?.species,
    characterClassResolved,
    character?.subclass,
    character?.secondarySubclass,
  )
  const canAccessGrimoire = character
    ? canAccessGrimoireTab({
        species: character.species,
        characterClass: characterClassResolved,
        subclass: character.subclass,
        secondarySubclass: character.secondarySubclass,
        otherSpeciesType: character.identity?.otherSpeciesType ?? null,
      })
    : false
  const skills = character?.createdSkills ?? []
  const currentRound = liveBrief?.round ?? 1
  const activeTurnIndex = liveBrief?.activeTurnIndex ?? 0
  const activeEffects = useMemo(
    () =>
      (liveState?.myEffects ?? character?.effects ?? []).filter(
        (eff) => !isConditionHidden(eff.visibility),
      ),
    [liveState?.myEffects, character?.effects],
  )
  const conditionRollMod = useMemo(() => sumConditionRollModifiers(activeEffects), [activeEffects])
  const turnEconomyMap = liveBrief?.turnEconomy ?? {}

  const turnEconomyMutation = useMutation({
    mutationFn: (payload: { actorLabel: string; acao?: boolean; reacao?: boolean; movimento?: boolean }) =>
      api.setSessionTurnEconomy(sessionId, payload),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['session-live-state', sessionId] })
    },
    onError: (e: Error) => push(e.message || 'Falha ao marcar economia de turno.', 'error'),
  })

  useEffect(() => {
    const timing = liveState?.sessionTiming
    const baseMs = timing?.activeDurationMs ?? liveBrief?.activeDurationMs ?? session?.activeDurationMs ?? 0
    const anchorIso =
      timing?.lastOpenedAt ??
      liveBrief?.lastOpenedAt ??
      session?.lastOpenedAt ??
      timing?.startedAt ??
      liveBrief?.startedAt ??
      session?.startedAt ??
      null
    const serverStamp = liveState?.serverNow ?? liveBrief?.serverNow
    const clockSkewMs = serverStamp ? Date.parse(serverStamp) - Date.now() : 0
    const isOpen = (timing?.status ?? session?.status) === 'open'

    const tick = () => {
      let totalMs = baseMs
      if (isOpen && anchorIso) {
        const anchorMs = Date.parse(anchorIso)
        if (Number.isFinite(anchorMs)) {
          totalMs += Math.max(0, Date.now() + clockSkewMs - anchorMs)
        }
      }
      const mins = Math.max(0, Math.floor(totalMs / 60_000))
      setElapsed(`${String(Math.floor(mins / 60)).padStart(2, '0')}h ${String(mins % 60).padStart(2, '0')}m`)
    }
    tick()
    const id = window.setInterval(tick, 30_000)
    return () => window.clearInterval(id)
  }, [
    liveState?.sessionTiming,
    liveState?.serverNow,
    liveBrief?.activeDurationMs,
    liveBrief?.lastOpenedAt,
    liveBrief?.startedAt,
    liveBrief?.serverNow,
    session?.activeDurationMs,
    session?.lastOpenedAt,
    session?.startedAt,
    session?.status,
  ])

  useEffect(() => {
    if (!character) return
    if (character.hp.current <= 0 && !isSessionDead(sessionId, character.id)) {
      setSessionDead(sessionId, character.id, true)
    } else if (character.hp.current > 0 && isSessionDead(sessionId, character.id)) {
      setSessionDead(sessionId, character.id, false)
    }
  }, [character, sessionId])

  const initiative = useMemo(() => {
    const serverOrder = liveBrief?.initiativeOrder
    if (Array.isArray(serverOrder) && serverOrder.length > 0) {
      const threatNames = new Set(threats.map((t) => t.name.trim().toLowerCase()))
      return serverOrder.map((label) => ({
        label,
        kind: threatNames.has(label.trim().toLowerCase()) ? ('npc' as const) : ('pc' as const),
      }))
    }
    const rows: { label: string; kind: 'pc' | 'npc' }[] = []
    const seats = session?.seats ?? []
    if (seats.length > 0) {
      for (const s of seats) {
        if (!s.leftAt && s.mode !== 'spectator') rows.push({ label: s.characterName, kind: 'pc' })
      }
    } else if (character) {
      rows.push({ label: character.name, kind: 'pc' })
    }
    for (const t of threats) rows.push({ label: t.name, kind: 'npc' })
    return rows
  }, [character, liveBrief?.initiativeOrder, session?.seats, threats])
  const activeTurnActor = initiative[activeTurnIndex]?.label ?? character?.name ?? '—'

  const initiativeMode = compendium.rules.initiativeRule ?? 'by_class'
  const characterStats = character?.balanceStats ?? null
  const initiativeSpec = computeInitiativeSpec({
    mode: initiativeMode,
    characterClass: characterClassResolved,
    attributes: characterStats,
  })
  const initiativeRound = liveBrief?.initiativeRound ?? null
  const myInitiativeEntry =
    character && initiativeRound ? (initiativeRound.entries.find((e) => e.id === character.id) ?? null) : null
  const myInitiativeDisplay = (() => {
    if (myInitiativeEntry) {
      return formatInitiativeDisplay(myInitiativeEntry)
    }
    const folded = initiativeSpec.formula.toLowerCase()
    const attrLabel = folded.includes('destreza')
      ? 'Destreza'
      : folded.includes('percep')
        ? 'Percepção'
        : 'Raciocínio'
    const attrVal = folded.includes('destreza')
      ? initiativeSpec.destreza
      : folded.includes('percep')
        ? Number(characterStats?.percepcao ?? 0)
        : initiativeSpec.raciocinio
    return formatInitiativeDisplay({
      attributeLabel: attrLabel,
      attributeValue: attrVal,
      classBonus: initiativeSpec.modifier - attrVal,
      conditionMod: conditionRollMod,
    })
  })()

  const dead =
    !!character && (character.hp.current <= 0 || isSessionDead(sessionId, character.id))
  const isTorpor = dead && resources.showBlood
  const canActInCombat = Boolean(isLive && seat && !isSpectator && !restMode && !dead)
  void deadTick

  const replacementCandidates = useMemo(
    () => (profile?.characters ?? []).filter((c) => c.id !== character?.id && !c.deceased && c.hp.current > 0),
    [profile?.characters, character?.id],
  )

  async function rollPlayerInitiative() {
    if (!character || dead || !isLive || !seat || isSpectator || initRolling) return
    setInitRolling(true)
    try {
      const res = await api.rollPlayerCombatInitiative(sessionId, { characterId: character.id })
      const msg = res.display.breakdown
        ? `${character.name} · ${res.display.badge} (${res.display.breakdown})`
        : `${character.name} · ${res.display.badge}`
      push(msg, 'success')
      void qc.invalidateQueries({ queryKey: ['session-live-state', sessionId] })
    } catch (e) {
      push(e instanceof Error ? e.message : 'Não foi possível rolar iniciativa.', 'error')
    } finally {
      setInitRolling(false)
    }
  }

  async function saveSkills(next: CreatedSkill[]) {
    if (!character || dead || isSpectator) return
    setSkillBusy(true)
    try {
      const updated = await api.patchMeCharacter(character.id, {
        createdSkills: next,
        expectedRevision: character.sheetRevision,
      })
      syncCharacterInCache(updated)
      push('Habilidades salvas na ficha.', 'success')
    } catch (e) {
      push(e instanceof Error ? e.message : 'Falha ao salvar habilidades', 'error')
      throw e
    } finally {
      setSkillBusy(false)
    }
  }

  async function recordAction(
    kind: 'declaration' | 'skill' | 'damage' | 'potion' | 'turn_end',
    summary: string,
    detail?: string,
  ): Promise<boolean> {
    try {
      await api.postSessionAction(sessionId, {
        characterId: character?.id,
        characterName: character?.name,
        kind,
        summary,
        detail,
      })
      setUsedLog((prev) => [summary, ...prev].slice(0, 8))
      void qc.invalidateQueries({ queryKey: ['session-live-state', sessionId] })
      return true
    } catch (e) {
      push(e instanceof Error ? e.message : 'Não foi possível registrar a ação na mesa.', 'error')
      return false
    }
  }

  async function activateSkill(skill: CreatedSkill) {
    if (!character || dead || isSpectator) {
      push(
        isSpectator
          ? 'Você está em Modo Espectador nesta sessão.'
          : isTorpor
            ? 'Personagem em Torpor nesta sessão — necessário vitae ou intervenção do narrador.'
            : 'Personagem incapacitado nesta sessão — ficha bloqueada para combate.',
        'error',
      )
      return
    }
    if (!isLive || !seat) {
      push('Ação disponível apenas com a mesa aberta e você sentado.', 'error')
      return
    }
    if (restMode) {
      push('Mesa em modo descanso — ações de combate estão pausadas.', 'error')
      return
    }
    setVitalsBusy(true)
    try {
      const res = await api.executeSessionAction(character.id, {
        kind: 'skill',
        sessionId,
        skillId: skill.id,
      })
      syncCharacterInCache(res.character)
      setUsedLog((prev) => [res.summary, ...prev].slice(0, 8))
      push(res.summary, 'success')
      void qc.invalidateQueries({ queryKey: ['session-live-state', sessionId] })
    } catch (e) {
      push(e instanceof Error ? e.message : 'Falha ao ativar habilidade na sessão', 'error')
    } finally {
      setVitalsBusy(false)
    }
  }

  async function applyDamage(amount: number) {
    if (!character || !canActInCombat) return
    const dmg = Math.max(0, Math.floor(amount))
    if (!dmg) return
    setVitalsBusy(true)
    try {
      const res = await api.executeSessionAction(character.id, {
        kind: 'damage',
        sessionId,
        amount: dmg,
      })
      syncCharacterInCache(res.character)
      setUsedLog((prev) => [res.summary, ...prev].slice(0, 8))
      void qc.invalidateQueries({ queryKey: ['session-live-state', sessionId] })
      if (res.character.hp.current <= 0) {
        setSessionDead(sessionId, character.id, true)
        setDeadTick((n) => n + 1)
        push(
          resources.showBlood
            ? 'HP em 0 — vampiro entrou em Torpor nesta cena.'
            : 'HP em 0 — personagem incapacitado ou derrotado nesta sessão.',
          'error',
        )
      } else {
        push(res.summary, 'success')
      }
    } catch (e) {
      push(e instanceof Error ? e.message : 'Falha ao aplicar dano', 'error')
    } finally {
      setVitalsBusy(false)
    }
  }

  async function consumePotion(itemId: string) {
    if (!character || dead || isSpectator) {
      push(
        isSpectator
          ? 'Modo Espectador ativo — consumo bloqueado.'
          : isTorpor
            ? 'Em Torpor — necessário auxílio externo ou vitae.'
            : 'Personagem incapacitado — não pode consumir itens nesta cena.',
        'error',
      )
      return
    }
    if (!isLive || !seat) {
      push('Uso de consumíveis disponível apenas com a mesa aberta e você sentado.', 'error')
      return
    }
    const item = (character.inventory ?? []).find((i) => i.id === itemId)
    if (!item) return

    setVitalsBusy(true)
    try {
      const updated = await api.performInventoryItemAction(character.id, itemId, {
        action: 'consume',
        sessionId,
      })
      const hpGain = Math.max(0, updated.hp.current - character.hp.current)
      const manaGain =
        updated.mana && character.mana ? Math.max(0, updated.mana.current - character.mana.current) : 0
      const bloodGain =
        updated.blood && character.blood ? Math.max(0, updated.blood.current - character.blood.current) : 0
      syncCharacterInCache(updated)
      const bits = [
        hpGain ? `+${hpGain} HP` : null,
        manaGain ? `+${manaGain} ${resources.manaLabel.toLowerCase()}` : null,
        bloodGain ? `+${bloodGain} sangue` : null,
      ].filter(Boolean)
      const msg = bits.length > 0 ? `Consumiu ${item.name} · ${bits.join(', ')}` : `Consumiu ${item.name}`
      await recordAction('potion', msg)
      push(msg, 'success')
    } catch (e) {
      push(e instanceof Error ? e.message : 'Falha ao consumir item', 'error')
    } finally {
      setVitalsBusy(false)
    }
  }

  const rewards = myBag?.rewards ?? []
  const will = character?.will ?? { current: 4, max: 5 }
  const blood = character?.blood ?? { current: 8, max: 10 }
  const mana = character?.mana ?? { current: 8, max: 10 }
  const dreamEssence = character?.dreamEssence ?? { current: 5, max: 5 }
  const bonuses = sumEquippedBonuses(character?.inventory)
  const ca = character ? computeArmorClass(character, bonuses) : { base: 10, bonus: 0, total: 10 }
  const potions = (character?.inventory ?? []).filter(
    (i) =>
      i.category === 'elixir' ||
      i.category === 'food' ||
      /mana|cura|hp|poção|pocao|elixir|alimento/i.test(`${i.name} ${i.statsLabel ?? ''}`),
  )

  if (!loadingScheduled && (isPresencial || (!isStaff && (!session || !gate?.canEnterLive || !seat)))) {
    const lockedReason = !session
      ? 'Esta mesa não está disponível na sua conta. Confirme sua participação na Central de Sessões.'
      : isPresencial || gate?.reason === 'presencial_no_virtual_table'
        ? 'Sessões presenciais são jogadas fora do aplicativo e não abrem mesa virtual ao vivo. Acompanhe a convocação e o registro pós-sessão pela Central de Sessões.'
        : gate?.reason === 'modality_required'
          ? 'A modalidade desta sessão ainda precisa ser definida pelo narrador antes da abertura ao vivo.'
          : session.status === 'closed'
            ? 'Esta mesa já foi encerrada pelo narrador.'
            : !gate?.confirmed
              ? 'Mesas agendadas só abrem ao vivo para quem confirmou participação antes de entrar.'
              : !gate?.timeReached
                ? `Sua participação está confirmada! Esta mesa só abre ao vivo no horário marcado: ${formatScheduledDateTime(session.scheduledAt)}.`
                : session.status !== 'open'
                  ? 'Sua participação está confirmada. Aguardando o narrador abrir a mesa ao vivo.'
                  : 'Escolha um personagem na Central de Sessões para sentar à mesa ao vivo.'

    return (
      <div className="card-surface mx-auto max-w-xl space-y-4 p-6 text-center sm:p-8">
        <p className="font-label-sm text-xs tracking-[0.2em] text-secondary uppercase">{chronicle}</p>
        <h1 className="font-headline-lg text-2xl text-on-surface">
          {isPresencial ? 'Sessão presencial — sem mesa virtual' : 'Mesa ao vivo bloqueada'}
        </h1>
        <p className="text-sm leading-relaxed text-on-surface-variant">{lockedReason}</p>
        {session ? (
          <p className="text-xs text-secondary">
            Horário marcado: {formatScheduledDateTime(session.scheduledAt)}
          </p>
        ) : null}
        <div className="flex flex-wrap justify-center gap-2 pt-2">
          {!isPresencial && session && !gate?.confirmed && (session.listing ?? 'private') === 'public' && session.status !== 'closed' ? (
            <button
              type="button"
              className="btn-primary text-xs"
              disabled={confirmPresence.isPending}
              onClick={() => confirmPresence.mutate()}
            >
              {confirmPresence.isPending ? 'Confirmando…' : 'Confirmar participação'}
            </button>
          ) : null}
          {isStaff && isPresencial ? (
            <Link to="/admin/sessions" className="btn-primary text-xs">
              Gerenciar em Sessões ADM
            </Link>
          ) : null}
          <Link to="/user/sessions" className="btn-secondary text-xs">
            Voltar para Central de Sessões
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-4" style={{ paddingBottom: `${turnBarReserve}px` }}>
      {realtime.status === 'reconnecting' ? (
        <div
          role="status"
          aria-live="polite"
          className="rounded-lg border border-amber-500/45 bg-amber-950/40 px-4 py-2 text-xs text-amber-200"
        >
          Reconectando sincronização em tempo real da mesa… Os dados continuam atualizando automaticamente.
        </div>
      ) : null}
      <header className="mesa-panel overflow-hidden">
        <div className="px-4 py-4 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-label-sm text-[0.65rem] text-primary uppercase tracking-[0.2em]">{chronicle}</p>
              <h1 className="font-headline-lg mt-1 text-xl text-on-surface sm:text-2xl">Sessão ao vivo</h1>
            </div>
            <div className="flex flex-wrap gap-2 no-print">
              <button type="button" className="btn-secondary text-xs" onClick={() => openFerreiroDrawer('comercio')}>
                <span className="material-symbols-outlined text-sm text-secondary" aria-hidden="true">hardware</span>
                Ferreiro
              </button>
              <button type="button" className="btn-secondary text-xs" onClick={() => openFerreiroDrawer('leilao')}>
                <span className="material-symbols-outlined text-sm text-secondary" aria-hidden="true">gavel</span>
                Leilão
              </button>
              <button type="button" className="btn-secondary text-xs" onClick={() => setDrawerTab('shop')}>
                <span className="material-symbols-outlined text-sm text-secondary" aria-hidden="true">storefront</span>
                Mercado
              </button>
              <button type="button" className="btn-secondary text-xs" onClick={() => setDrawerTab('inventory')}>
                <span className="material-symbols-outlined text-sm text-secondary" aria-hidden="true">backpack</span>
                Inventário e Bancada
              </button>
              <button type="button" className="btn-secondary text-xs" onClick={() => openGlossaryDrawer('glossary')}>
                <span className="material-symbols-outlined text-sm text-secondary" aria-hidden="true">auto_stories</span>
                Glossário
              </button>
              <button type="button" className="btn-secondary text-xs" onClick={() => openGlossaryDrawer('studies')}>
                <span className="material-symbols-outlined text-sm text-secondary" aria-hidden="true">menu_book</span>
                Estudos
              </button>
              <button type="button" className="btn-secondary text-xs" onClick={() => setDrawerTab('sheet')}>
                <span className="material-symbols-outlined text-sm text-secondary" aria-hidden="true">assignment</span>
                Ficha e Traços
              </button>
              <button type="button" className="btn-secondary text-xs" onClick={() => window.print()}>
                Imprimir resumo
              </button>
            </div>
          </div>
          <p className="mt-1 text-sm text-on-surface-variant">
            Narrador · <span className="text-secondary">{session?.narratorName ?? session?.narratorEmail ?? 'Narrador'}</span>
            {session ? (
              <>
                <span className="mx-2 text-outline-variant">·</span>
                {formatScheduledDateTime(session.scheduledAt)}
              </>
            ) : null}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <SessionChip icon="schedule">Tempo · {elapsed}</SessionChip>
            <SessionChip icon="autorenew">Rodada {currentRound}</SessionChip>
            <SessionChip icon="cloud">{formatAmbienceChip(ambience)}</SessionChip>
            <SessionChip icon="landscape">{ambience.environment}</SessionChip>
          </div>
          {workshopShortcuts.length > 0 ? (
            <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-outline-variant/30 pt-2.5 no-print" aria-label="Atalhos de Ofícios">
              <span className="font-label-sm text-[10px] tracking-widest text-secondary uppercase">Ofícios:</span>
              {workshopShortcuts.map((shortcut) => (
                <button
                  key={shortcut.craftKey}
                  type="button"
                  className="btn-secondary px-2.5 py-1 text-xs"
                  title={`${shortcut.craftName} · Nível ${shortcut.specialtyLevel}`}
                  onClick={() => openWorkshopShortcut(shortcut.craftKey)}
                >
                  <span className="material-symbols-outlined text-sm text-secondary" aria-hidden="true">{shortcut.icon}</span>
                  {shortcut.shortcutLabel}
                </button>
              ))}
            </div>
          ) : null}
        </div>
        {isSpectator ? (
          <div className="border-t border-secondary/35 bg-secondary/10 px-4 py-2 text-xs text-secondary sm:px-6">
            Modo Espectador ativo — seu personagem tombou nesta mesa e você acompanha a sessão sem ações de combate.
          </div>
        ) : null}
        <div
          className={`border-t px-4 py-2 text-xs sm:px-6 ${
            restMode
              ? 'border-secondary/30 bg-secondary/10 text-secondary'
              : 'border-outline-variant/30 bg-surface-container-low/50 text-on-surface-variant'
          }`}
        >
          {restMode
            ? 'Modo descanso — mesa pausada; combate e feira restritos.'
            : 'Descanso desativado — combate e perigo ativos conforme o mestre.'}
        </div>
      </header>

      {session ? <SessionTableInfoPanel session={session} /> : null}

      <PhasedCombatPlayerBar
        sessionId={sessionId}
        phasedCombat={liveBrief?.phasedCombat}
        threats={threats}
        myCharacter={character}
        partyConditions={liveState?.partyConditions ?? []}
        disabled={!isLive || !seat || dead || isSpectator}
      />

      <div className="mesa-paineis-independentes grid gap-4 lg:grid-cols-3" data-mobile-section="atributos">
        <SessionPanel title="Ficha na sessão" icon="person">
          {character ? (
            <div className={`space-y-3 ${dead || isSpectator ? 'opacity-75' : ''}`}>
              {dead && isLive && seat && !isSpectator ? (
                <div className="space-y-2.5 rounded-lg border border-primary/55 bg-primary/12 p-3.5 text-xs">
                  <p className="font-semibold text-primary">
                    {isTorpor
                      ? 'HP em 0 — Personagem entrou em Torpor nesta cena.'
                      : 'HP em 0 — Seu personagem tombou nesta sessão.'}
                  </p>
                  <p className="text-on-surface-variant">
                    Escolha continuar na mesa substituindo por outro personagem com transferência integral de itens e moedas, ou encerrar como espectador.
                  </p>
                  {replacementCandidates.length > 0 ? (
                    <div className="flex flex-wrap gap-2">
                      <select
                        aria-label="Selecionar personagem substituto"
                        className="input-feudal min-w-[10rem] flex-1 text-xs normal-case"
                        value={deathReplacementId || replacementCandidates[0]!.id}
                        onChange={(e) => setDeathReplacementId(e.target.value)}
                      >
                        {replacementCandidates.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name} · Nv. {c.level} · HP {c.hp.current} de {c.hp.max}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        className="btn-primary text-xs"
                        disabled={deathChoiceMutation.isPending}
                        onClick={() =>
                          deathChoiceMutation.mutate({
                            mode: 'replace',
                            nextCharacterId: deathReplacementId || replacementCandidates[0]!.id,
                          })
                        }
                      >
                        {deathChoiceMutation.isPending ? 'Transferindo…' : 'Substituir e herdar itens e moedas'}
                      </button>
                    </div>
                  ) : (
                    <p className="text-on-surface-variant">
                      Você ainda não possui outro personagem vivo nesta conta.
                    </p>
                  )}
                  <div className="flex flex-wrap gap-2">
                    <Link
                      to={`/user/characters/new/lineage?replaceSessionId=${encodeURIComponent(sessionId)}&replaceCharacterId=${encodeURIComponent(character.id)}`}
                      className="btn-secondary text-xs"
                    >
                      Criar novo personagem
                    </Link>
                    <button
                      type="button"
                      className="btn-ghost text-xs"
                      disabled={deathChoiceMutation.isPending}
                      onClick={() => deathChoiceMutation.mutate({ mode: 'spectator' })}
                    >
                      Virar Espectador na sessão
                    </button>
                  </div>
                </div>
              ) : null}

              <div className="flex gap-4">
                <div className="flex h-28 w-24 shrink-0 items-center justify-center overflow-hidden rounded border border-secondary/40 bg-surface-container-high">
                  {character.portraitUrl ? (
                    <img src={character.portraitUrl} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <span className="material-symbols-outlined text-3xl text-outline" aria-hidden="true">
                      face
                    </span>
                  )}
                </div>
                <div className="min-w-0 flex-1 space-y-2">
                  <p className="font-serif text-lg text-on-surface">{character.name}</p>
                  <p className="text-xs text-on-surface-variant">
                    {formatSpeciesDisplay(character.species, character.identity?.otherSpeciesType)}
                    {character.clan ? ` · ${character.clan}` : ''} · Nv {character.level}
                    {character.identity?.craftName ? ` · ${character.identity.craftName}` : ''}
                  </p>
                  {resources.showHp ? (
                    <StatBar
                      label="HP"
                      current={character.hp.current}
                      max={character.hp.max}
                      bonus={bonuses.hp}
                    />
                  ) : null}
                  {resources.showBlood ? (
                    <StatBar label="Pontos de sangue" current={blood.current} max={blood.max} variant="blood" />
                  ) : null}
                  {(() => {
                    const hunger = evaluateVampireHunger({ species: character.species, blood })
                    const hasReserve = (character.inventory ?? []).some((i) => isBloodReserveItem(i))
                    const powers = getSpeciesPowersForCharacter(character.species, character.clan)
                    return (
                      <div className="space-y-1.5">
                        {hunger.hungry ? (
                          <p
                            role="alert"
                            className="rounded border border-primary/60 bg-primary/15 px-2.5 py-1.5 text-[11px] font-medium text-primary"
                          >
                            Fome Vampírica e Compulsão: Sangue em {hunger.current} de {hunger.max} — limiar até {hunger.threshold}.
                          </p>
                        ) : null}
                        <div className="flex flex-wrap gap-1.5">
                          {hunger.isVampire ? (
                            <button
                              type="button"
                              className={`px-2 py-1 text-[11px] ${hunger.hungry ? 'btn-primary' : 'btn-secondary'}`}
                              disabled={vitalsBusy || !isLive || !seat || dead || isSpectator || !hasReserve}
                              onClick={() => {
                                if (vitalsBusy) return
                                setVitalsBusy(true)
                                void api
                                  .performSpeciesAction(character.id, { action: 'consume_blood_reserve', sessionId })
                                  .then((res) => {
                                    syncCharacterInCache(res.character)
                                    push(res.summary, 'success')
                                    void qc.invalidateQueries({ queryKey: ['session-live-state', sessionId] })
                                  })
                                  .catch((err: Error) => push(err.message, 'error'))
                                  .finally(() => setVitalsBusy(false))
                              }}
                            >
                              Consumir Reserva de Sangue
                            </button>
                          ) : null}
                          {powers.map((power) => (
                            <button
                              key={power.id}
                              type="button"
                              className="btn-secondary px-2 py-1 text-[11px]"
                              disabled={vitalsBusy || !isLive || !seat || dead || isSpectator}
                              title={power.summary}
                              onClick={() => {
                                if (vitalsBusy) return
                                setVitalsBusy(true)
                                void api
                                  .performSpeciesAction(character.id, {
                                    action: 'activate_power',
                                    powerName: power.name,
                                    resource: power.resource,
                                    cost: power.cost,
                                    healHp: power.id === 'vamp_regeneracao' ? 3 : 0,
                                    sessionId,
                                  })
                                  .then((res) => {
                                    syncCharacterInCache(res.character)
                                    push(res.summary, 'success')
                                    void qc.invalidateQueries({ queryKey: ['session-live-state', sessionId] })
                                  })
                                  .catch((err: Error) => push(err.message, 'error'))
                                  .finally(() => setVitalsBusy(false))
                              }}
                            >
                              {power.name} · -{power.cost} {power.resourceLabel}
                            </button>
                          ))}
                        </div>
                      </div>
                    )
                  })()}
                  {resources.showMana ? (
                    <StatBar
                      label={resources.manaLabel}
                      current={mana.current}
                      max={mana.max}
                      bonus={bonuses.mana}
                      variant="mana"
                    />
                  ) : null}
                  {resources.showDreamEssence ? (
                    <StatBar
                      label="Essência dos Sonhos"
                      current={dreamEssence.current}
                      max={dreamEssence.max}
                      variant="mana"
                    />
                  ) : null}
                  {resources.showWill ? (
                    <StatBar label="Força de vontade" current={will.current} max={will.max} variant="will" />
                  ) : null}
                  <StatBar
                    label="Classe de armadura · CA"
                    current={ca.total}
                    max={Math.max(ca.total, ca.base + Math.abs(ca.bonus), 20)}
                    bonus={ca.bonus}
                    variant="defense"
                  />
                  <StatBar
                    label="Experiência · XP"
                    current={character.xp?.current ?? 0}
                    max={Math.max(character.xp?.toNext ?? xpRequiredToAdvance(character.level), 1)}
                    variant="xp"
                  />
                </div>
              </div>

              {!dead && !isSpectator ? (
                <div className="space-y-2 rounded border border-outline-variant/35 bg-surface-container-lowest/40 p-3">
                  <p className="text-xs font-semibold tracking-wider text-secondary uppercase">Combate</p>
                  <div className="inline-form-row">
                    <label className="flex items-center gap-2 text-xs uppercase text-on-surface-variant whitespace-nowrap">
                      Dano recebido
                      <input
                        type="number"
                        min={1}
                        className="input-feudal w-20"
                        value={damageInput}
                        onChange={(e) => setDamageInput(Math.max(1, Math.floor(Number(e.target.value) || 1)))}
                      />
                    </label>
                    <button
                      type="button"
                      className="btn-primary shrink-0 whitespace-nowrap text-xs"
                      disabled={vitalsBusy || !canActInCombat}
                      onClick={() => void applyDamage(damageInput)}
                    >
                      Aplicar dano
                    </button>
                  </div>
                  {potions.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {potions.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          className="btn-secondary text-xs"
                          disabled={vitalsBusy || !isLive || !seat}
                          onClick={() => void consumePotion(p.id)}
                        >
                          Usar {p.name}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-on-surface-variant">
                      Sem consumíveis na bolsa. Recuperação fora de descanso exige poção, alimento ou habilidade.
                    </p>
                  )}
                </div>
              ) : null}

              {activeEffects.length > 0 ? (
                <div className="space-y-1.5 rounded border border-secondary/35 bg-secondary/5 p-2.5">
                  <p className="text-[11px] font-semibold tracking-wider text-secondary uppercase">
                    Condições e efeitos ativos · {activeEffects.length}
                  </p>
                  <ul className="space-y-1 text-xs">
                    {activeEffects.map((eff) => (
                      <li key={eff.id} className="rounded border border-outline-variant/30 bg-surface-container-lowest/60 px-2.5 py-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-1">
                          <span className="font-medium text-on-surface">
                            {eff.name}
                            {eff.rollModifier ? (
                              <span className="ml-1.5 rounded bg-primary/15 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                                {eff.rollModifier > 0 ? `+${eff.rollModifier}` : eff.rollModifier} rolagem
                              </span>
                            ) : null}
                            {eff.recurringDamage ? (
                              <span className="ml-1.5 rounded bg-primary/15 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                                {eff.recurringDamage} por turno
                              </span>
                            ) : null}
                          </span>
                          <span className="text-[10px] text-secondary">
                            {eff.remainingTurns != null
                              ? `${eff.remainingTurns} ${eff.remainingTurns === 1 ? 'turno' : 'turnos'}`
                              : eff.endsAt
                                ? `até ${new Date(eff.endsAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`
                                : 'Indefinida'}
                          </span>
                        </div>
                        {eff.effectText ? (
                          <p className="mt-0.5 text-[11px] text-on-surface-variant">{eff.effectText}</p>
                        ) : null}
                        {eff.removalRule ? (
                          <p className="mt-0.5 text-[10px] text-outline">Remoção: {eff.removalRule}</p>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              <SessionRollBox
                sessionId={sessionId}
                characterName={character.name}
                character={character}
                rolls={sessionRolls}
                conditionRollMod={conditionRollMod}
                disabled={dead || isSpectator || !isLive || !seat}
                onRolled={() => void qc.invalidateQueries({ queryKey: ['session-live-state', sessionId] })}
              />

              <div className="inline-form-row">
                <button type="button" className="btn-secondary shrink-0 whitespace-nowrap text-xs" onClick={() => setDrawerTab('sheet')}>
                  Abrir ficha completa
                </button>
                <select
                  aria-label="Selecionar personagem para trocar na mesa"
                  className="input-feudal min-w-[9rem] flex-1 text-xs normal-case"
                  value={replaceId}
                  onChange={(e) => setReplaceId(e.target.value)}
                  disabled={dead || isSpectator || !isLive || !seat}
                >
                  <option value="">Substituir personagem…</option>
                  {(profile?.characters ?? [])
                    .filter((c) => c.id !== character.id && !c.deceased)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                </select>
                <button
                  type="button"
                  className="btn-secondary shrink-0 whitespace-nowrap text-xs"
                  disabled={dead || isSpectator || !isLive || !seat || !replaceId || replaceChar.isPending}
                  onClick={() => replaceChar.mutate(replaceId)}
                >
                  Trocar
                </button>
              </div>
            </div>
          ) : (
            <p className="text-sm text-on-surface-variant">
              <Link to="/user/characters/new/lineage" className="text-secondary underline">
                Crie um personagem
              </Link>{' '}
              para usar a ficha na sessão.
            </p>
          )}
        </SessionPanel>

        <div data-mobile-section="magia_oficio">
          <SessionPanel title="Habilidades" icon="auto_awesome">
            {character && !dead && !isSpectator ? (
              <div className="space-y-4">
                <CreatedSkillsPanel
                  skills={skills}
                  characterLevel={character.level}
                  species={character.species}
                  characterClass={characterClassResolved}
                  subclass={character.subclass}
                  secondarySubclass={character.secondarySubclass}
                  abilities={character.balanceStats}
                  craftSpecializations={character.identity?.craftSpecializations}
                  busy={skillBusy || vitalsBusy || !isLive || !seat}
                  compact
                  onChange={saveSkills}
                  onUse={canActInCombat ? (s) => void activateSkill(s) : undefined}
                  onAdjustCharge={(skill, delta) => {
                    void api
                      .adjustSkillCharge(character.id, skill.id, delta, sessionId)
                      .then((res) => {
                        syncCharacterInCache(res.character)
                        void qc.invalidateQueries({ queryKey: ['session-live-state', sessionId] })
                      })
                      .catch((err: Error) => push(err.message || 'Falha ao atualizar cargas.', 'error'))
                  }}
                />
                {canAccessGrimoire ? (
                  <div className="border-t border-outline-variant/30 pt-3">
                    <GrimoireRitualsPanel
                      character={character}
                      sessionId={sessionId}
                      compact
                      disabled={!isLive || !seat || dead || isSpectator}
                      onCharacterUpdated={(updated) => {
                        syncCharacterInCache(updated)
                        void qc.invalidateQueries({ queryKey: ['session-live-state', sessionId] })
                      }}
                    />
                  </div>
                ) : null}
              </div>
            ) : character && (dead || isSpectator) ? (
              <p className="text-sm text-primary">
                {isSpectator
                  ? 'Habilidades desativadas no Modo Espectador.'
                  : 'Habilidades bloqueadas — escolha substituir personagem ou virar espectador.'}
              </p>
            ) : (
              <p className="text-sm text-on-surface-variant">Sem personagem ativo.</p>
            )}
          </SessionPanel>
        </div>

        <div data-mobile-section="combate">
          <SessionPanel title="Iniciativa" icon="format_list_numbered">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-on-surface-variant">
                Rodada {currentRound} · {initiativeMode === 'uniform' ? 'Regra Única' : 'Por Classe'}
                {initiativeRound
                  ? ` · ${COMBAT_TURN_ORDER_MODES.find((m) => m.key === initiativeRound.turnOrderMode)?.label ?? 'Alternância 1 para 1'}`
                  : ''}
              </p>
              {character ? (
                <button
                  type="button"
                  className="btn-primary px-2.5 py-1 text-xs"
                  disabled={dead || isSpectator || !isLive || !seat || initRolling}
                  title={`Previsão: ${myInitiativeDisplay.preview}`}
                  onClick={() => void rollPlayerInitiative()}
                >
                  <span className="material-symbols-outlined text-sm" aria-hidden="true">casino</span>
                  {initRolling ? 'Rolando…' : 'Rolar minha iniciativa'}
                </button>
              ) : null}
            </div>
            {character ? (
              <div className="mb-2 rounded border border-secondary/35 bg-surface-container-lowest/40 px-2.5 py-1.5 text-[11px]">
                <p className="font-semibold text-secondary">{myInitiativeDisplay.badge}</p>
                <p className="text-on-surface-variant">
                  Previsão: {myInitiativeDisplay.preview}
                  {myInitiativeDisplay.breakdown ? ` · Resultado: ${myInitiativeDisplay.breakdown}` : ''}
                </p>
              </div>
            ) : null}
            {initiative.length === 0 ? (
              <p className="text-sm text-on-surface-variant">Aguardando ordem do mestre.</p>
            ) : (
              <ol className="space-y-1.5">
                {initiative.map((row, i) => {
                  const ecoKey = normalizeActorEconomyKey(row.label)
                  const eco = turnEconomyMap[ecoKey] ?? DEFAULT_TURN_ECONOMY
                  const canToggleEco =
                    Boolean(isLive && !dead && !isSpectator && (isStaff || (character && normalizeActorEconomyKey(character.name) === ecoKey)))
                  return (
                    <li
                      key={`${row.label}-${i}`}
                      className={`rounded px-2 py-1.5 text-sm ${
                        i === activeTurnIndex % Math.max(1, initiative.length)
                          ? 'border border-primary/40 bg-primary/10'
                          : 'border border-outline-variant/30'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-serif">{row.label}</span>
                        <span className="text-xs text-on-surface-variant">{i + 1}º</span>
                      </div>
                      <div className="mt-1.5 flex flex-wrap gap-1" aria-label={`Economia de turno de ${row.label}`}>
                        {(
                          [
                            ['acao', 'Ação'],
                            ['reacao', 'Reação'],
                            ['movimento', 'Movimento'],
                          ] as const
                        ).map(([field, label]) => (
                          <button
                            key={field}
                            type="button"
                            disabled={!canToggleEco || turnEconomyMutation.isPending}
                            aria-pressed={eco[field]}
                            className={`rounded border px-1.5 py-0.5 text-[10px] font-medium transition ${
                              eco[field]
                                ? 'border-primary/50 bg-primary/20 text-primary line-through'
                                : 'border-secondary/40 bg-surface text-secondary hover:bg-secondary/10'
                            } disabled:cursor-default disabled:opacity-75`}
                            onClick={() =>
                              canToggleEco &&
                              turnEconomyMutation.mutate({
                                actorLabel: row.label,
                                [field]: !eco[field],
                              })
                            }
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </li>
                  )
                })}
              </ol>
            )}
          </SessionPanel>
        </div>
      </div>

      <div className="mesa-paineis-independentes grid gap-4 lg:grid-cols-2">
        <SessionPanel title="Teatro da mente" icon="theater_comedy">
          <p className="mb-2 text-[11px] text-on-surface-variant">
            Narração compartilhada da cena publicada pelo narrador; não é um mapa de combate.
          </p>
          <p className="font-serif text-sm leading-relaxed whitespace-pre-wrap text-on-surface">{teatroText}</p>
          <p className="mt-3 text-xs text-on-surface-variant">Tom: {ambience.atmosphere}</p>
          {(liveBrief?.sceneNpcs?.length ?? 0) > 0 ? (
            <div className="mt-4 space-y-2 border-t border-outline-variant/30 pt-3">
              <p className="font-label-sm text-[0.65rem] tracking-wider text-secondary uppercase">NPCs em cena</p>
              <ul className="space-y-2">
                {liveBrief!.sceneNpcs.map((npc) => (
                  <li key={npc.id} className="rounded border border-outline-variant/30 bg-surface-container-low/40 px-3 py-2">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <p className="font-serif text-sm text-on-surface">{npc.name}</p>
                      <div className="flex flex-wrap gap-1 text-[10px]">
                        <span className="rounded border border-outline-variant/40 bg-surface px-1.5 py-0.5 text-on-surface-variant">
                          {npc.narrativeRole === 'quest_giver'
                            ? 'Doador de missão'
                            : npc.narrativeRole === 'combatant'
                              ? 'Combatente'
                              : 'Somente conversa'}
                        </span>
                        {npc.attitude ? (
                          <span className="rounded border border-secondary/40 bg-secondary/10 px-1.5 py-0.5 text-secondary">
                            {npc.attitude === 'amigavel'
                              ? 'Amigável'
                              : npc.attitude === 'hostil'
                                ? 'Hostil'
                                : 'Indiferente'}
                          </span>
                        ) : null}
                      </div>
                    </div>
                    {npc.description ? (
                      <p className="mt-0.5 text-xs leading-relaxed text-on-surface-variant">{npc.description}</p>
                    ) : null}
                    {npc.conditions && npc.conditions.length > 0 ? (
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {npc.conditions.map((cond) => (
                          <span
                            key={cond.id}
                            title={cond.effectText || cond.name}
                            className="rounded-full border border-secondary/40 bg-secondary/10 px-2 py-0.5 text-[10px] text-secondary"
                          >
                            {cond.name}
                            {cond.remainingTurns != null ? ` · ${cond.remainingTurns}t` : ''}
                          </span>
                        ))}
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </SessionPanel>

        <div className="space-y-4">
          <SessionPanel title="Crônica" icon="menu_book">
            {liveBrief?.missions && liveBrief.missions.length > 0 ? (
              <div className="mb-3 rounded border border-outline-variant/30 bg-surface-container-lowest/40 p-2.5">
                <p className="text-[10px] font-semibold tracking-wider text-secondary uppercase">Objetivos do ato</p>
                <ul className="mt-1.5 space-y-1 text-xs text-on-surface">
                  {liveBrief.missions.map((m, idx) => (
                    <li key={`${m.title}-${idx}`} className="flex items-center justify-between gap-2">
                      <span>{m.title}</span>
                      <span className="text-[10px] text-secondary uppercase">
                        {m.priority === 'alta' ? 'Urgente' : m.priority === 'media' ? 'Principal' : 'Secundária'}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {(liveBrief?.npcMissions?.length ?? 0) > 0 ? (
              <div className="mb-3 space-y-2 rounded border border-secondary/35 bg-surface-container-lowest/40 p-2.5">
                <p className="text-[10px] font-semibold tracking-wider text-secondary uppercase">Missões oferecidas na cena</p>
                <ul className="space-y-2 text-xs">
                  {liveBrief!.npcMissions!.map((m) => {
                    const acceptedByMe = Boolean(character && m.acceptedByCharacterIds?.includes(character.id))
                    const declinedByMe = Boolean(character && m.declinedByCharacterIds?.includes(character.id))
                    return (
                      <li key={m.id} className="rounded border border-outline-variant/30 bg-surface-container-low/50 p-2">
                        <div className="flex flex-wrap items-center justify-between gap-1">
                          <span className="font-serif font-semibold text-on-surface">{m.title}</span>
                          <span className="rounded border border-secondary/40 px-1.5 py-0.5 text-[10px] text-secondary">
                            {m.status === 'completed'
                              ? 'Concluída'
                              : acceptedByMe
                                ? 'Aceita'
                                : declinedByMe
                                  ? 'Recusada'
                                  : 'Oferecida'}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-on-surface-variant">
                          Solicitante: {m.npcName} · {m.description}
                        </p>
                        {m.rewardSummary ? (
                          <p className="mt-0.5 text-[10px] text-secondary">Recompensa: {m.rewardSummary}</p>
                        ) : null}
                        {m.rewardDiscountFamily ? (
                          <p className="mt-0.5 text-[10px] font-medium text-success">
                            Desconto comercial: {m.rewardDiscountFamily} (base −{m.rewardDiscountBasePercent ?? 5}%, escala com afinidade e maestria até −15%)
                          </p>
                        ) : null}
                        {m.status !== 'completed' && character && isLive && seat && !dead && !isSpectator ? (
                          <div className="mt-1.5 flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              className="btn-primary px-2 py-0.5 text-[11px]"
                              disabled={respondMissionMutation.isPending || acceptedByMe}
                              onClick={() => respondMissionMutation.mutate({ missionId: m.id, decision: 'accept' })}
                            >
                              {acceptedByMe ? 'Aceita' : 'Aceitar missão'}
                            </button>
                            <button
                              type="button"
                              className="btn-secondary px-2 py-0.5 text-[11px]"
                              disabled={respondMissionMutation.isPending || declinedByMe}
                              onClick={() => respondMissionMutation.mutate({ missionId: m.id, decision: 'decline' })}
                            >
                              {declinedByMe ? 'Recusada' : 'Recusar'}
                            </button>
                          </div>
                        ) : null}
                      </li>
                    )
                  })}
                </ul>
              </div>
            ) : null}
            {persistedActions.length > 0 || usedLog.length > 0 ? (
              <ul className="mt-3 max-h-48 space-y-1.5 overflow-y-auto text-xs text-on-surface-variant">
                {(persistedActions.length > 0
                  ? persistedActions.map((a) => `${a.actorName || a.characterName || 'Sistema'}: ${a.summary}`)
                  : usedLog
                ).map((line, i) => (
                  <li key={`${line}-${i}`} className="rounded border border-outline-variant/25 px-2 py-1.5">
                    {line}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-sm text-on-surface-variant">Use uma habilidade criada para registrar na sessão.</p>
            )}
            <div className="mt-3 space-y-1.5 border-t border-outline-variant/25 pt-3">
              <label htmlFor="player-declare-action" className="block text-xs uppercase text-on-surface-variant">
                Declarar ação ao narrador
              </label>
              <div className="inline-form-row">
                <input
                  id="player-declare-action"
                  className="input-feudal flex-1 normal-case"
                  value={declareText}
                  onChange={(e) => setDeclareText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && declareText.trim() && isLive && seat && !dead && !isSpectator && !actionBusy) {
                      e.preventDefault()
                      const text = declareText.trim()
                      setActionBusy(true)
                      void recordAction('declaration', `Declaração: ${text}`)
                        .then((ok) => {
                          if (ok) {
                            setDeclareText('')
                            push('Declaração registrada na sessão.', 'success')
                          }
                        })
                        .finally(() => setActionBusy(false))
                    }
                  }}
                  placeholder="Descreva o que seu personagem faz…"
                />
                <button
                  type="button"
                  className="btn-secondary shrink-0 whitespace-nowrap text-xs"
                  disabled={!declareText.trim() || !isLive || !seat || dead || isSpectator || actionBusy}
                  onClick={() => {
                    const text = declareText.trim()
                    if (!text || actionBusy) return
                    setActionBusy(true)
                    void recordAction('declaration', `Declaração: ${text}`)
                      .then((ok) => {
                        if (ok) {
                          setDeclareText('')
                          push('Declaração registrada na sessão.', 'success')
                        }
                      })
                      .finally(() => setActionBusy(false))
                  }}
                >
                  {actionBusy ? 'Enviando…' : 'Enviar declaração'}
                </button>
              </div>
            </div>
          </SessionPanel>

          <SessionPanel title="Espólios" icon="shopping_bag">
            {(d5State?.rights ?? []).map((right) => (
              <form
                key={right.id}
                className="mb-2 rounded border border-outline-variant/40 p-2"
                onSubmit={(e) => {
                  e.preventDefault()
                  const face = Number(d5Faces[right.id])
                  if (!Number.isInteger(face) || face < 1 || face > 5) return
                  claimD5.mutate({ rightId: right.id, face })
                }}
              >
                <p className="font-serif text-sm text-on-surface">Espólio de {right.threatName} · D5</p>
                {right.face ? (
                  <p className="text-xs text-on-surface-variant">
                    Face {right.face}. {right.resultLabel || right.status}
                  </p>
                ) : (
                  <div className="mt-1 inline-form-row">
                    <input
                      aria-label={`Face do D5 de ${right.threatName}`}
                      className="input-feudal w-full py-1 pl-2 text-xs sm:w-20"
                      inputMode="numeric"
                      value={d5Faces[right.id] ?? ''}
                      onChange={(e) => setD5Faces((prev) => ({ ...prev, [right.id]: e.target.value.replace(/[^\d]/g, '') }))}
                    />
                    <button type="submit" className="btn-secondary shrink-0 whitespace-nowrap text-xs" disabled={claimD5.isPending}>
                      Confirmar face
                    </button>
                  </div>
                )}
              </form>
            ))}
            {rewards.length === 0 && (d5State?.rights.length ?? 0) === 0 ? (
              <p className="text-sm text-on-surface-variant">Nenhuma recompensa nesta mesa ainda.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {rewards.map((r, i) => (
                  <li key={`${r.label}-${i}`} className="rounded border border-outline-variant/30 px-3 py-2">
                    <span className="font-serif text-on-surface">{r.label}</span>
                  </li>
                ))}
              </ul>
            )}
          </SessionPanel>
        </div>
      </div>

      <div className="grid gap-4">
        <SessionPanel title="Ameaças em cena" icon="pest_control">
          {threats.length === 0 ? (
            <p className="text-sm text-on-surface-variant">Nenhum monstro em cena — o mestre adiciona pela mesa.</p>
          ) : (
            <ul className="grid gap-4 sm:grid-cols-2">
              {threats.map((t) => (
                <li key={t.id}>
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-serif text-lg text-on-surface">
                      {(t.activePhase ?? 1) >= 2 && t.phase2Name ? t.phase2Name : t.name}
                    </p>
                    {(t.activePhase ?? 1) >= 2 ? (
                      <span className="rounded border border-primary/50 bg-primary/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-primary">
                        Fase 2
                      </span>
                    ) : null}
                  </div>
                  <StatBar label="HP" current={t.hpCurrent} max={t.hpMax} />
                  <StatBar label="Mana" current={t.manaCurrent} max={Math.max(t.manaMax, 1)} variant="will" />
                  {t.conditions && t.conditions.length > 0 ? (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {t.conditions
                        .filter((cond) => !isConditionHidden(cond.visibility))
                        .map((cond) => (
                          <span
                            key={cond.id}
                            title={cond.effectText || cond.name}
                            className="rounded-full border border-primary/40 bg-primary/10 px-2 py-0.5 text-[10px] text-primary"
                          >
                            {cond.name}
                            {cond.remainingTurns != null ? ` · ${cond.remainingTurns}t` : ''}
                            {cond.rollModifier ? ` · ${cond.rollModifier > 0 ? `+${cond.rollModifier}` : cond.rollModifier}` : ''}
                          </span>
                        ))}
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </SessionPanel>
      </div>

      <div className="space-y-4">
        <SessionPanel title="Diário Descoberto do Grupo" icon="auto_stories">
          <GroupJournalPanel entries={liveBrief?.groupJournal ?? []} />
        </SessionPanel>
        <SessionPanel title="Tesouro do Grupo" icon="account_balance">
          <PartyTreasuryPanel
            sessionId={sessionId}
            treasury={liveBrief?.partyTreasury}
            seats={session?.seats ?? []}
            mode="player"
            myCharacterId={character?.id}
            personalWallet={character?.wallet}
            live={isLive && !dead && !isSpectator && Boolean(seat)}
          />
        </SessionPanel>
      </div>

      <footer
        ref={turnBarRef}
        className="mesa-panel safe-pb fixed right-0 bottom-0 left-0 z-40 rounded-none border-t border-outline-variant/50 bg-surface/95 py-2.5 backdrop-blur-md lg:left-56 xl:left-60"
      >
        <nav
          aria-label="Navegação rápida mobile da mesa"
          className="mb-2 grid grid-cols-4 border-b border-outline-variant/35 pb-1.5 md:hidden"
        >
          {(
            [
              ['combate', 'swords', 'Combate'],
              ['atributos', 'person', 'Atributos'],
              ['inventario', 'backpack', 'Inventário'],
              ['magia_oficio', 'auto_awesome', canAccessGrimoire ? 'Grimório' : 'Habilidades'],
            ] as const
          ).map(([id, icon, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setMobileTab(id)
                if (id === 'inventario') {
                  setDrawerTab('inventory')
                  return
                }
                const section = document.querySelector(`[data-mobile-section="${id}"]`)
                section?.scrollIntoView({ behavior: 'smooth', block: 'start' })
              }}
              className={`flex flex-col items-center justify-center gap-0.5 py-1 text-[10px] font-medium ${
                mobileTab === id ? 'text-secondary' : 'text-on-surface-variant'
              }`}
            >
              <span className="material-symbols-outlined text-base" aria-hidden="true">{icon}</span>
              <span>{label}</span>
            </button>
          ))}
        </nav>
        <div className="flex w-full flex-wrap items-center justify-between gap-3 px-[clamp(1rem,2.5vw,2.5rem)]">
          <p className="text-xs text-on-surface-variant">
            Turno · <strong className="text-primary">{activeTurnActor}</strong>
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              className="btn-secondary text-xs"
              disabled={leave.isPending}
              onClick={() => leave.mutate()}
            >
              Sair da sala
            </button>
            <button
              type="button"
              className="btn-primary text-xs"
              disabled={restMode || !character || !isLive || !seat || dead || isSpectator || actionBusy}
              onClick={() => {
                if (actionBusy) return
                setActionBusy(true)
                void recordAction('turn_end', `${character?.name ?? 'Personagem'} concluiu o turno`)
                  .then((ok) => {
                    if (ok) push('Turno concluído e registrado na mesa.', 'success')
                  })
                  .finally(() => setActionBusy(false))
              }}
            >
              {actionBusy ? 'Registrando…' : 'Concluir turno'}
            </button>
          </div>
        </div>
      </footer>

      <SessionInGameDrawers
        openTab={drawerTab}
        sessionId={sessionId}
        character={character}
        playerName={auth?.displayName}
        restMode={restMode}
        isLive={isLive && !dead && !isSpectator && Boolean(seat)}
        ferreiroInitialTab={ferreiroInitialTab}
        activeWorkshopCraftKey={activeWorkshopCraftKey}
        initialGlossaryPanel={glossaryInitialPanel}
        onSelectTab={setDrawerTab}
        onClose={() => setDrawerTab(null)}
        onCharacterUpdated={(updated) => syncCharacterInCache(updated)}
      />
    </div>
  )
}

function SessionRollBox({
  sessionId,
  characterName,
  character,
  rolls,
  conditionRollMod = 0,
  disabled = false,
  onRolled,
}: {
  sessionId: string
  characterName: string
  character?: ProfileCharacterSummary
  rolls: Array<{ id: string; at: string; characterName: string; formula: string; total: number; secret: boolean }>
  conditionRollMod?: number
  disabled?: boolean
  onRolled: () => void
}) {
  const [formula, setFormula] = useState('1d10')
  const [rolling, setRolling] = useState(false)
  const [attrKey, setAttrKey] = useState('')
  const [abilityKey, setAbilityKey] = useState('')
  const { compendium } = useCompendium()
  const { push } = useToast()

  const stats = character?.balanceStats ?? {}
  const baseAbilities = useMemo(() => {
    const apts = compendium.aptitudes ?? []
    if (apts.length > 0) return apts
    return compendium.abilities.filter((a) => !a.parentKey)
  }, [compendium.aptitudes, compendium.abilities])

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
        craftSpecializations: character?.identity?.craftSpecializations,
        craftKey: character?.identity?.craftKey,
        craftName: character?.identity?.craftName,
        craftFamilies: character?.identity?.craftFamilies,
        fallbackCompetenceByCraftKey: craftFallbackMap,
      }),
    [
      character?.identity?.craftSpecializations,
      character?.identity?.craftKey,
      character?.identity?.craftName,
      character?.identity?.craftFamilies,
      craftFallbackMap,
    ],
  )

  const craftSpecs = character?.identity?.craftSpecializations ?? []

  function resolveCraftBonusForSelection(selectedAbility: string) {
    if (!selectedAbility) return null
    if (selectedAbility === '__craft__') {
      return {
        bonus: 1,
        craftName: craftSpecs[0]?.craftName || character?.identity?.craftName || 'Ofício',
      }
    }
    if (selectedAbility.startsWith('__craft__:')) {
      const key = selectedAbility.slice('__craft__:'.length)
      const found = craftSpecs.find((s) => s.craftKey === key)
      return { bonus: 1, craftName: found?.craftName || key }
    }
    const normalized = normalizeCraftCompetenceKey(selectedAbility)
    return craftBonuses[selectedAbility] ?? (normalized ? craftBonuses[normalized] : null) ?? null
  }

  const activeCraftBonus = resolveCraftBonusForSelection(abilityKey)

  function buildPoolFormula(nextAttr: string, nextAbility: string) {
    const aDots = nextAttr ? Number(stats[nextAttr] ?? 1) : 0
    const bDots =
      nextAbility === '__craft__' || nextAbility.startsWith('__craft__:')
        ? Number(stats.oficio_principal ?? stats.oficios ?? 1)
        : nextAbility
          ? Number(stats[nextAbility] ?? 0)
          : 0
    const pool = Math.max(1, aDots + bDots)
    const craftBonus = resolveCraftBonusForSelection(nextAbility)
    const totalMod = (craftBonus?.bonus ?? 0) + Math.trunc(conditionRollMod)
    const modSuffix = totalMod > 0 ? `+${totalMod}` : totalMod < 0 ? `${totalMod}` : ''
    setFormula(`${pool}d10${modSuffix}`)
  }

  function quickRoll(label: string, rollFormula: string) {
    if (disabled || rolling) return
    setRolling(true)
    void api
      .rollAtSession(sessionId, { formula: rollFormula, characterName })
      .then((row) => {
        push(`${label} · ${row.formula} = ${row.total}`, 'success')
        onRolled()
      })
      .catch((error: Error) => push(error.message, 'error'))
      .finally(() => setRolling(false))
  }

  return (
    <div className="space-y-2 rounded border border-outline-variant/35 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-semibold tracking-wider text-secondary uppercase">Testes rápidos</p>
          <p className="text-[11px] text-on-surface-variant">
            Consulta fora de combate: role uma reserva de d10 para Prontidão ou Ofício. Condições e bônus aplicáveis entram no cálculo; não é iniciativa, ataque nem dano.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {conditionRollMod !== 0 ? (
            <span className="rounded border border-primary/50 bg-primary/15 px-2 py-0.5 text-[10px] font-semibold text-primary">
              Condições: {conditionRollMod > 0 ? `+${conditionRollMod}` : conditionRollMod}
            </span>
          ) : null}
          {activeCraftBonus ? (
            <span className="rounded border border-secondary/50 bg-secondary/15 px-2 py-0.5 text-[10px] font-semibold text-secondary">
              +{activeCraftBonus.bonus} Ofício · {activeCraftBonus.craftName}
            </span>
          ) : null}
        </div>
      </div>

      {character ? (
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            className="btn-secondary px-2 py-1 text-[11px]"
            disabled={disabled || rolling}
            title={`Percepção ${Number(stats.percepcao ?? 1)} + Prontidão ${Number(stats.prontidao ?? 0)} = ${Math.max(1, Number(stats.percepcao ?? 1) + Number(stats.prontidao ?? 0))}d10`}
            onClick={() => {
              const perc = Number(stats.percepcao ?? 1)
              const pront = Number(stats.prontidao ?? 0)
              const pool = Math.max(1, perc + pront)
              const totalBonus = (craftBonuses.prontidao?.bonus ?? 0) + Math.trunc(conditionRollMod)
              const suffix = totalBonus > 0 ? `+${totalBonus}` : totalBonus < 0 ? `${totalBonus}` : ''
              quickRoll(`Percepção (${perc}) + Prontidão (${pront})`, `${pool}d10${suffix}`)
            }}
          >
            Prontidão ({Math.max(1, Number(stats.percepcao ?? 1) + Number(stats.prontidao ?? 0))}d10)
            {craftBonuses.prontidao ? ' · +1 Ofício' : ''}
          </button>
          {craftSpecs.length > 0 ? (
            craftSpecs.map((spec) => {
              const compKey = spec.competenceKey ? normalizeCraftCompetenceKey(spec.competenceKey) : 'oficios'
              const pool = Math.max(1, Number(stats.inteligencia ?? 1) + Number(stats[compKey] ?? stats.oficios ?? 0))
              const totalBonus = 1 + Math.trunc(conditionRollMod)
              const suffix = totalBonus > 0 ? `+${totalBonus}` : totalBonus < 0 ? `${totalBonus}` : ''
              return (
                <button
                  key={spec.craftKey}
                  type="button"
                  className="btn-secondary border-secondary/45 px-2 py-1 text-[11px] text-secondary"
                  disabled={disabled || rolling}
                  onClick={() => {
                    quickRoll(`Testar Ofício · ${spec.craftName}`, `${pool}d10${suffix}`)
                  }}
                >
                  Testar Ofício · {spec.craftName} ({pool}d10 · +1 Ofício)
                </button>
              )
            })
          ) : character.identity?.craftName ? (
            <button
              type="button"
              className="btn-secondary border-secondary/45 px-2 py-1 text-[11px] text-secondary"
              disabled={disabled || rolling}
              onClick={() => {
                const pool = Math.max(1, Number(stats.inteligencia ?? 1) + Number(stats.oficios ?? 0))
                const totalBonus = 1 + Math.trunc(conditionRollMod)
                const suffix = totalBonus > 0 ? `+${totalBonus}` : totalBonus < 0 ? `${totalBonus}` : ''
                quickRoll(`Testar Ofício · ${character.identity!.craftName}`, `${pool}d10${suffix}`)
              }}
            >
              Testar Ofício · {character.identity.craftName} · +1 Ofício
            </button>
          ) : null}
        </div>
      ) : null}

      {character && compendium.attributes.length > 0 ? (
        <div className="grid gap-1.5 sm:grid-cols-2">
          <select
            aria-label="Atributo do teste"
            className="input-feudal py-1 pl-2 text-xs normal-case"
            value={attrKey}
            disabled={disabled}
            onChange={(e) => {
              const next = e.target.value
              setAttrKey(next)
              if (next || abilityKey) buildPoolFormula(next, abilityKey)
            }}
          >
            <option value="">Atributo…</option>
            {compendium.attributes.map((attr) => {
              const key = attr.itemKey || attr.id
              const dots = stats[key] ?? 1
              return (
                <option key={key} value={key}>
                  {attr.name} · {dots} pts
                </option>
              )
            })}
          </select>
          <select
            aria-label="Habilidade ou ofício do teste"
            className="input-feudal py-1 pl-2 text-xs normal-case"
            value={abilityKey}
            disabled={disabled}
            onChange={(e) => {
              const next = e.target.value
              setAbilityKey(next)
              if (attrKey || next) buildPoolFormula(attrKey, next)
            }}
          >
            <option value="">Habilidade ou Ofício…</option>
            {craftSpecs.length > 0
              ? craftSpecs.map((spec) => (
                  <option key={`craft-${spec.craftKey}`} value={`__craft__:${spec.craftKey}`}>
                    Ofício: {spec.craftName} · +1 Ofício
                  </option>
                ))
              : character.identity?.craftName
                ? (
                  <option value="__craft__">
                    Ofício: {character.identity.craftName} · {stats.oficio_principal ?? stats.oficios ?? 1} pts · +1 Ofício
                  </option>
                  )
                : null}
            {baseAbilities.map((ab) => {
              const key = ab.itemKey || ab.id
              const dots = stats[key] ?? 0
              const cBonus = craftBonuses[key] ?? craftBonuses[normalizeCraftCompetenceKey(key)]
              return (
                <option key={key} value={key}>
                  {ab.name} · {dots} pts{cBonus ? ' · +1 Ofício' : ''}
                </option>
              )
            })}
          </select>
        </div>
      ) : null}
      <form
        className="inline-form-row"
        onSubmit={(event) => {
          event.preventDefault()
          if (disabled || rolling) return
          setRolling(true)
          void api
            .rollAtSession(sessionId, { formula, characterName })
            .then((row) => {
              push(`${row.formula} = ${row.total}`, 'success')
              onRolled()
            })
            .catch((error: Error) => push(error.message, 'error'))
            .finally(() => setRolling(false))
        }}
      >
        <label className="flex min-w-0 flex-1 items-center gap-2 text-xs uppercase text-on-surface-variant">
          <span className="shrink-0">Fórmula</span>
          <input
            className="input-feudal min-w-[6rem] flex-1 py-1.5 text-xs normal-case"
            value={formula}
            disabled={disabled}
            onChange={(event) => setFormula(event.target.value)}
          />
        </label>
        <button
          type="submit"
          className="btn-secondary shrink-0 whitespace-nowrap text-xs"
          disabled={disabled || rolling}
        >
          Rolar
        </button>
      </form>
      <ul className="space-y-1 text-xs text-on-surface-variant">
        {rolls.slice(-5).reverse().map((row) => (
          <li key={row.id}>
            {row.characterName}: {row.formula} = {row.secret ? 'secreta' : row.total}
          </li>
        ))}
      </ul>
    </div>
  )
}

function SessionPanel({
  title,
  icon,
  children,
  className = '',
}: {
  title: string
  icon: string
  children: React.ReactNode
  className?: string
}) {
  return (
    <section className={`mesa-panel flex flex-col p-4 sm:p-5 ${className}`}>
      <div className="mb-3 flex items-center gap-2">
        <span className="material-symbols-outlined text-secondary" aria-hidden="true">{icon}</span>
        <h2 className="font-label-sm text-[0.65rem] tracking-wider text-secondary uppercase">{title}</h2>
      </div>
      {children}
    </section>
  )
}

function SessionChip({ icon, children }: { icon: string; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-outline-variant/40 px-2.5 py-1 text-xs">
      <span className="material-symbols-outlined text-sm text-secondary" aria-hidden="true">{icon}</span>
      {children}
    </span>
  )
}
