import { useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAccessibleDialog } from '../../hooks/useAccessibleDialog'
import { MAX_CHARACTER_LEVEL, xpRequiredToAdvance } from '../../lib/characterProgression'
import { formatSpeciesDisplay } from '../../lib/characterSheetKind'
import {
  LORE_FULL_LIMIT,
  LORE_SUMMARY_LIMIT,
  MAX_LORE_CHARS,
  MAX_LORE_LINES,
  MAX_LORE_SUMMARY_CHARS,
  MAX_LORE_SUMMARY_LINES,
  countVisualLines,
  enforceLineAndCharLimit,
  exceedsLineOrCharLimit,
} from '../../lib/loreLimits'
import { adminQueryKeys, playerQueryKeys } from '../../lib/queryKeys'
import {
  CRAFT_DISCOUNT_BASE_PERCENT,
  CRAFT_DISCOUNT_ELIGIBLE_FAMILIES,
  CRAFT_DISCOUNT_MAX_PERCENT,
  NPC_AFFINITY_LABELS,
  OFFICIAL_APTITUDE_LABELS,
  OFFICIAL_ATTRIBUTE_KEYS,
  OFFICIAL_ATTRIBUTE_LABELS,
  SPECIALTY_MASTERY_TIERS,
  computeEffectiveCraftDiscountPercent,
  resolveCanonicalCraftFamily,
} from '../../lib/rpgRulesEngine'
import { api } from '../../services/api'
import type { CharacterInventoryItem } from '../../types/profile'
import { useToast } from '../ui/useToast'

const approvalLabel: Record<string, string> = {
  draft: 'Rascunho',
  submitted: 'Aguardando',
  changes: 'Ajustes pedidos',
  approved: 'Aprovada',
}

const VIRTUE_ITEMS = [
  { key: 'consciencia', label: 'Consciência / Convicção' },
  { key: 'autocontrole', label: 'Autocontrole / Instinto' },
  { key: 'coragem', label: 'Coragem' },
  { key: 'nobreza', label: 'Nobreza (Feérico)' },
  { key: 'esperteza', label: 'Esperteza (Feérico)' },
] as const

const BACKGROUND_ITEMS = [
  { key: 'recursos', label: 'Recursos' },
  { key: 'refugio', label: 'Refúgio' },
  { key: 'dominio', label: 'Domínio' },
  { key: 'aliados', label: 'Aliados' },
  { key: 'contatos', label: 'Contatos' },
  { key: 'influencia', label: 'Influência' },
  { key: 'reputacao', label: 'Reputação' },
  { key: 'mentor', label: 'Mentor' },
  { key: 'criados', label: 'Séquito' },
] as const

type ReviewRow = Awaited<ReturnType<typeof api.adminListCharacterReviews>>[number]

function simulateXpGain(level: number, currentXp: number, gain: number) {
  let lv = Math.max(0, Math.min(MAX_CHARACTER_LEVEL, Math.floor(level)))
  let cur = Math.max(0, Math.floor(currentXp)) + Math.max(0, Math.floor(gain))
  let toNext = lv >= MAX_CHARACTER_LEVEL ? 0 : xpRequiredToAdvance(lv)
  while (lv < MAX_CHARACTER_LEVEL && toNext > 0 && cur >= toNext) {
    cur -= toNext
    lv += 1
    toNext = lv >= MAX_CHARACTER_LEVEL ? 0 : xpRequiredToAdvance(lv)
  }
  if (lv >= MAX_CHARACTER_LEVEL) {
    cur = 0
    toNext = 0
  }
  return { level: lv, current: cur, toNext }
}

type CoinAdjustmentDraft = {
  id: string
  coin: 'gold' | 'silver' | 'copper'
  action: 'credit' | 'debit'
  amount: number
  reason: string
}

type InvAddDraft = {
  id: string
  name: string
  category: CharacterInventoryItem['category']
  rarity: CharacterInventoryItem['rarity']
  quantity: number
  weightKg: number
  durabilityMax?: number
  equipped: boolean
  statsLabel: string
}

type SkillAddDraft = {
  id: string
  name: string
  die: string
  attribute: string
  attributeMod: number
  howItWorks: string
  resourceName: string
  maxCharges: number
  currentCharges: number
}

type FavorAddDraft = {
  id: string
  churchName: string
  objective: string
  difficulty: string
}

type CraftEvoDraft = {
  craftKey: string
  craftName: string
  currentLevel: number
  targetLevel: number
  knowledgeDelta: number
  unlockRecipeName: string
  mentorName: string
}

type ConditionDraft = {
  id: string
  action: 'add' | 'remove'
  name: string
  conditionId?: string
  effectText: string
  remainingTurns: string
}

function MasterSheetUpdateModal({
  row,
  onClose,
}: {
  row: ReviewRow
  onClose: () => void
}) {
  const { push } = useToast()
  const queryClient = useQueryClient()
  const dialogRef = useRef<HTMLDivElement | null>(null)

  const initialStats = useMemo(() => row.balanceStats ?? {}, [row.balanceStats])
  const [xpGain, setXpGain] = useState('')
  const [directLevel, setDirectLevel] = useState<string>(String(row.level))
  const [attrDraft, setAttrDraft] = useState<Record<string, number>>(() => {
    const map: Record<string, number> = {}
    for (const k of OFFICIAL_ATTRIBUTE_KEYS) {
      map[k] = Math.max(0, Math.min(6, Math.floor(initialStats[k] ?? 0)))
    }
    return map
  })

  const [showExtraStats, setShowExtraStats] = useState(false)
  const [humanityDraft, setHumanityDraft] = useState<number>(
    Math.max(0, Math.min(10, Math.floor(initialStats.humanidade ?? 0))),
  )
  const [virtuesDraft, setVirtuesDraft] = useState<Record<string, number>>(() => {
    const map: Record<string, number> = {}
    for (const v of VIRTUE_ITEMS) {
      map[v.key] = Math.max(0, Math.min(5, Math.floor(initialStats[v.key] ?? 0)))
    }
    return map
  })
  const [bgDraft, setBgDraft] = useState<Record<string, number>>(() => {
    const map: Record<string, number> = {}
    for (const b of BACKGROUND_ITEMS) {
      map[b.key] = Math.max(0, Math.min(5, Math.floor(initialStats[b.key] ?? 0)))
    }
    return map
  })
  const [aptDraft, setAptDraft] = useState<Record<string, number>>(() => {
    const map: Record<string, number> = {}
    for (const k of Object.keys(OFFICIAL_APTITUDE_LABELS)) {
      map[k] = Math.max(0, Math.min(5, Math.floor(initialStats[k] ?? 0)))
    }
    return map
  })

  const [craftEvos, setCraftEvos] = useState<CraftEvoDraft[]>(() => {
    const specs = row.craftSpecializations ?? []
    if (specs.length > 0) {
      return specs.map((s) => {
        const curLv = Math.max(0, Math.min(5, Math.floor(s.specialtyLevel ?? 0)))
        return {
          craftKey: s.craftKey,
          craftName: s.craftName,
          currentLevel: curLv,
          targetLevel: curLv,
          knowledgeDelta: 0,
          unlockRecipeName: '',
          mentorName: '',
        }
      })
    }
    if (row.craftName) {
      return [
        {
          craftKey: row.craftName,
          craftName: row.craftName,
          currentLevel: 0,
          targetLevel: 0,
          knowledgeDelta: 0,
          unlockRecipeName: '',
          mentorName: '',
        },
      ]
    }
    return []
  })

  const [invAdditions, setInvAdditions] = useState<InvAddDraft[]>([])
  const [newItemName, setNewItemName] = useState('')
  const [newItemCategory, setNewItemCategory] = useState<CharacterInventoryItem['category']>('other')
  const [newItemRarity, setNewItemRarity] = useState<CharacterInventoryItem['rarity']>('comum')
  const [newItemQty, setNewItemQty] = useState(1)
  const [newItemWeightKg, setNewItemWeightKg] = useState('0.5')
  const [newItemDurability, setNewItemDurability] = useState('')
  const [newItemEquipped, setNewItemEquipped] = useState(false)
  const [newItemStats, setNewItemStats] = useState('')
  const [invRemovals, setInvRemovals] = useState<Record<string, number>>({})
  const [invEquippedEdits, setInvEquippedEdits] = useState<Record<string, boolean>>({})

  const [specialtiesDraft, setSpecialtiesDraft] = useState<Record<string, string[]>>(() => {
    const out: Record<string, string[]> = {}
    for (const [k, list] of Object.entries(row.specialties ?? row.identity?.specialties ?? {})) {
      out[k] = [...list]
    }
    return out
  })
  const [newSpecApt, setNewSpecApt] = useState<string>(Object.keys(OFFICIAL_APTITUDE_LABELS)[0] ?? 'esportes')
  const [newSpecName, setNewSpecName] = useState('')

  const [showSkillsSubclasses, setShowSkillsSubclasses] = useState(false)
  const [subclassDraft, setSubclassDraft] = useState(row.subclass ?? '')
  const [secondarySubclassDraft, setSecondarySubclassDraft] = useState(row.secondarySubclass ?? '')
  const [skillAdditions, setSkillAdditions] = useState<SkillAddDraft[]>([])
  const [newSkillName, setNewSkillName] = useState('')
  const [newSkillDie, setNewSkillDie] = useState('1d6')
  const [newSkillAttr, setNewSkillAttr] = useState('Destreza')
  const [newSkillMod, setNewSkillMod] = useState(0)
  const [newSkillResource, setNewSkillResource] = useState('')
  const [newSkillMaxCharges, setNewSkillMaxCharges] = useState(0)
  const [newSkillEffect, setNewSkillEffect] = useState('')
  const [skillChargeEdits, setSkillChargeEdits] = useState<Record<string, { current: number; max: number }>>({})
  const [skillRemovals, setSkillRemovals] = useState<string[]>([])

  const [coinAdjs, setCoinAdjs] = useState<CoinAdjustmentDraft[]>([])
  const [showVitals, setShowVitals] = useState(false)
  const [hpCurrent, setHpCurrent] = useState<string>(row.hp ? String(row.hp.current) : '')
  const [hpMax, setHpMax] = useState<string>(row.hp ? String(row.hp.max) : '')
  const [caValue, setCaValue] = useState<string>(row.vitals?.caValue != null ? String(row.vitals.caValue) : '')
  const [willCurrent, setWillCurrent] = useState<string>(row.will ? String(row.will.current) : '')
  const [willMax, setWillMax] = useState<string>(row.will ? String(row.will.max) : '')
  const [bloodCurrent, setBloodCurrent] = useState<string>(row.blood ? String(row.blood.current) : '')
  const [bloodMax, setBloodMax] = useState<string>(row.blood ? String(row.blood.max) : '')
  const [manaCurrent, setManaCurrent] = useState<string>(row.mana ? String(row.mana.current) : '')
  const [manaMax, setManaMax] = useState<string>(row.mana ? String(row.mana.max) : '')
  const [dreamCurrent, setDreamCurrent] = useState<string>(
    row.dreamEssence ? String(row.dreamEssence.current) : '',
  )
  const [dreamMax, setDreamMax] = useState<string>(row.dreamEssence ? String(row.dreamEssence.max) : '')
  const [conditionsDraft, setConditionsDraft] = useState<ConditionDraft[]>([])
  const [newCondName, setNewCondName] = useState('')
  const [newCondEffect, setNewCondEffect] = useState('')
  const [newCondTurns, setNewCondTurns] = useState('')

  const [showIdentityFavors, setShowIdentityFavors] = useState(false)
  const [faithDraft, setFaithDraft] = useState(row.identity?.faith ?? '')
  const [socialRankDraft, setSocialRankDraft] = useState(row.identity?.socialRank ?? '')
  const [houseDraft, setHouseDraft] = useState(row.identity?.house ?? '')
  const [sireDraft, setSireDraft] = useState(row.identity?.sire ?? '')
  const [residenceDraft, setResidenceDraft] = useState(row.identity?.residence ?? '')
  const [ambitionDraft, setAmbitionDraft] = useState(row.identity?.ambition ?? '')
  const [weaknessDraft, setWeaknessDraft] = useState(row.identity?.secretWeakness ?? '')
  const [sireRelationDraft, setSireRelationDraft] = useState(row.identity?.sireRelation ?? '')
  const [loreSummaryDraft, setLoreSummaryDraft] = useState(() =>
    enforceLineAndCharLimit(row.identity?.loreSummary ?? '', LORE_SUMMARY_LIMIT),
  )
  const [loreDraft, setLoreDraft] = useState(row.identity?.lore ?? '')
  const [traitTiersDraft, setTraitTiersDraft] = useState<number[]>(() => [
    ...(row.unlockedSpeciesTraitTiers ?? []),
  ])
  const [favorAdditions, setFavorAdditions] = useState<FavorAddDraft[]>([])
  const [newFavorChurch, setNewFavorChurch] = useState('')
  const [newFavorObjective, setNewFavorObjective] = useState('')
  const [newFavorDiff, setNewFavorDiff] = useState('Média')
  const [favorStatusEdits, setFavorStatusEdits] = useState<Record<string, 'open' | 'settled'>>({})
  const [favorRemovals, setFavorRemovals] = useState<string[]>([])

  const [discountGrantsDraft, setDiscountGrantsDraft] = useState<
    Array<{
      id?: string
      family: string
      npcName: string
      missionTitle: string
      basePercent: number
      npcAffinity: number
    }>
  >(() =>
    (row.identity?.craftDiscountGrants ?? []).map((g) => ({
      id: g.id,
      family: g.family,
      npcName: g.npcName,
      missionTitle: g.missionTitle,
      basePercent: g.basePercent,
      npcAffinity: g.npcAffinity,
    })),
  )
  const [discountGrantRemovals, setDiscountGrantRemovals] = useState<string[]>([])
  const [newGrantFamily, setNewGrantFamily] = useState<string>(() => {
    const firstEligible = (row.craftSpecializations ?? []).find((s) =>
      CRAFT_DISCOUNT_ELIGIBLE_FAMILIES.includes(
        (resolveCanonicalCraftFamily(s.oficioOrigemId) ?? s.oficioOrigemId) as (typeof CRAFT_DISCOUNT_ELIGIBLE_FAMILIES)[number],
      ),
    )
    return (
      (firstEligible ? resolveCanonicalCraftFamily(firstEligible.oficioOrigemId) : null) ??
      CRAFT_DISCOUNT_ELIGIBLE_FAMILIES[0]
    )
  })
  const [newGrantNpc, setNewGrantNpc] = useState('')
  const [newGrantMission, setNewGrantMission] = useState('')
  const [newGrantBase, setNewGrantBase] = useState(CRAFT_DISCOUNT_BASE_PERCENT)
  const [newGrantAffinity, setNewGrantAffinity] = useState(0)

  const [note, setNote] = useState('')

  const parsedXp = Math.max(0, Math.floor(Number(xpGain) || 0))
  const currentXp = row.xp?.current ?? 0
  const xpPreview = useMemo(
    () => simulateXpGain(row.level, currentXp, parsedXp),
    [row.level, currentXp, parsedXp],
  )

  const playerRef = row.playerId || row.email || ''
  const origLoreTrimmed = (row.identity?.lore ?? '').trim()
  const loreChanged = loreDraft.trim() !== origLoreTrimmed
  const loreOverLimit = exceedsLineOrCharLimit(loreDraft, LORE_FULL_LIMIT)
  const cannotSaveOverLimitLore = loreChanged && loreOverLimit
  const summaryLines = countVisualLines(loreSummaryDraft, LORE_SUMMARY_LIMIT.charsPerLine)
  const loreLines = countVisualLines(loreDraft, LORE_FULL_LIMIT.charsPerLine)

  const applyMutation = useMutation({
    mutationFn: () => {
      const payload: Parameters<typeof api.adminApplySheetUpdate>[2] = {
        expectedRevision: row.sheetRevision,
        operationId: crypto.randomUUID(),
      }

      if (parsedXp > 0) {
        payload.xpGain = parsedXp
      } else {
        const rawLv = Number(directLevel)
        const parsedDirectLv =
          directLevel.trim() !== '' && Number.isFinite(rawLv)
            ? Math.max(0, Math.min(MAX_CHARACTER_LEVEL, Math.floor(rawLv)))
            : row.level
        if (parsedDirectLv !== row.level) payload.level = parsedDirectLv
      }

      if (subclassDraft.trim() !== (row.subclass ?? '')) {
        payload.subclass = subclassDraft.trim() || null
      }
      if (secondarySubclassDraft.trim() !== (row.secondarySubclass ?? '')) {
        payload.secondarySubclass = secondarySubclassDraft.trim() || null
      }

      const changedAttrs: Record<string, number> = {}
      for (const k of OFFICIAL_ATTRIBUTE_KEYS) {
        const prev = Math.max(0, Math.min(6, Math.floor(initialStats[k] ?? 0)))
        if (attrDraft[k] !== prev) changedAttrs[k] = attrDraft[k]!
      }
      if (Object.keys(changedAttrs).length > 0) payload.attributes = changedAttrs

      const changedApts: Record<string, number> = {}
      for (const k of Object.keys(OFFICIAL_APTITUDE_LABELS)) {
        const prev = Math.max(0, Math.min(5, Math.floor(initialStats[k] ?? 0)))
        if (aptDraft[k] !== prev) changedApts[k] = aptDraft[k]!
      }
      if (Object.keys(changedApts).length > 0) payload.aptitudes = changedApts

      const origSpecs = row.specialties ?? row.identity?.specialties ?? {}
      const changedSpecs: Record<string, string[]> = {}
      const allSpecKeys = new Set([...Object.keys(origSpecs), ...Object.keys(specialtiesDraft)])
      for (const k of allSpecKeys) {
        const before = (origSpecs[k] ?? []).join('|')
        const after = (specialtiesDraft[k] ?? []).join('|')
        if (before !== after) changedSpecs[k] = specialtiesDraft[k] ?? []
      }
      if (Object.keys(changedSpecs).length > 0) payload.specialties = changedSpecs

      const changedVirtues: Record<string, number> = {}
      for (const v of VIRTUE_ITEMS) {
        const prev = Math.max(0, Math.min(5, Math.floor(initialStats[v.key] ?? 0)))
        if (virtuesDraft[v.key] !== prev) changedVirtues[v.key] = virtuesDraft[v.key]!
      }
      if (Object.keys(changedVirtues).length > 0) payload.virtues = changedVirtues

      const prevHum = Math.max(0, Math.min(10, Math.floor(initialStats.humanidade ?? 0)))
      if (humanityDraft !== prevHum) payload.humanity = humanityDraft

      const changedBgs: Record<string, number> = {}
      for (const b of BACKGROUND_ITEMS) {
        const prev = Math.max(0, Math.min(5, Math.floor(initialStats[b.key] ?? 0)))
        if (bgDraft[b.key] !== prev) changedBgs[b.key] = bgDraft[b.key]!
      }
      if (Object.keys(changedBgs).length > 0) payload.backgrounds = changedBgs

      const activeEvos = craftEvos
        .filter(
          (e) =>
            e.targetLevel > e.currentLevel ||
            e.knowledgeDelta > 0 ||
            e.unlockRecipeName.trim().length > 0,
        )
        .map((e) => ({
          craftKey: e.craftKey,
          craftName: e.craftName,
          ...(e.targetLevel > e.currentLevel ? { targetLevel: e.targetLevel } : {}),
          ...(e.knowledgeDelta > 0 ? { knowledgeDelta: e.knowledgeDelta } : {}),
          ...(e.unlockRecipeName.trim()
            ? {
                unlockRecipeKey: e.unlockRecipeName.trim(),
                unlockRecipeName: e.unlockRecipeName.trim(),
              }
            : {}),
          ...(e.mentorName.trim() ? { mentorName: e.mentorName.trim() } : {}),
        }))
      if (activeEvos.length > 0) payload.craftEvolutions = activeEvos

      if (skillAdditions.length > 0) {
        payload.skillAdditions = skillAdditions.map((s) => ({
          name: s.name,
          die: s.die,
          attribute: s.attribute,
          attributeMod: s.attributeMod,
          howItWorks: s.howItWorks,
          ...(s.resourceName.trim() ? { resourceName: s.resourceName.trim() } : {}),
          ...(s.maxCharges > 0 ? { maxCharges: s.maxCharges, currentCharges: s.currentCharges } : {}),
          origin: 'gm' as const,
        }))
      }
      const origSkillMap = new Map((row.createdSkills ?? []).map((sk) => [sk.id, sk]))
      const skillRemovalSet = new Set(skillRemovals)
      const changedSkillCharges = Object.entries(skillChargeEdits)
        .filter(([id, vals]) => {
          if (skillRemovalSet.has(id)) return false
          const orig = origSkillMap.get(id)
          if (!orig) return false
          return vals.current !== (orig.currentCharges ?? 0) || vals.max !== (orig.maxCharges ?? 0)
        })
        .map(([id, vals]) => ({
          id,
          currentCharges: vals.current,
          maxCharges: vals.max,
        }))
      if (changedSkillCharges.length > 0) payload.skillUpdates = changedSkillCharges
      if (skillRemovals.length > 0) payload.skillRemovals = skillRemovals

      if (invAdditions.length > 0) {
        payload.inventoryAdditions = invAdditions.map((it) => ({
          name: it.name,
          category: it.category,
          rarity: it.rarity,
          quantity: it.quantity,
          weightKg: it.weightKg,
          equipped: it.equipped,
          ...(it.durabilityMax ? { durabilityMax: it.durabilityMax, durabilityCurrent: it.durabilityMax } : {}),
          ...(it.statsLabel.trim() ? { statsLabel: it.statsLabel.trim() } : {}),
        }))
      }

      const origInvMap = new Map((row.inventory ?? []).map((it) => [it.id, it]))
      const invUpds = Object.entries(invEquippedEdits)
        .filter(([itemId, equipped]) => {
          const orig = origInvMap.get(itemId)
          if (!orig) return false
          const removedQty = invRemovals[itemId] ?? 0
          if (removedQty >= Math.max(1, orig.quantity ?? 1)) return false
          return equipped !== Boolean(orig.equipped)
        })
        .map(([itemId, equipped]) => ({
          itemId,
          equipped,
        }))
      if (invUpds.length > 0) payload.inventoryUpdates = invUpds

      const removals = Object.entries(invRemovals)
        .filter(([, qty]) => qty > 0)
        .map(([itemId, quantity]) => ({ itemId, quantity }))
      if (removals.length > 0) payload.inventoryRemovals = removals

      const validCoins = coinAdjs.filter((c) => c.amount > 0)
      if (validCoins.length > 0) {
        payload.currencyAdjustments = validCoins.map((c) => ({
          coin: c.coin,
          action: c.action,
          amount: Math.floor(c.amount),
          ...(c.reason.trim() ? { reason: c.reason.trim() } : {}),
        }))
      }

      const vitalsPatch: NonNullable<typeof payload.vitals> = {}
      if (row.hp && hpCurrent !== '' && Number(hpCurrent) !== row.hp.current) {
        vitalsPatch.hpCurrent = Math.max(0, Math.floor(Number(hpCurrent)))
      }
      if (row.hp && hpMax !== '' && Number(hpMax) !== row.hp.max) {
        vitalsPatch.hpMax = Math.max(1, Math.floor(Number(hpMax)))
      }
      if (caValue !== '' && Number(caValue) !== (row.vitals?.caValue ?? null)) {
        vitalsPatch.caValue = Math.max(0, Math.min(99, Math.floor(Number(caValue))))
      }
      if (willCurrent !== '' && Number(willCurrent) !== (row.will?.current ?? null)) {
        vitalsPatch.willCurrent = Math.max(0, Math.floor(Number(willCurrent)))
      }
      if (willMax !== '' && Number(willMax) !== (row.will?.max ?? null)) {
        vitalsPatch.willMax = Math.max(1, Math.floor(Number(willMax)))
      }
      if (bloodCurrent !== '' && Number(bloodCurrent) !== (row.blood?.current ?? null)) {
        vitalsPatch.bloodCurrent = Math.max(0, Math.floor(Number(bloodCurrent)))
      }
      if (bloodMax !== '' && Number(bloodMax) !== (row.blood?.max ?? null)) {
        vitalsPatch.bloodMax = Math.max(0, Math.floor(Number(bloodMax)))
      }
      if (manaCurrent !== '' && Number(manaCurrent) !== (row.mana?.current ?? null)) {
        vitalsPatch.manaCurrent = Math.max(0, Math.floor(Number(manaCurrent)))
      }
      if (manaMax !== '' && Number(manaMax) !== (row.mana?.max ?? null)) {
        vitalsPatch.manaMax = Math.max(0, Math.floor(Number(manaMax)))
      }
      if (dreamCurrent !== '' && Number(dreamCurrent) !== (row.dreamEssence?.current ?? null)) {
        vitalsPatch.dreamEssenceCurrent = Math.max(0, Math.floor(Number(dreamCurrent)))
      }
      if (dreamMax !== '' && Number(dreamMax) !== (row.dreamEssence?.max ?? null)) {
        vitalsPatch.dreamEssenceMax = Math.max(0, Math.floor(Number(dreamMax)))
      }
      if (Object.keys(vitalsPatch).length > 0) payload.vitals = vitalsPatch

      const idPatch: NonNullable<typeof payload.identityUpdates> = {}
      const origId = row.identity ?? null
      if (faithDraft.trim() !== (origId?.faith ?? '')) idPatch.faith = faithDraft.trim() || null
      if (socialRankDraft.trim() !== (origId?.socialRank ?? '')) idPatch.socialRank = socialRankDraft.trim() || null
      if (houseDraft.trim() !== (origId?.house ?? '')) idPatch.house = houseDraft.trim() || null
      if (sireDraft.trim() !== (origId?.sire ?? '')) idPatch.sire = sireDraft.trim() || null
      if (residenceDraft.trim() !== (origId?.residence ?? '')) idPatch.residence = residenceDraft.trim() || null
      if (ambitionDraft.trim() !== (origId?.ambition ?? '')) idPatch.ambition = ambitionDraft.trim() || null
      if (weaknessDraft.trim() !== (origId?.secretWeakness ?? '')) idPatch.secretWeakness = weaknessDraft.trim() || null
      if (sireRelationDraft.trim() !== (origId?.sireRelation ?? '')) idPatch.sireRelation = sireRelationDraft.trim() || null
      if (loreSummaryDraft.trim() !== (origId?.loreSummary ?? '').trim()) {
        idPatch.loreSummary = loreSummaryDraft.trim() || null
      }
      if (loreChanged && (!loreOverLimit || loreDraft.trim() === '')) {
        idPatch.lore = loreDraft.trim() || null
      }
      if (Object.keys(idPatch).length > 0) payload.identityUpdates = idPatch

      const origTiers = [...(row.unlockedSpeciesTraitTiers ?? [])].sort((a, b) => a - b).join(',')
      const nextTiers = [...traitTiersDraft].sort((a, b) => a - b).join(',')
      if (origTiers !== nextTiers) payload.unlockedSpeciesTraitTiers = [...traitTiersDraft].sort((a, b) => a - b)

      if (favorAdditions.length > 0) {
        payload.favorAdditions = favorAdditions.map((f) => ({
          churchName: f.churchName,
          objective: f.objective,
          difficulty: f.difficulty,
        }))
      }
      const origFavorMap = new Map((row.churchFavors ?? []).map((fv) => [fv.id, fv]))
      const favorRemovalSet = new Set(favorRemovals)
      const fUpds = Object.entries(favorStatusEdits)
        .filter(([id, status]) => {
          if (favorRemovalSet.has(id)) return false
          const orig = origFavorMap.get(id)
          return Boolean(orig) && status !== orig!.status
        })
        .map(([id, status]) => ({ id, status }))
      if (fUpds.length > 0) payload.favorUpdates = fUpds
      if (favorRemovals.length > 0) payload.favorRemovals = favorRemovals

      const origGrantMap = new Map((row.identity?.craftDiscountGrants ?? []).map((g) => [g.id, g]))
      const grantRmSet = new Set(discountGrantRemovals)
      const changedOrAddedGrants = discountGrantsDraft.filter((g) => {
        if (g.id && grantRmSet.has(g.id)) return false
        if (!g.id) return true
        const orig = origGrantMap.get(g.id)
        if (!orig) return true
        return (
          orig.family !== g.family ||
          orig.npcName !== g.npcName ||
          orig.missionTitle !== g.missionTitle ||
          orig.basePercent !== g.basePercent ||
          orig.npcAffinity !== g.npcAffinity
        )
      })
      if (changedOrAddedGrants.length > 0) payload.craftDiscountGrants = changedOrAddedGrants
      if (discountGrantRemovals.length > 0) payload.craftDiscountGrantRemovals = discountGrantRemovals

      if (conditionsDraft.length > 0) {
        payload.conditions = conditionsDraft.map((c) => ({
          action: c.action,
          name: c.name,
          ...(c.conditionId ? { conditionId: c.conditionId } : {}),
          ...(c.effectText.trim() ? { effectText: c.effectText.trim() } : {}),
          ...(c.remainingTurns.trim() && Number(c.remainingTurns) > 0
            ? { remainingTurns: Math.floor(Number(c.remainingTurns)) }
            : {}),
        }))
      }

      if (note.trim()) payload.note = note.trim()

      return api.adminApplySheetUpdate(playerRef, row.characterId, payload)
    },
    onSuccess: async (res) => {
      await queryClient.invalidateQueries({ queryKey: ['admin-character-reviews'] })
      void queryClient.invalidateQueries({ queryKey: adminQueryKeys.playerCharacters })
      void queryClient.invalidateQueries({ queryKey: playerQueryKeys.profile })
      void queryClient.invalidateQueries({ queryKey: playerQueryKeys.dashboard })
      const msg =
        res.summary.length > 0
          ? `Ficha atualizada: ${res.summary.slice(0, 3).join(' · ')}`
          : `Ficha de ${row.name} atualizada e aprovada.`
      push(msg, 'success')
      onClose()
    },
    onError: (err: Error) => {
      push(err.message || 'Não foi possível aplicar a atualização na ficha.', 'error')
    },
  })
  useAccessibleDialog(
    true,
    () => {
      if (!applyMutation.isPending) onClose()
    },
    dialogRef,
  )

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="master-sheet-update-title"
      onClick={() => !applyMutation.isPending && onClose()}
    >
      <div
        ref={dialogRef}
        className="card-surface flex max-h-[92dvh] w-full max-w-3xl flex-col gap-3 overflow-hidden p-4 sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-wrap items-start justify-between gap-2 border-b border-outline-variant/35 pb-3">
          <div>
            <h2 id="master-sheet-update-title" className="font-headline-sm text-lg text-on-surface">
              Atualizar ficha — {row.name}
            </h2>
            <p className="mt-0.5 text-xs text-on-surface-variant">
              {row.displayName} · {formatSpeciesDisplay(row.species, row.identity?.otherSpeciesType) || 'Personagem'} ·
              Nv. {row.level} · XP {row.xp?.current ?? 0} / {row.xp?.toNext ?? xpRequiredToAdvance(row.level)} ·
              Atualização parcial sem exigir sessão aberta
            </p>
            {row.pendingUpdateRequest ? (
              <p className="mt-1.5 rounded border border-secondary/40 bg-secondary/10 px-2.5 py-1.5 text-xs text-secondary">
                <strong>Pedido do jogador:</strong> {row.pendingUpdateRequest}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            className="btn-secondary text-xs"
            disabled={applyMutation.isPending}
            onClick={onClose}
          >
            Fechar
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-1 text-xs">
          {/* 1. XP e Nível */}
          <section className="rounded-lg border border-outline-variant/35 bg-bg-inset/50 p-3.5">
            <h3 className="font-label-sm text-[11px] text-secondary uppercase">Experiência (XP) e Nível</h3>
            <div className="mt-2 flex flex-wrap items-end gap-3">
              <label className="block">
                <span className="text-[11px] text-on-surface-variant">XP a conceder</span>
                <input
                  type="number"
                  min={0}
                  max={100000}
                  className="input-feudal mt-1 w-32"
                  placeholder="0"
                  value={xpGain}
                  onChange={(e) => setXpGain(e.target.value)}
                />
              </label>
              <label className="block">
                <span className="text-[11px] text-on-surface-variant">Ajuste direto de Nível (0–20)</span>
                <input
                  type="number"
                  min={0}
                  max={MAX_CHARACTER_LEVEL}
                  disabled={parsedXp > 0}
                  title={
                    parsedXp > 0
                      ? 'Zere o XP a conceder se quiser definir o nível diretamente.'
                      : 'Ajuste direto do nível presencial (0 a 20)'
                  }
                  className="input-feudal mt-1 w-24 text-center disabled:opacity-50"
                  value={parsedXp > 0 ? String(xpPreview.level) : directLevel}
                  onChange={(e) => setDirectLevel(e.target.value)}
                />
              </label>
              {parsedXp > 0 ? (
                <p className="rounded border border-secondary/40 bg-secondary/10 px-2.5 py-1.5 text-[11px] text-secondary">
                  Prévia linear (+25/nível): Nv. <strong>{xpPreview.level}</strong> ·{' '}
                  {xpPreview.current} / {xpPreview.toNext} XP
                  {xpPreview.level > row.level
                    ? ' · restaura HP/Mana/vitais ao máximo e libera recompensas de nível'
                    : ''}
                </p>
              ) : (() => {
                const rawLv = Number(directLevel)
                const nextDirect =
                  directLevel.trim() !== '' && Number.isFinite(rawLv)
                    ? Math.max(0, Math.min(MAX_CHARACTER_LEVEL, Math.floor(rawLv)))
                    : row.level
                return nextDirect > row.level ? (
                  <p className="rounded border border-secondary/40 bg-secondary/10 px-2.5 py-1.5 text-[11px] text-secondary">
                    Subida direta: Nv. {row.level} → <strong>{nextDirect}</strong> · rola HP/Mana da classe,
                    restaura vitais ao máximo e libera recompensas da tabela de nível.
                  </p>
                ) : (
                  <p className="text-[11px] text-on-surface-variant">
                    Deixe XP em 0 e Nível atual para manter inalterados.
                  </p>
                )
              })()}
            </div>
          </section>

          {/* 2. Atributos */}
          <section className="rounded-lg border border-outline-variant/35 bg-bg-inset/50 p-3.5">
            <h3 className="font-label-sm text-[11px] text-secondary uppercase">Atributos (máx. 6)</h3>
            <div className="mt-2 grid grid-cols-3 gap-2">
              {OFFICIAL_ATTRIBUTE_KEYS.map((key) => {
                const orig = Math.max(0, Math.min(6, Math.floor(initialStats[key] ?? 0)))
                const val = attrDraft[key] ?? orig
                return (
                  <label
                    key={key}
                    className={`flex items-center justify-between gap-2 rounded border px-2 py-1.5 ${
                      val !== orig ? 'border-secondary bg-secondary/10' : 'border-outline-variant/30 bg-surface'
                    }`}
                  >
                    <span className="truncate text-on-surface">{OFFICIAL_ATTRIBUTE_LABELS[key]}</span>
                    <input
                      type="number"
                      min={0}
                      max={6}
                      aria-label={`Atributo ${OFFICIAL_ATTRIBUTE_LABELS[key]}`}
                      className="input-feudal w-14 py-0.5 text-center"
                      value={val}
                      onChange={(e) =>
                        setAttrDraft((prev) => ({
                          ...prev,
                          [key]: Math.max(0, Math.min(6, Math.floor(Number(e.target.value) || 0))),
                        }))
                      }
                    />
                  </label>
                )
              })}
            </div>
          </section>

          {/* 3. Aptidões, Virtudes, Humanidade e Antecedentes (seção expansível) */}
          <section className="rounded-lg border border-outline-variant/35 bg-bg-inset/50 p-3.5">
            <button
              type="button"
              className="flex w-full items-center justify-between text-left"
              aria-expanded={showExtraStats}
              onClick={() => setShowExtraStats((v) => !v)}
            >
              <span className="font-label-sm text-[11px] text-secondary uppercase">
                Aptidões, Virtudes, Humanidade e Antecedentes
              </span>
              <span className="text-[11px] text-on-surface-variant">
                {showExtraStats ? 'Recolher ▲' : 'Expandir ▼'}
              </span>
            </button>
            {showExtraStats ? (
              <div className="mt-3 space-y-3 border-t border-outline-variant/25 pt-3">
                <div className="grid gap-2 sm:grid-cols-3">
                  <label className="flex items-center justify-between gap-2 rounded border border-outline-variant/30 bg-surface px-2 py-1.5">
                    <span>Humanidade (/10)</span>
                    <input
                      type="number"
                      min={0}
                      max={10}
                      className="input-feudal w-14 py-0.5 text-center"
                      value={humanityDraft}
                      onChange={(e) =>
                        setHumanityDraft(Math.max(0, Math.min(10, Math.floor(Number(e.target.value) || 0))))
                      }
                    />
                  </label>
                  {VIRTUE_ITEMS.map((v) => (
                    <label
                      key={v.key}
                      className="flex items-center justify-between gap-2 rounded border border-outline-variant/30 bg-surface px-2 py-1.5"
                    >
                      <span className="truncate">{v.label}</span>
                      <input
                        type="number"
                        min={0}
                        max={5}
                        className="input-feudal w-14 py-0.5 text-center"
                        value={virtuesDraft[v.key] ?? 0}
                        onChange={(e) =>
                          setVirtuesDraft((prev) => ({
                            ...prev,
                            [v.key]: Math.max(0, Math.min(5, Math.floor(Number(e.target.value) || 0))),
                          }))
                        }
                      />
                    </label>
                  ))}
                </div>

                <div>
                  <p className="mb-1.5 text-[10px] font-semibold tracking-wider text-secondary uppercase">
                    Antecedentes (/5)
                  </p>
                  <div className="grid grid-cols-3 gap-2">
                    {BACKGROUND_ITEMS.map((b) => (
                      <label
                        key={b.key}
                        className="flex items-center justify-between gap-2 rounded border border-outline-variant/30 bg-surface px-2 py-1"
                      >
                        <span className="truncate">{b.label}</span>
                        <input
                          type="number"
                          min={0}
                          max={5}
                          className="input-feudal w-14 py-0.5 text-center"
                          value={bgDraft[b.key] ?? 0}
                          onChange={(e) =>
                            setBgDraft((prev) => ({
                              ...prev,
                              [b.key]: Math.max(0, Math.min(5, Math.floor(Number(e.target.value) || 0))),
                            }))
                          }
                        />
                      </label>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="mb-1.5 text-[10px] font-semibold tracking-wider text-secondary uppercase">
                    Aptidões (/5)
                  </p>
                  <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                    {Object.entries(OFFICIAL_APTITUDE_LABELS).map(([k, label]) => (
                      <label
                        key={k}
                        className="flex items-center justify-between gap-1.5 rounded border border-outline-variant/25 bg-surface px-2 py-1"
                      >
                        <span className="truncate">{label}</span>
                        <input
                          type="number"
                          min={0}
                          max={5}
                          className="input-feudal w-12 py-0.5 text-center"
                          value={aptDraft[k] ?? 0}
                          onChange={(e) =>
                            setAptDraft((prev) => ({
                              ...prev,
                              [k]: Math.max(0, Math.min(5, Math.floor(Number(e.target.value) || 0))),
                            }))
                          }
                        />
                      </label>
                    ))}
                  </div>
                </div>

                {/* Especialidades das aptidões */}
                <div className="border-t border-outline-variant/25 pt-2.5">
                  <p className="mb-1.5 text-[10px] font-semibold tracking-wider text-secondary uppercase">
                    Especialidades das Aptidões
                  </p>
                  <div className="grid gap-2 sm:grid-cols-[1fr_1.4fr_auto]">
                    <select
                      className="input-feudal normal-case"
                      value={newSpecApt}
                      onChange={(e) => setNewSpecApt(e.target.value)}
                    >
                      {Object.entries(OFFICIAL_APTITUDE_LABELS).map(([k, label]) => (
                        <option key={k} value={k}>
                          {label}
                        </option>
                      ))}
                    </select>
                    <input
                      className="input-feudal normal-case"
                      placeholder="Nome da especialidade (ex.: Salto dos Telhados)"
                      value={newSpecName}
                      onChange={(e) => setNewSpecName(e.target.value)}
                    />
                    <button
                      type="button"
                      className="btn-secondary px-2.5 text-xs"
                      onClick={() => {
                        const clean = newSpecName.trim()
                        if (!clean) return
                        setSpecialtiesDraft((prev) => {
                          const cur = prev[newSpecApt] ?? []
                          if (cur.includes(clean)) return prev
                          return { ...prev, [newSpecApt]: [...cur, clean] }
                        })
                        setNewSpecName('')
                      }}
                    >
                      + Especialidade
                    </button>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {Object.entries(specialtiesDraft).flatMap(([aptKey, list]) =>
                      list.map((specName) => (
                        <span
                          key={`${aptKey}:${specName}`}
                          className="inline-flex items-center gap-1 rounded border border-secondary/35 bg-secondary/10 px-2 py-0.5 text-[11px] text-secondary"
                        >
                          <strong>{OFFICIAL_APTITUDE_LABELS[aptKey as keyof typeof OFFICIAL_APTITUDE_LABELS] ?? aptKey}:</strong>{' '}
                          {specName}
                          <button
                            type="button"
                            className="ml-0.5 text-primary hover:underline"
                            onClick={() =>
                              setSpecialtiesDraft((prev) => ({
                                ...prev,
                                [aptKey]: (prev[aptKey] ?? []).filter((s) => s !== specName),
                              }))
                            }
                          >
                            ×
                          </button>
                        </span>
                      )),
                    )}
                  </div>
                </div>
              </div>
            ) : null}
          </section>

          {/* 3b. Habilidades e Subclasses */}
          <section className="rounded-lg border border-outline-variant/35 bg-bg-inset/50 p-3.5">
            <button
              type="button"
              className="flex w-full items-center justify-between text-left"
              aria-expanded={showSkillsSubclasses}
              onClick={() => setShowSkillsSubclasses((v) => !v)}
            >
              <span className="font-label-sm text-[11px] text-secondary uppercase">
                Habilidades e Subclasses (opcional)
              </span>
              <span className="text-[11px] text-on-surface-variant">
                {showSkillsSubclasses ? 'Recolher ▲' : 'Expandir ▼'}
              </span>
            </button>
            {showSkillsSubclasses ? (
              <div className="mt-3 space-y-3 border-t border-outline-variant/25 pt-3">
                <div className="grid gap-2 sm:grid-cols-2">
                  <label className="block">
                    <span className="text-[10px] text-on-surface-variant">Subclasse I</span>
                    <input
                      className="input-feudal mt-0.5 w-full normal-case"
                      placeholder="Ex.: Lâmina das Sombras"
                      value={subclassDraft}
                      onChange={(e) => setSubclassDraft(e.target.value)}
                    />
                  </label>
                  <label className="block">
                    <span className="text-[10px] text-on-surface-variant">Subclasse II</span>
                    <input
                      className="input-feudal mt-0.5 w-full normal-case"
                      placeholder="Opcional (Nv. 10+)"
                      value={secondarySubclassDraft}
                      onChange={(e) => setSecondarySubclassDraft(e.target.value)}
                    />
                  </label>
                </div>

                {(row.createdSkills ?? []).length > 0 ? (
                  <div className="space-y-1.5 border-t border-outline-variant/20 pt-2">
                    <p className="text-[10px] font-semibold tracking-wider text-on-surface-variant uppercase">
                      Habilidades atuais (ajustar cargas ou remover)
                    </p>
                    {(row.createdSkills ?? []).map((sk) => {
                      const markedRm = skillRemovals.includes(sk.id)
                      const curEdit = skillChargeEdits[sk.id] ?? {
                        current: sk.currentCharges ?? 0,
                        max: sk.maxCharges ?? 0,
                      }
                      return (
                        <div
                          key={sk.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded border border-outline-variant/25 bg-surface px-2.5 py-1.5"
                        >
                          <span className={markedRm ? 'text-primary line-through' : 'text-on-surface'}>
                            <strong>{sk.name}</strong> ({sk.die} + {sk.attribute})
                          </span>
                          <div className="flex items-center gap-2">
                            <label className="flex items-center gap-1 text-[10px] text-on-surface-variant">
                              Cargas:
                              <input
                                type="number"
                                min={0}
                                max={20}
                                className="input-feudal w-12 py-0.5 text-center"
                                value={curEdit.current}
                                onChange={(e) =>
                                  setSkillChargeEdits((prev) => ({
                                    ...prev,
                                    [sk.id]: {
                                      ...curEdit,
                                      current: Math.max(0, Math.min(20, Math.floor(Number(e.target.value) || 0))),
                                    },
                                  }))
                                }
                              />
                              /
                              <input
                                type="number"
                                min={0}
                                max={20}
                                className="input-feudal w-12 py-0.5 text-center"
                                value={curEdit.max}
                                onChange={(e) =>
                                  setSkillChargeEdits((prev) => ({
                                    ...prev,
                                    [sk.id]: {
                                      ...curEdit,
                                      max: Math.max(0, Math.min(20, Math.floor(Number(e.target.value) || 0))),
                                    },
                                  }))
                                }
                              />
                            </label>
                            <button
                              type="button"
                              className="text-[11px] text-primary hover:underline"
                              onClick={() =>
                                setSkillRemovals((prev) =>
                                  markedRm ? prev.filter((id) => id !== sk.id) : [...prev, sk.id],
                                )
                              }
                            >
                              {markedRm ? 'Desfazer' : 'Remover'}
                            </button>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                ) : null}

                <div className="space-y-2 border-t border-outline-variant/20 pt-2">
                  <p className="text-[10px] font-semibold tracking-wider text-on-surface-variant uppercase">
                    Adicionar nova habilidade recebida em mesa presencial
                  </p>
                  <div className="grid gap-2 sm:grid-cols-4">
                    <input
                      className="input-feudal normal-case sm:col-span-2"
                      placeholder="Nome da habilidade"
                      value={newSkillName}
                      onChange={(e) => setNewSkillName(e.target.value)}
                    />
                    <input
                      className="input-feudal normal-case"
                      placeholder="Dado (ex.: 1d8)"
                      value={newSkillDie}
                      onChange={(e) => setNewSkillDie(e.target.value)}
                    />
                    <input
                      className="input-feudal normal-case"
                      placeholder="Atributo"
                      value={newSkillAttr}
                      onChange={(e) => setNewSkillAttr(e.target.value)}
                    />
                    <input
                      type="number"
                      className="input-feudal"
                      placeholder="Mod."
                      value={newSkillMod}
                      onChange={(e) => setNewSkillMod(Math.trunc(Number(e.target.value) || 0))}
                    />
                    <input
                      className="input-feudal normal-case"
                      placeholder="Recurso (ex.: Usos por Cena)"
                      value={newSkillResource}
                      onChange={(e) => setNewSkillResource(e.target.value)}
                    />
                    <input
                      type="number"
                      min={0}
                      max={20}
                      className="input-feudal"
                      placeholder="Máx. cargas"
                      value={newSkillMaxCharges}
                      onChange={(e) => setNewSkillMaxCharges(Math.max(0, Math.min(20, Math.floor(Number(e.target.value) || 0))))}
                    />
                    <button
                      type="button"
                      className="btn-secondary px-2 text-xs"
                      onClick={() => {
                        if (!newSkillName.trim()) return
                        setSkillAdditions((prev) => [
                          ...prev,
                          {
                            id: crypto.randomUUID(),
                            name: newSkillName.trim(),
                            die: newSkillDie.trim() || '1d6',
                            attribute: newSkillAttr.trim() || 'Destreza',
                            attributeMod: newSkillMod,
                            howItWorks: newSkillEffect.trim(),
                            resourceName: newSkillResource.trim(),
                            maxCharges: newSkillMaxCharges,
                            currentCharges: newSkillMaxCharges,
                          },
                        ])
                        setNewSkillName('')
                        setNewSkillEffect('')
                        setNewSkillResource('')
                        setNewSkillMaxCharges(0)
                      }}
                    >
                      + Habilidade
                    </button>
                  </div>
                  <input
                    className="input-feudal w-full normal-case"
                    placeholder="Efeito mecânico da habilidade"
                    value={newSkillEffect}
                    onChange={(e) => setNewSkillEffect(e.target.value)}
                  />
                  {skillAdditions.length > 0 ? (
                    <ul className="space-y-1">
                      {skillAdditions.map((s) => (
                        <li
                          key={s.id}
                          className="flex items-center justify-between rounded border border-secondary/35 bg-secondary/10 px-2.5 py-1 text-secondary"
                        >
                          <span>
                            + {s.name} ({s.die} + {s.attribute} {s.attributeMod >= 0 ? `+${s.attributeMod}` : s.attributeMod})
                          </span>
                          <button
                            type="button"
                            className="text-primary hover:underline"
                            onClick={() => setSkillAdditions((prev) => prev.filter((x) => x.id !== s.id))}
                          >
                            Remover
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              </div>
            ) : null}
          </section>

          {/* 4. Evoluções de Ofício */}
          {craftEvos.length > 0 ? (
            <section className="rounded-lg border border-outline-variant/35 bg-bg-inset/50 p-3.5">
              <h3 className="font-label-sm text-[11px] text-secondary uppercase">Evoluções de Ofício (0–5)</h3>
              <div className="mt-2 space-y-2">
                {craftEvos.map((evo, idx) => (
                  <div
                    key={evo.craftKey}
                    className="grid gap-2 rounded border border-outline-variant/25 bg-surface p-2.5 sm:grid-cols-4"
                  >
                    <div className="sm:col-span-4 flex flex-wrap items-center justify-between gap-1">
                      <strong className="text-on-surface">{evo.craftName}</strong>
                      <span className="text-[11px] text-secondary">
                        Atual: Nv. {evo.currentLevel} ({SPECIALTY_MASTERY_TIERS[evo.currentLevel]?.title})
                      </span>
                    </div>
                    <label className="block">
                      <span className="text-[10px] text-on-surface-variant">Nível alvo</span>
                      <select
                        className="input-feudal mt-0.5 normal-case"
                        value={evo.targetLevel}
                        onChange={(e) =>
                          setCraftEvos((prev) =>
                            prev.map((c, i) => (i === idx ? { ...c, targetLevel: Number(e.target.value) } : c)),
                          )
                        }
                      >
                        {SPECIALTY_MASTERY_TIERS.filter((t) => t.level >= evo.currentLevel).map((tier) => (
                          <option key={tier.level} value={tier.level}>
                            Nv. {tier.level} · {tier.title} (char Nv.{tier.minCharacterLevel}+)
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block">
                      <span className="text-[10px] text-on-surface-variant">+Pts conhecimento</span>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        className="input-feudal mt-0.5"
                        value={evo.knowledgeDelta}
                        onChange={(e) =>
                          setCraftEvos((prev) =>
                            prev.map((c, i) =>
                              i === idx
                                ? { ...c, knowledgeDelta: Math.max(0, Math.floor(Number(e.target.value) || 0)) }
                                : c,
                            ),
                          )
                        }
                      />
                    </label>
                    <label className="block">
                      <span className="text-[10px] text-on-surface-variant">Desbloquear receita</span>
                      <input
                        className="input-feudal mt-0.5 normal-case"
                        placeholder="Opcional"
                        value={evo.unlockRecipeName}
                        onChange={(e) =>
                          setCraftEvos((prev) =>
                            prev.map((c, i) => (i === idx ? { ...c, unlockRecipeName: e.target.value } : c)),
                          )
                        }
                      />
                    </label>
                    <label className="block">
                      <span className="text-[10px] text-on-surface-variant">Mentor</span>
                      <input
                        className="input-feudal mt-0.5 normal-case"
                        placeholder="Mestre (Presencial)"
                        value={evo.mentorName}
                        onChange={(e) =>
                          setCraftEvos((prev) =>
                            prev.map((c, i) => (i === idx ? { ...c, mentorName: e.target.value } : c)),
                          )
                        }
                      />
                    </label>
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          {/* 4b. Descontos Comerciais de NPC (5%–15%) */}
          <section className="rounded-lg border border-outline-variant/35 bg-bg-inset/50 p-3.5">
            <h3 className="font-label-sm text-[11px] text-secondary uppercase">
              Descontos Comerciais de Ofício via Missões de NPC (5%–15%)
            </h3>
            <p className="mt-0.5 text-[11px] text-on-surface-variant">
              Apenas as 8 famílias comerciais/artesanais elegíveis recebem desconto. Começa em 5% e escala com afinidade
              (+2%/nível) e Maestria do Ofício (+1%/nível) até o teto de 15%.
            </p>
            {discountGrantsDraft.length > 0 ? (
              <ul className="mt-2 space-y-2">
                {discountGrantsDraft.map((g, idx) => {
                  const matchingSpec = (row.craftSpecializations ?? []).find(
                    (s) => resolveCanonicalCraftFamily(s.oficioOrigemId) === resolveCanonicalCraftFamily(g.family),
                  )
                  const calc = computeEffectiveCraftDiscountPercent({
                    basePercent: g.basePercent,
                    npcAffinity: g.npcAffinity,
                    specialtyLevel: matchingSpec?.specialtyLevel ?? 0,
                  })
                  return (
                    <li
                      key={g.id ?? `new-${idx}`}
                      className="grid gap-2 rounded border border-success/35 bg-surface p-2 sm:grid-cols-[1.2fr_1fr_5rem_1fr_auto] sm:items-end"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium text-on-surface">{g.family}</p>
                        <p className="truncate text-[10px] text-on-surface-variant">
                          NPC: {g.npcName}
                          {g.missionTitle ? ` · ${g.missionTitle}` : ''}
                        </p>
                      </div>
                      <span className="text-[11px] font-semibold text-success">
                        Efetivo: −{calc.totalPercent}% (maestria +{calc.masteryBonus}%)
                      </span>
                      <label className="block">
                        <span className="text-[10px] text-on-surface-variant">Base %</span>
                        <input
                          type="number"
                          min={CRAFT_DISCOUNT_BASE_PERCENT}
                          max={CRAFT_DISCOUNT_MAX_PERCENT}
                          className="input-feudal mt-0.5 w-full py-0.5 text-xs"
                          value={g.basePercent}
                          onChange={(e) => {
                            const val = Math.max(
                              CRAFT_DISCOUNT_BASE_PERCENT,
                              Math.min(CRAFT_DISCOUNT_MAX_PERCENT, Math.floor(Number(e.target.value) || 5)),
                            )
                            setDiscountGrantsDraft((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, basePercent: val } : item)),
                            )
                          }}
                        />
                      </label>
                      <label className="block">
                        <span className="text-[10px] text-on-surface-variant">Afinidade NPC</span>
                        <select
                          className="input-feudal mt-0.5 w-full py-0.5 text-xs normal-case"
                          value={g.npcAffinity}
                          onChange={(e) => {
                            const val = Math.max(0, Math.min(3, Math.floor(Number(e.target.value) || 0)))
                            setDiscountGrantsDraft((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, npcAffinity: val } : item)),
                            )
                          }}
                        >
                          {NPC_AFFINITY_LABELS.map((lbl, affIdx) => (
                            <option key={lbl} value={affIdx}>
                              Nv. {affIdx} · {lbl}
                            </option>
                          ))}
                        </select>
                      </label>
                      <button
                        type="button"
                        className="text-xs text-primary hover:underline"
                        onClick={() => {
                          if (g.id) {
                            setDiscountGrantRemovals((prev) => (prev.includes(g.id!) ? prev : [...prev, g.id!]))
                          }
                          setDiscountGrantsDraft((prev) => prev.filter((_, i) => i !== idx))
                        }}
                      >
                        Remover
                      </button>
                    </li>
                  )
                })}
              </ul>
            ) : null}

            <div className="mt-2.5 grid gap-2 sm:grid-cols-5 sm:items-end">
              <label className="block sm:col-span-2">
                <span className="text-[10px] text-on-surface-variant">Família elegível</span>
                <select
                  className="input-feudal mt-0.5 w-full normal-case"
                  value={newGrantFamily}
                  onChange={(e) => setNewGrantFamily(e.target.value)}
                >
                  {CRAFT_DISCOUNT_ELIGIBLE_FAMILIES.map((fam) => (
                    <option key={fam} value={fam}>
                      {fam}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="text-[10px] text-on-surface-variant">NPC</span>
                <input
                  className="input-feudal mt-0.5 w-full normal-case"
                  placeholder="Ex.: Ferreiro Brenno"
                  value={newGrantNpc}
                  onChange={(e) => setNewGrantNpc(e.target.value)}
                />
              </label>
              <label className="block">
                <span className="text-[10px] text-on-surface-variant">Missão</span>
                <input
                  className="input-feudal mt-0.5 w-full normal-case"
                  placeholder="Ex.: Minério da Mina"
                  value={newGrantMission}
                  onChange={(e) => setNewGrantMission(e.target.value)}
                />
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                <label className="block">
                  <span className="text-[10px] text-on-surface-variant">Base %</span>
                  <input
                    type="number"
                    min={CRAFT_DISCOUNT_BASE_PERCENT}
                    max={CRAFT_DISCOUNT_MAX_PERCENT}
                    className="input-feudal mt-0.5 w-full"
                    value={newGrantBase}
                    onChange={(e) =>
                      setNewGrantBase(
                        Math.max(
                          CRAFT_DISCOUNT_BASE_PERCENT,
                          Math.min(CRAFT_DISCOUNT_MAX_PERCENT, Math.floor(Number(e.target.value) || 5)),
                        ),
                      )
                    }
                  />
                </label>
                <label className="block">
                  <span className="text-[10px] text-on-surface-variant">Afin.</span>
                  <select
                    className="input-feudal mt-0.5 w-full normal-case"
                    value={newGrantAffinity}
                    onChange={(e) => setNewGrantAffinity(Math.max(0, Math.min(3, Number(e.target.value) || 0)))}
                  >
                    {[0, 1, 2, 3].map((v) => (
                      <option key={v} value={v}>
                        Nv.{v}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="sm:col-span-5 flex justify-end">
                <button
                  type="button"
                  className="btn-secondary px-2.5 py-1 text-[11px]"
                  disabled={!newGrantNpc.trim()}
                  onClick={() => {
                    if (!newGrantNpc.trim()) return
                    setDiscountGrantsDraft((prev) => [
                      ...prev,
                      {
                        family: newGrantFamily,
                        npcName: newGrantNpc.trim(),
                        missionTitle: newGrantMission.trim() || 'Missão de Guilda (Presencial)',
                        basePercent: newGrantBase,
                        npcAffinity: newGrantAffinity,
                      },
                    ])
                    setNewGrantNpc('')
                    setNewGrantMission('')
                    setNewGrantBase(CRAFT_DISCOUNT_BASE_PERCENT)
                    setNewGrantAffinity(0)
                  }}
                >
                  + Liberar desconto de NPC
                </button>
              </div>
            </div>
          </section>

          {/* 5. Moedas */}
          <section className="rounded-lg border border-outline-variant/35 bg-bg-inset/50 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-label-sm text-[11px] text-secondary uppercase">Moedas (ExtratoCarteira)</h3>
                <p className="text-[11px] text-on-surface-variant">
                  Saldo atual: {row.wallet?.gold ?? 0} Ouro · {row.wallet?.silver ?? 0} Prata ·{' '}
                  {row.wallet?.copper ?? row.wallet?.bronze ?? 0} Bronze
                </p>
              </div>
              <button
                type="button"
                className="btn-secondary px-2.5 py-1 text-[11px]"
                onClick={() =>
                  setCoinAdjs((prev) => [
                    ...prev,
                    { id: crypto.randomUUID(), coin: 'silver', action: 'credit', amount: 1, reason: '' },
                  ])
                }
              >
                + Adicionar lançamento
              </button>
            </div>
            {coinAdjs.length > 0 ? (
              <div className="mt-2 space-y-2">
                {coinAdjs.map((adj) => (
                  <div key={adj.id} className="grid gap-2 sm:grid-cols-[1fr_1fr_5rem_1.5fr_auto]">
                    <select
                      className="input-feudal normal-case"
                      value={adj.action}
                      onChange={(e) =>
                        setCoinAdjs((prev) =>
                          prev.map((c) =>
                            c.id === adj.id ? { ...c, action: e.target.value as 'credit' | 'debit' } : c,
                          ),
                        )
                      }
                    >
                      <option value="credit">Creditar (+)</option>
                      <option value="debit">Debitar (−)</option>
                    </select>
                    <select
                      className="input-feudal normal-case"
                      value={adj.coin}
                      onChange={(e) =>
                        setCoinAdjs((prev) =>
                          prev.map((c) =>
                            c.id === adj.id
                              ? { ...c, coin: e.target.value as 'gold' | 'silver' | 'copper' }
                              : c,
                          ),
                        )
                      }
                    >
                      <option value="gold">Ouro</option>
                      <option value="silver">Prata</option>
                      <option value="copper">Bronze</option>
                    </select>
                    <input
                      type="number"
                      min={1}
                      className="input-feudal"
                      value={adj.amount}
                      onChange={(e) =>
                        setCoinAdjs((prev) =>
                          prev.map((c) =>
                            c.id === adj.id
                              ? { ...c, amount: Math.max(1, Math.floor(Number(e.target.value) || 1)) }
                              : c,
                          ),
                        )
                      }
                    />
                    <input
                      className="input-feudal normal-case"
                      placeholder="Motivo opcional"
                      value={adj.reason}
                      onChange={(e) =>
                        setCoinAdjs((prev) =>
                          prev.map((c) => (c.id === adj.id ? { ...c, reason: e.target.value } : c)),
                        )
                      }
                    />
                    <button
                      type="button"
                      className="btn-ghost-danger px-2 text-xs"
                      onClick={() => setCoinAdjs((prev) => prev.filter((c) => c.id !== adj.id))}
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            ) : null}
          </section>

          {/* 6. Inventário */}
          <section className="rounded-lg border border-outline-variant/35 bg-bg-inset/50 p-3.5 space-y-3">
            <h3 className="font-label-sm text-[11px] text-secondary uppercase">Inventário</h3>
            <div className="grid gap-2 sm:grid-cols-4">
              <input
                className="input-feudal normal-case sm:col-span-2"
                placeholder="Nome do item ganho"
                value={newItemName}
                onChange={(e) => setNewItemName(e.target.value)}
              />
              <select
                className="input-feudal normal-case"
                value={newItemCategory}
                onChange={(e) =>
                  setNewItemCategory(e.target.value as CharacterInventoryItem['category'])
                }
              >
                <option value="weapon">Arma</option>
                <option value="armor">Armadura</option>
                <option value="elixir">Poção / Elixir</option>
                <option value="food">Alimento</option>
                <option value="ritual">Ritual</option>
                <option value="material">Material</option>
                <option value="trinket">Relíquia / Amuleto</option>
                <option value="other">Outro</option>
              </select>
              <select
                className="input-feudal normal-case"
                value={newItemRarity}
                onChange={(e) => setNewItemRarity(e.target.value as CharacterInventoryItem['rarity'])}
              >
                <option value="comum">Comum</option>
                <option value="incomum">Incomum</option>
                <option value="raro">Raro</option>
                <option value="ancestral">Ancestral</option>
                <option value="proibido">Proibido</option>
              </select>
              <input
                type="number"
                min={1}
                className="input-feudal"
                placeholder="Qtd."
                value={newItemQty}
                onChange={(e) => setNewItemQty(Math.max(1, Math.floor(Number(e.target.value) || 1)))}
              />
              <input
                type="number"
                min={0}
                step="0.1"
                className="input-feudal"
                placeholder="Peso (kg)"
                value={newItemWeightKg}
                onChange={(e) => setNewItemWeightKg(e.target.value)}
              />
              <input
                type="number"
                min={1}
                className="input-feudal"
                placeholder="Durab. máx (opc.)"
                value={newItemDurability}
                onChange={(e) => setNewItemDurability(e.target.value)}
              />
              <input
                className="input-feudal normal-case"
                placeholder="Detalhes"
                value={newItemStats}
                onChange={(e) => setNewItemStats(e.target.value)}
              />
              <label className="flex items-center gap-1.5 text-[11px] text-on-surface-variant sm:col-span-3">
                <input
                  type="checkbox"
                  checked={newItemEquipped}
                  onChange={(e) => setNewItemEquipped(e.target.checked)}
                />
                Já equipado na ficha
              </label>
              <button
                type="button"
                className="btn-secondary px-2.5 text-xs"
                onClick={() => {
                  if (!newItemName.trim()) return
                  const parsedW = Math.max(0, Number(newItemWeightKg) || 0.5)
                  const parsedDur = newItemDurability.trim() ? Math.max(1, Math.floor(Number(newItemDurability))) : undefined
                  setInvAdditions((prev) => [
                    ...prev,
                    {
                      id: crypto.randomUUID(),
                      name: newItemName.trim(),
                      category: newItemCategory,
                      rarity: newItemRarity,
                      quantity: newItemQty,
                      weightKg: parsedW,
                      durabilityMax: parsedDur,
                      equipped: newItemEquipped,
                      statsLabel: newItemStats.trim(),
                    },
                  ])
                  setNewItemName('')
                  setNewItemQty(1)
                  setNewItemWeightKg('0.5')
                  setNewItemDurability('')
                  setNewItemEquipped(false)
                  setNewItemStats('')
                }}
              >
                + Item
              </button>
            </div>
            {invAdditions.length > 0 ? (
              <ul className="space-y-1">
                {invAdditions.map((it) => (
                  <li
                    key={it.id}
                    className="flex items-center justify-between gap-2 rounded border border-secondary/35 bg-secondary/10 px-2.5 py-1"
                  >
                    <span>
                      + {it.name} (×{it.quantity} · {it.rarity} · {it.weightKg}kg
                      {it.equipped ? ' · Equipado' : ''}
                      {it.statsLabel ? ` · ${it.statsLabel}` : ''})
                    </span>
                    <button
                      type="button"
                      className="text-primary hover:underline"
                      onClick={() => setInvAdditions((prev) => prev.filter((x) => x.id !== it.id))}
                    >
                      Remover
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}

            {(row.inventory ?? []).length > 0 ? (
              <div className="border-t border-outline-variant/25 pt-2">
                <p className="mb-1.5 text-[10px] font-semibold tracking-wider text-on-surface-variant uppercase">
                  Consumir, equipar ou remover itens atuais da bolsa
                </p>
                <div className="space-y-1">
                  {(row.inventory ?? []).map((it) => {
                    const maxQty = Math.max(1, Math.floor(it.quantity ?? 1))
                    const remQty = invRemovals[it.id] ?? 0
                    const isEq = invEquippedEdits[it.id] ?? Boolean(it.equipped)
                    return (
                      <div
                        key={it.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded border border-outline-variant/25 bg-surface px-2.5 py-1"
                      >
                        <span className="truncate">
                          {it.name} <span className="text-on-surface-variant">(qtd. {maxQty})</span>
                        </span>
                        <div className="flex items-center gap-3">
                          <label className="flex items-center gap-1 text-[11px] text-on-surface-variant">
                            <input
                              type="checkbox"
                              checked={isEq}
                              onChange={(e) =>
                                setInvEquippedEdits((prev) => ({
                                  ...prev,
                                  [it.id]: e.target.checked,
                                }))
                              }
                            />
                            Equipado
                          </label>
                          <label className="flex items-center gap-1.5 text-[11px] text-on-surface-variant">
                            Remover:
                            <input
                              type="number"
                              min={0}
                              max={maxQty}
                              className="input-feudal w-14 py-0.5 text-center"
                              value={remQty}
                              onChange={(e) =>
                                setInvRemovals((prev) => ({
                                  ...prev,
                                  [it.id]: Math.max(0, Math.min(maxQty, Math.floor(Number(e.target.value) || 0))),
                                }))
                              }
                            />
                          </label>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            ) : null}
          </section>

          {/* 7. Vitais e Condições (opcional) */}
          <section className="rounded-lg border border-outline-variant/35 bg-bg-inset/50 p-3.5">
            <button
              type="button"
              className="flex w-full items-center justify-between text-left"
              aria-expanded={showVitals}
              onClick={() => setShowVitals((v) => !v)}
            >
              <span className="font-label-sm text-[11px] text-secondary uppercase">
                Vitais e Condições (opcional)
              </span>
              <span className="text-[11px] text-on-surface-variant">
                {showVitals ? 'Recolher ▲' : 'Expandir ▼'}
              </span>
            </button>
            {showVitals ? (
              <div className="mt-3 space-y-3 border-t border-outline-variant/25 pt-3">
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {row.hp ? (
                    <>
                      <label className="block">
                        <span className="text-[10px] text-on-surface-variant">HP atual</span>
                        <input
                          type="number"
                          min={0}
                          className="input-feudal mt-0.5"
                          value={hpCurrent}
                          onChange={(e) => setHpCurrent(e.target.value)}
                        />
                      </label>
                      <label className="block">
                        <span className="text-[10px] text-on-surface-variant">HP máximo</span>
                        <input
                          type="number"
                          min={1}
                          className="input-feudal mt-0.5"
                          value={hpMax}
                          onChange={(e) => setHpMax(e.target.value)}
                        />
                      </label>
                    </>
                  ) : null}
                  <label className="block">
                    <span className="text-[10px] text-on-surface-variant">Defesa (CA base)</span>
                    <input
                      type="number"
                      min={0}
                      max={99}
                      className="input-feudal mt-0.5"
                      value={caValue}
                      onChange={(e) => setCaValue(e.target.value)}
                    />
                  </label>
                  <label className="block">
                    <span className="text-[10px] text-on-surface-variant">Vontade atual</span>
                    <input
                      type="number"
                      min={0}
                      className="input-feudal mt-0.5"
                      value={willCurrent}
                      onChange={(e) => setWillCurrent(e.target.value)}
                    />
                  </label>
                  <label className="block">
                    <span className="text-[10px] text-on-surface-variant">Vontade máxima</span>
                    <input
                      type="number"
                      min={1}
                      className="input-feudal mt-0.5"
                      value={willMax}
                      onChange={(e) => setWillMax(e.target.value)}
                    />
                  </label>
                  {row.blood ? (
                    <>
                      <label className="block">
                        <span className="text-[10px] text-on-surface-variant">Sangue atual</span>
                        <input
                          type="number"
                          min={0}
                          className="input-feudal mt-0.5"
                          value={bloodCurrent}
                          onChange={(e) => setBloodCurrent(e.target.value)}
                        />
                      </label>
                      <label className="block">
                        <span className="text-[10px] text-on-surface-variant">Sangue máximo</span>
                        <input
                          type="number"
                          min={0}
                          className="input-feudal mt-0.5"
                          value={bloodMax}
                          onChange={(e) => setBloodMax(e.target.value)}
                        />
                      </label>
                    </>
                  ) : null}
                  {row.mana ? (
                    <>
                      <label className="block">
                        <span className="text-[10px] text-on-surface-variant">Mana / Glamour atual</span>
                        <input
                          type="number"
                          min={0}
                          className="input-feudal mt-0.5"
                          value={manaCurrent}
                          onChange={(e) => setManaCurrent(e.target.value)}
                        />
                      </label>
                      <label className="block">
                        <span className="text-[10px] text-on-surface-variant">Mana / Glamour máximo</span>
                        <input
                          type="number"
                          min={0}
                          className="input-feudal mt-0.5"
                          value={manaMax}
                          onChange={(e) => setManaMax(e.target.value)}
                        />
                      </label>
                    </>
                  ) : null}
                  {row.dreamEssence ? (
                    <>
                      <label className="block">
                        <span className="text-[10px] text-on-surface-variant">Essência dos Sonhos atual</span>
                        <input
                          type="number"
                          min={0}
                          className="input-feudal mt-0.5"
                          value={dreamCurrent}
                          onChange={(e) => setDreamCurrent(e.target.value)}
                        />
                      </label>
                      <label className="block">
                        <span className="text-[10px] text-on-surface-variant">Essência dos Sonhos máx.</span>
                        <input
                          type="number"
                          min={0}
                          className="input-feudal mt-0.5"
                          value={dreamMax}
                          onChange={(e) => setDreamMax(e.target.value)}
                        />
                      </label>
                    </>
                  ) : null}
                </div>

                <div className="space-y-2 border-t border-outline-variant/20 pt-2">
                  <div className="grid gap-2 sm:grid-cols-[1.2fr_1.5fr_5rem_auto]">
                    <input
                      className="input-feudal normal-case"
                      placeholder="Nova condição (ex.: Ferido)"
                      value={newCondName}
                      onChange={(e) => setNewCondName(e.target.value)}
                    />
                    <input
                      className="input-feudal normal-case"
                      placeholder="Efeito opcional"
                      value={newCondEffect}
                      onChange={(e) => setNewCondEffect(e.target.value)}
                    />
                    <input
                      type="number"
                      min={1}
                      className="input-feudal"
                      placeholder="Turnos"
                      value={newCondTurns}
                      onChange={(e) => setNewCondTurns(e.target.value)}
                    />
                    <button
                      type="button"
                      className="btn-secondary px-2 text-xs"
                      onClick={() => {
                        if (!newCondName.trim()) return
                        setConditionsDraft((prev) => [
                          ...prev,
                          {
                            id: crypto.randomUUID(),
                            action: 'add',
                            name: newCondName.trim(),
                            effectText: newCondEffect.trim(),
                            remainingTurns: newCondTurns.trim(),
                          },
                        ])
                        setNewCondName('')
                        setNewCondEffect('')
                        setNewCondTurns('')
                      }}
                    >
                      + Condição
                    </button>
                  </div>
                  {(row.effects ?? []).length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {(row.effects ?? []).map((ef) => {
                        const markedRemove = conditionsDraft.some(
                          (c) => c.action === 'remove' && (c.conditionId === ef.id || c.name === ef.name),
                        )
                        return (
                          <button
                            key={ef.id}
                            type="button"
                            className={`rounded border px-2 py-0.5 text-[11px] ${
                              markedRemove
                                ? 'border-primary bg-primary/20 text-primary line-through'
                                : 'border-outline-variant/40 bg-surface text-on-surface'
                            }`}
                            onClick={() => {
                              if (markedRemove) {
                                setConditionsDraft((prev) =>
                                  prev.filter((c) => !(c.action === 'remove' && c.conditionId === ef.id)),
                                )
                              } else {
                                setConditionsDraft((prev) => [
                                  ...prev,
                                  {
                                    id: crypto.randomUUID(),
                                    action: 'remove',
                                    conditionId: ef.id,
                                    name: ef.name,
                                    effectText: '',
                                    remainingTurns: '',
                                  },
                                ])
                              }
                            }}
                          >
                            {markedRemove ? `Remover: ${ef.name}` : `${ef.name} (clique p/ remover)`}
                          </button>
                        )
                      })}
                    </div>
                  ) : null}
                  {conditionsDraft.filter((c) => c.action === 'add').length > 0 ? (
                    <ul className="space-y-1">
                      {conditionsDraft
                        .filter((c) => c.action === 'add')
                        .map((c) => (
                          <li key={c.id} className="flex items-center justify-between text-secondary">
                            <span>
                              + {c.name}
                              {c.effectText ? ` — ${c.effectText}` : ''}
                            </span>
                            <button
                              type="button"
                              className="text-primary hover:underline"
                              onClick={() => setConditionsDraft((prev) => prev.filter((x) => x.id !== c.id))}
                            >
                              Desfazer
                            </button>
                          </li>
                        ))}
                    </ul>
                  ) : null}
                </div>
              </div>
            ) : null}
          </section>

          {/* 7b. Identidade, Traços, Lore e Dívidas/Favores */}
          <section className="rounded-lg border border-outline-variant/35 bg-bg-inset/50 p-3.5">
            <button
              type="button"
              className="flex w-full items-center justify-between text-left"
              aria-expanded={showIdentityFavors}
              onClick={() => setShowIdentityFavors((v) => !v)}
            >
              <span className="font-label-sm text-[11px] text-secondary uppercase">
                Identidade, Traços, Lore e Dívidas/Favores (opcional)
              </span>
              <span className="text-[11px] text-on-surface-variant">
                {showIdentityFavors ? 'Recolher ▲' : 'Expandir ▼'}
              </span>
            </button>
            {showIdentityFavors ? (
              <div className="mt-3 space-y-3 border-t border-outline-variant/25 pt-3">
                <div className="grid gap-2 sm:grid-cols-2">
                  <label className="block">
                    <span className="text-[10px] text-on-surface-variant">Religião / Fé</span>
                    <input
                      className="input-feudal mt-0.5 w-full normal-case"
                      value={faithDraft}
                      onChange={(e) => setFaithDraft(e.target.value)}
                    />
                  </label>
                  <label className="block">
                    <span className="text-[10px] text-on-surface-variant">Posição social</span>
                    <input
                      className="input-feudal mt-0.5 w-full normal-case"
                      value={socialRankDraft}
                      onChange={(e) => setSocialRankDraft(e.target.value)}
                    />
                  </label>
                  <label className="block">
                    <span className="text-[10px] text-on-surface-variant">Facção / Casa</span>
                    <input
                      className="input-feudal mt-0.5 w-full normal-case"
                      value={houseDraft}
                      onChange={(e) => setHouseDraft(e.target.value)}
                    />
                  </label>
                  <label className="block">
                    <span className="text-[10px] text-on-surface-variant">Senhor / Sire</span>
                    <input
                      className="input-feudal mt-0.5 w-full normal-case"
                      value={sireDraft}
                      onChange={(e) => setSireDraft(e.target.value)}
                    />
                  </label>
                  <label className="block">
                    <span className="text-[10px] text-on-surface-variant">Residência / Lema</span>
                    <input
                      className="input-feudal mt-0.5 w-full normal-case"
                      value={residenceDraft}
                      onChange={(e) => setResidenceDraft(e.target.value)}
                    />
                  </label>
                  <label className="block">
                    <span className="text-[10px] text-on-surface-variant">Objetivo / Ambição</span>
                    <input
                      className="input-feudal mt-0.5 w-full normal-case"
                      value={ambitionDraft}
                      onChange={(e) => setAmbitionDraft(e.target.value)}
                    />
                  </label>
                  <label className="block">
                    <span className="text-[10px] text-on-surface-variant">Medo / Fraqueza</span>
                    <input
                      className="input-feudal mt-0.5 w-full normal-case"
                      value={weaknessDraft}
                      onChange={(e) => setWeaknessDraft(e.target.value)}
                    />
                  </label>
                  <label className="block">
                    <span className="text-[10px] text-on-surface-variant">Segredo / Vínculo</span>
                    <input
                      className="input-feudal mt-0.5 w-full normal-case"
                      value={sireRelationDraft}
                      onChange={(e) => setSireRelationDraft(e.target.value)}
                    />
                  </label>
                </div>

                <div>
                  <span className="text-[10px] font-semibold tracking-wider text-secondary uppercase">
                    Graus de Traços de Espécie desbloqueados
                  </span>
                  <div className="mt-1 flex flex-wrap gap-3">
                    {[1, 2, 3, 4].map((tier) => {
                      const active = traitTiersDraft.includes(tier)
                      return (
                        <label key={tier} className="flex items-center gap-1.5 text-[11px] text-on-surface">
                          <input
                            type="checkbox"
                            checked={active}
                            onChange={(e) =>
                              setTraitTiersDraft((prev) =>
                                e.target.checked
                                  ? Array.from(new Set([...prev, tier])).sort((a, b) => a - b)
                                  : prev.filter((t) => t !== tier),
                              )
                            }
                          />
                          Grau {tier}
                        </label>
                      )
                    })}
                  </div>
                </div>

                <label className="block">
                  <span className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-on-surface-variant">
                    <span>Resumo da história (PASSADO, ficha A4)</span>
                    <span className="font-mono">
                      {summaryLines} / {MAX_LORE_SUMMARY_LINES} linhas · {loreSummaryDraft.length} /{' '}
                      {MAX_LORE_SUMMARY_CHARS} caracteres
                    </span>
                  </span>
                  <textarea
                    className="input-feudal mt-0.5 min-h-14 w-full normal-case"
                    rows={3}
                    maxLength={MAX_LORE_SUMMARY_CHARS}
                    value={loreSummaryDraft}
                    onChange={(e) =>
                      setLoreSummaryDraft(enforceLineAndCharLimit(e.target.value, LORE_SUMMARY_LIMIT))
                    }
                  />
                </label>

                <label className="block">
                  <span className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-on-surface-variant">
                    <span>Lore completa (até 1 folha A4)</span>
                    <span className={`font-mono ${loreOverLimit ? 'font-semibold text-warning' : ''}`}>
                      {loreLines} / {MAX_LORE_LINES} linhas · {loreDraft.length} / {MAX_LORE_CHARS} caracteres
                    </span>
                  </span>
                  <textarea
                    className={`input-feudal mt-0.5 min-h-20 w-full normal-case ${loreOverLimit ? 'border-warning/70' : ''}`}
                    value={loreDraft}
                    onChange={(e) => {
                      const nextVal = e.target.value
                      if (
                        loreOverLimit &&
                        nextVal.length < loreDraft.length &&
                        countVisualLines(nextVal, LORE_FULL_LIMIT.charsPerLine) <=
                          Math.max(
                            LORE_FULL_LIMIT.maxLines,
                            countVisualLines(loreDraft, LORE_FULL_LIMIT.charsPerLine),
                          )
                      ) {
                        setLoreDraft(nextVal)
                        return
                      }
                      if (loreOverLimit) return
                      setLoreDraft(enforceLineAndCharLimit(nextVal, LORE_FULL_LIMIT))
                    }}
                  />
                  {loreOverLimit ? (
                    <span className="mt-1 block text-[10px] text-warning">
                      Lore legada acima de {MAX_LORE_LINES} linhas / {MAX_LORE_CHARS} caracteres. Reduza abaixo do
                      limite se desejar alterar a lore completa.
                    </span>
                  ) : null}
                </label>

                <div className="space-y-2 border-t border-outline-variant/20 pt-2">
                  <p className="text-[10px] font-semibold tracking-wider text-secondary uppercase">
                    Dívidas e Favores
                  </p>
                  <div className="grid gap-2 sm:grid-cols-[1fr_1.5fr_7rem_auto]">
                    <input
                      className="input-feudal normal-case"
                      placeholder="Pessoa / Igreja"
                      value={newFavorChurch}
                      onChange={(e) => setNewFavorChurch(e.target.value)}
                    />
                    <input
                      className="input-feudal normal-case"
                      placeholder="Acordo / Objetivo"
                      value={newFavorObjective}
                      onChange={(e) => setNewFavorObjective(e.target.value)}
                    />
                    <input
                      className="input-feudal normal-case"
                      placeholder="Dificuldade"
                      value={newFavorDiff}
                      onChange={(e) => setNewFavorDiff(e.target.value)}
                    />
                    <button
                      type="button"
                      className="btn-secondary px-2 text-xs"
                      onClick={() => {
                        if (!newFavorChurch.trim() || !newFavorObjective.trim()) return
                        setFavorAdditions((prev) => [
                          ...prev,
                          {
                            id: crypto.randomUUID(),
                            churchName: newFavorChurch.trim(),
                            objective: newFavorObjective.trim(),
                            difficulty: newFavorDiff.trim() || 'Média',
                          },
                        ])
                        setNewFavorChurch('')
                        setNewFavorObjective('')
                      }}
                    >
                      + Favor
                    </button>
                  </div>
                  {(row.churchFavors ?? []).map((fav) => {
                    const markedRm = favorRemovals.includes(fav.id)
                    const curStatus = favorStatusEdits[fav.id] ?? fav.status
                    return (
                      <div
                        key={fav.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded border border-outline-variant/25 bg-surface px-2.5 py-1"
                      >
                        <span className={markedRm ? 'text-primary line-through' : 'text-on-surface'}>
                          <strong>{fav.churchName}:</strong> {fav.objective}
                        </span>
                        <div className="flex items-center gap-2">
                          <select
                            className="input-feudal py-0.5 text-[11px] normal-case"
                            value={curStatus}
                            onChange={(e) =>
                              setFavorStatusEdits((prev) => ({
                                ...prev,
                                [fav.id]: e.target.value as 'open' | 'settled',
                              }))
                            }
                          >
                            <option value="open">Em aberto</option>
                            <option value="settled">Quitado</option>
                          </select>
                          <button
                            type="button"
                            className="text-[11px] text-primary hover:underline"
                            onClick={() =>
                              setFavorRemovals((prev) =>
                                markedRm ? prev.filter((id) => id !== fav.id) : [...prev, fav.id],
                              )
                            }
                          >
                            {markedRm ? 'Desfazer' : 'Remover'}
                          </button>
                        </div>
                      </div>
                    )
                  })}
                  {favorAdditions.map((f) => (
                    <div
                      key={f.id}
                      className="flex items-center justify-between rounded border border-secondary/35 bg-secondary/10 px-2.5 py-1 text-secondary"
                    >
                      <span>
                        + {f.churchName}: {f.objective} ({f.difficulty})
                      </span>
                      <button
                        type="button"
                        className="text-primary hover:underline"
                        onClick={() => setFavorAdditions((prev) => prev.filter((x) => x.id !== f.id))}
                      >
                        Remover
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </section>

          {/* 8. Nota */}
          <label className="block space-y-1">
            <span className="text-[11px] text-on-surface-variant">Nota para o jogador (opcional)</span>
            <input
              className="input-feudal w-full normal-case"
              maxLength={500}
              placeholder="Ex.: Recompensas aplicadas após a sessão presencial de sábado."
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-outline-variant/35 pt-3">
          <button
            type="button"
            className="btn-secondary text-xs"
            disabled={applyMutation.isPending}
            onClick={onClose}
          >
            Cancelar
          </button>
          <button
            type="button"
            className="btn-primary text-xs"
            disabled={applyMutation.isPending || cannotSaveOverLimitLore}
            onClick={() => applyMutation.mutate()}
          >
            {applyMutation.isPending ? 'Aplicando…' : 'Aplicar atualização oficial'}
          </button>
        </div>
      </div>
    </div>
  )
}

export function AdminCharacterReviews() {
  const { push } = useToast()
  const queryClient = useQueryClient()
  const [notes, setNotes] = useState<Record<string, string>>({})
  const [filter, setFilter] = useState<'pending' | 'rule'>('pending')
  const [updatingRow, setUpdatingRow] = useState<ReviewRow | null>(null)
  const { data = [], isLoading } = useQuery({
    queryKey: ['admin-character-reviews'],
    queryFn: () => api.adminListCharacterReviews(),
  })
  const review = useMutation({
    mutationFn: (input: { playerRef: string; characterId: string; status: 'approved' | 'changes'; note?: string }) =>
      api.adminReviewCharacter(input.playerRef, input.characterId, { status: input.status, note: input.note }),
    onSuccess: async (_row, input) => {
      await queryClient.invalidateQueries({ queryKey: ['admin-character-reviews'] })
      void queryClient.invalidateQueries({ queryKey: adminQueryKeys.playerCharacters })
      void queryClient.invalidateQueries({ queryKey: playerQueryKeys.profile })
      void queryClient.invalidateQueries({ queryKey: playerQueryKeys.dashboard })
      push(input.status === 'approved' ? 'Ficha aprovada e removida da fila pendente.' : 'Pedido de ajuste enviado.', 'success')
    },
    onError: (err: Error) => push(err.message || 'Não foi possível revisar a ficha.', 'error'),
  })

  // Exibe exclusivamente fichas solicitadas/pendentes ou marcadas para revisão de regra;
  // rascunhos não enviados e casos já resolvidos (approved) não permanecem na fila.
  const pending = data.filter(
    (row) => !row.deceased && (row.approval === 'submitted' || row.approval === 'changes'),
  )
  const ruleFlagged = data.filter((row) => !row.deceased && Boolean(row.needsRuleReview))
  const filtered = filter === 'rule' ? ruleFlagged : pending

  return (
    <section className="admin-form-panel flex h-full flex-col">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-label-sm text-xs text-secondary uppercase">Fichas enviadas</h2>
        <div className="flex flex-wrap gap-1">
          {[
            { id: 'pending' as const, label: `Pendentes (${pending.length})` },
            { id: 'rule' as const, label: `Revisão de regra (${ruleFlagged.length})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`tab-feudal uppercase ${filter === tab.id ? 'tab-feudal--active' : ''}`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>
      <p className="text-sm text-on-surface-variant">
        {filtered.length === 0
          ? filter === 'rule'
            ? 'Nenhuma ficha marcada para revisão de regra.'
            : 'Nenhuma solicitação pendente. As fichas aparecem aqui somente quando o jogador solicita atualização e saem assim que o caso é resolvido.'
          : `${filtered.length} ${filtered.length === 1 ? 'solicitação aguardando' : 'solicitações aguardando'} ação do mestre.`}
      </p>
      {isLoading ? <p className="mt-2 text-sm text-on-surface-variant">Carregando fichas…</p> : null}
      <ul className="mt-2 max-h-96 flex-1 space-y-3 overflow-y-auto">
        {filtered.map((row) => {
          const playerRef = row.playerId || row.email || ''
          const key = `${playerRef}:${row.characterId}`
          const cleanSpecies = formatSpeciesDisplay(row.species, row.identity?.otherSpeciesType)
          return (
            <li key={key} className="rounded-lg border border-white/10 p-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="font-serif text-on-surface">
                  {row.name}{' '}
                  <span className="text-xs text-on-surface-variant">
                    nv. {row.level}
                    {cleanSpecies ? ` · ${cleanSpecies}` : ''}
                    {row.clan ? ` · ${row.clan}` : ''}
                    {row.subclass ? ` · ${row.subclass}` : ''}
                    {row.secondarySubclass ? ` / ${row.secondarySubclass}` : ''}
                  </span>
                </p>
                <div className="flex items-center gap-2">
                  {row.needsRuleReview ? (
                    <span className="rounded border border-primary/50 bg-primary/15 px-1.5 py-0.5 text-[10px] uppercase text-primary">
                      Revisão de regra
                    </span>
                  ) : null}
                  <span className="text-xs uppercase tracking-wide text-secondary">
                    {approvalLabel[row.approval ?? 'draft']}
                  </span>
                </div>
              </div>
              <p className="mt-1 text-xs text-on-surface-variant">
                Jogador: {row.displayName}
                {row.playerId ? ` · ${row.playerId}` : ''}
              </p>
              {row.isActiveInTable ? (
                <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 rounded border border-primary/40 bg-primary/10 px-2.5 py-1.5 text-xs text-primary">
                  <span>
                    <strong>Em mesa ao vivo:</strong> {row.activeTableTitle || 'Sessão online aberta'} — atualize a
                    ficha diretamente pelos comandos da mesa ao vivo.
                  </span>
                  {row.activeTableSessionId ? (
                    <Link
                      to={`/admin/mesa/${row.activeTableSessionId}`}
                      className="font-semibold underline hover:text-on-surface"
                    >
                      Abrir mesa ao vivo →
                    </Link>
                  ) : null}
                </div>
              ) : null}
              {row.pendingUpdateRequest ? (
                <p className="mt-1.5 rounded border border-secondary/35 bg-secondary/10 px-2.5 py-1.5 text-xs text-secondary">
                  <strong>Pedido presencial:</strong> {row.pendingUpdateRequest}
                </p>
              ) : null}
              {row.ruleReviewNote ? <p className="mt-1 text-xs text-primary">{row.ruleReviewNote}</p> : null}
              {row.reviewNote ? <p className="mt-2 text-sm text-on-surface-variant">{row.reviewNote}</p> : null}
              <label className="mt-3 block text-xs text-on-surface-variant">
                Nota para o jogador
                <input
                  className="input-feudal mt-1 w-full"
                  value={notes[key] ?? ''}
                  maxLength={500}
                  onChange={(event) => setNotes((current) => ({ ...current, [key]: event.target.value }))}
                />
              </label>
              <div className="mt-3 flex flex-wrap gap-2">
                {!row.deceased ? (
                  <button
                    type="button"
                    className="btn-primary text-xs"
                    disabled={review.isPending || Boolean(row.isActiveInTable)}
                    title={
                      row.isActiveInTable
                        ? 'Personagem sentado em sessão ao vivo aberta — use os comandos ao vivo da mesa.'
                        : 'Aplicar atualização parcial de ficha presencial'
                    }
                    onClick={() => setUpdatingRow(row)}
                  >
                    {row.isActiveInTable ? 'Atualizar na mesa ao vivo' : 'Atualizar ficha'}
                  </button>
                ) : null}
                <button
                  type="button"
                  className="btn-secondary text-xs"
                  disabled={review.isPending || row.approval === 'approved'}
                  onClick={() =>
                    review.mutate({
                      playerRef,
                      characterId: row.characterId,
                      status: 'approved',
                      note: notes[key],
                    })
                  }
                >
                  Aprovar
                </button>
                <button
                  type="button"
                  className="btn-secondary text-xs"
                  disabled={review.isPending}
                  onClick={() =>
                    review.mutate({
                      playerRef,
                      characterId: row.characterId,
                      status: 'changes',
                      note: notes[key],
                    })
                  }
                >
                  Pedir ajuste
                </button>
              </div>
            </li>
          )
        })}
      </ul>
      {updatingRow ? (
        <MasterSheetUpdateModal
          key={`${updatingRow.playerId || updatingRow.email || ''}:${updatingRow.characterId}`}
          row={updatingRow}
          onClose={() => setUpdatingRow(null)}
        />
      ) : null}
    </section>
  )
}
