import { Router } from 'express'
import { z } from 'zod'
import { errorPayload } from '../services/errors.js'
import {
  MAX_CHARACTER_LEVEL,
  MIN_CHARACTER_LEVEL,
  SECOND_SUBCLASS_CHOICE_LEVEL,
  STARTING_CHARACTER_XP,
  SUBCLASS_CHOICE_LEVEL,
  VITALS_PER_LEVEL,
} from '../services/progressionRules.js'
import {
  isCompendiumKind,
  listCompendiumScreens,
  listEffectiveReference,
  listReference,
  REFERENCE_KINDS,
  refreshReferenceFromDatabase,
  type ReferenceStatus,
} from '../services/referenceCatalog.js'
import { syncRulesIfStale } from '../services/campaignExtras.js'
import { readRules } from '../services/rulesState.js'
import {
  evaluateSubclassesForCharacter,
  type AttributeKey,
} from '../services/subclassCatalog.js'
import { ATTRIBUTE_KEYS } from '../services/characterCreationRules.js'
import { getSupabaseAdmin } from '../services/supabaseClient.js'
import { OFFICIAL_CLASS_PROFILES } from '../services/valdombraRules.js'

const CLANS = [
  'Banu Haqim',
  'Brujah',
  'Gangrel',
  'Hecata',
  'Lasombra',
  'Malkavian',
  'Ministry',
  'Nosferatu',
  'Ravnos',
  'Salubri',
  'Toreador',
  'Tremere',
  'Tzimisce',
  'Ventrue',
].map((name, i) => ({
  id: `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
  name,
  slug: name.toLowerCase().replace(/\s+/g, '-'),
}))

const zKind = z.enum(REFERENCE_KINDS)

export const catalogRouter = Router()

catalogRouter.get('/progression', async (_req, res, next) => {
  try {
    await syncRulesIfStale()
    const rules = readRules()
    res.json({
      minLevel: rules.allowLevelZero ? 0 : MIN_CHARACTER_LEVEL,
      maxLevel: rules.maxLevel ?? MAX_CHARACTER_LEVEL,
      subclassLevel: rules.subclassLevel ?? SUBCLASS_CHOICE_LEVEL,
      secondarySubclassLevel: rules.secondarySubclassLevel ?? SECOND_SUBCLASS_CHOICE_LEVEL,
      startingXp: rules.startingXp ?? STARTING_CHARACTER_XP,
      vitalsPerLevel: VITALS_PER_LEVEL,
      rules,
      classProfiles: OFFICIAL_CLASS_PROFILES,
    })
  } catch (e) {
    next(e)
  }
})

catalogRouter.get('/compendium', async (req, res, next) => {
  try {
    await Promise.all([syncRulesIfStale(), refreshReferenceFromDatabase()])
    const rules = readRules()
    const includeProposed = req.query.includeProposed === '1' || req.query.includeProposed === 'true'
    const eraFilter = (rules.era ?? 'fantasia_medieval') as 'medieval' | 'fantasia_medieval' | 'moderna' | 'todas'
    const allowEpochDependent = Boolean(rules.allowEpochDependent)
    const enabledGroups = new Set((rules.enabledOptionalGroups ?? []).map((g) => g.toLowerCase()))

    const filterOptionalByCampaign = <T extends { status?: ReferenceStatus; groupName?: string }>(
      rows: T[],
      kind?: string,
    ) => {
      if (includeProposed) return rows
      return rows.filter((r) => {
        if (kind === 'condition') {
          const g = (r.groupName ?? '').trim().toLowerCase()
          if (g === 'social' || g === 'sociais') return true
        }
        const st = r.status ?? 'approved'
        if (st === 'approved' || st === 'specialty' || st === 'partial') return true
        if (r.groupName && enabledGroups.has(r.groupName.toLowerCase())) return true
        return false
      })
    }

    res.json({
      rules,
      attributes: listEffectiveReference('attribute', { era: eraFilter, allowEpochDependent, includeProposed: true }),
      aptitudes: listReference('aptitude'),
      abilities: filterOptionalByCampaign(
        listEffectiveReference('ability', { era: eraFilter, allowEpochDependent, includeProposed: true }),
      ),
      readySkills: listEffectiveReference('ready_skill', {
        era: eraFilter,
        allowEpochDependent,
        includeProposed: true,
      }),
      crafts: listEffectiveReference('craft', { era: eraFilter, allowEpochDependent, includeProposed: true }),
      resources: filterOptionalByCampaign(
        listEffectiveReference('resource', { era: eraFilter, allowEpochDependent, includeProposed: true }),
      ),
      conditions: filterOptionalByCampaign(
        listEffectiveReference('condition', { era: eraFilter, allowEpochDependent, includeProposed: true }),
        'condition',
      ),
      classProfiles: OFFICIAL_CLASS_PROFILES,
      screens: listCompendiumScreens(),
    })
  } catch (e) {
    next(e)
  }
})

catalogRouter.get('/reference/:kind', async (req, res, next) => {
  try {
    const kind = zKind.safeParse(req.params.kind)
    if (!kind.success) {
      res.status(400).json(errorPayload('VALIDATION_ERROR', 'Catálogo desconhecido.', { requestId: req.requestId }))
      return
    }
    await Promise.all([syncRulesIfStale(), refreshReferenceFromDatabase()])
    if (kind.data === 'ready_skill' || isCompendiumKind(kind.data)) {
      const rules = readRules()
      const includeProposed = req.query.includeProposed === '1' || req.query.includeProposed === 'true'
      const group = typeof req.query.group === 'string' && req.query.group.trim() ? req.query.group.trim() : undefined
      res.json(
        listEffectiveReference(kind.data, {
          era: rules.era ?? 'fantasia_medieval',
          allowEpochDependent: Boolean(rules.allowEpochDependent),
          group,
          includeProposed,
        }),
      )
      return
    }
    // Compatibilidade para leituras legadas de 'magic' e 'relic': mescla categorias correspondentes de 'equipment_type'
    if (kind.data === 'magic' || kind.data === 'relic') {
      const legacy = listReference(kind.data)
      const categoryToken = kind.data === 'magic' ? 'magia' : 'reliquia'
      const fromEquipment = listReference('equipment_type').filter((row) => {
        const cat = `${row.groupName ?? ''} ${String(row.metadata?.category ?? '')}`
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
        return cat.includes(categoryToken)
      })
      const seen = new Set(fromEquipment.map((r) => r.name.trim().toLowerCase()))
      res.json([...fromEquipment, ...legacy.filter((r) => !seen.has(r.name.trim().toLowerCase()))])
      return
    }
    const rows = listReference(kind.data)
    const group = typeof req.query.group === 'string' && req.query.group.trim() ? req.query.group.trim().toLowerCase() : ''
    const filtered = group ? rows.filter((r) => (r.groupName ?? '').trim().toLowerCase() === group) : rows
    if (kind.data === 'npc' || kind.data === 'monster_type') {
      const secretMetaKeys = new Set([
        'secret',
        'secretNote',
        'narratorNotes',
        'hiddenAffiliation',
        'organization',
        'sceneTrigger',
        'signs',
        'weaknesses',
        'resistances',
        'phase2Posture',
        'phase2Abilities',
        'phase2Resistances',
        'phase2TriggerText',
        'publishToPlayers',
      ])
      const scrubbed = filtered
        .filter((r) => kind.data !== 'npc' || String(r.metadata?.npcSection ?? '') !== 'campanha')
        .map((r) => {
          if (!r.metadata) return r
          const cleanMeta: Record<string, unknown> = {}
          for (const [k, v] of Object.entries(r.metadata)) {
            if (!secretMetaKeys.has(k)) cleanMeta[k] = v
          }
          return { ...r, metadata: cleanMeta }
        })
      res.json(scrubbed)
      return
    }
    res.json(filtered)
  } catch (e) {
    next(e)
  }
})

function parseAttributesQuery(query: Record<string, unknown>): Record<string, number> | null {
  const attrs: Record<string, number> = {}
  let found = false
  if (typeof query.attributes === 'string' && query.attributes.trim()) {
    try {
      const parsed = JSON.parse(query.attributes) as unknown
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
          const num = Number(v)
          if (Number.isFinite(num) && num >= 0 && num <= 20) {
            attrs[k] = Math.floor(num)
            found = true
          }
        }
      }
    } catch {
      // ignora JSON malformado e tenta chaves diretas
    }
  }
  for (const key of ATTRIBUTE_KEYS as readonly AttributeKey[]) {
    const raw = query[key]
    if (raw === undefined) continue
    const num = Number(raw)
    if (Number.isFinite(num) && num >= 0 && num <= 20) {
      attrs[key] = Math.floor(num)
      found = true
    }
  }
  return found ? attrs : null
}

catalogRouter.get('/subclasses', async (req, res, next) => {
  try {
    const className = String(req.query.class ?? '').trim()
    if (!className) {
      res.json([])
      return
    }
    const faith = typeof req.query.faith === 'string' && req.query.faith.trim() ? req.query.faith.trim() : null
    const rawLevel = req.query.level !== undefined ? Number(req.query.level) : null
    const level = rawLevel !== null && Number.isFinite(rawLevel) ? Math.floor(rawLevel) : null
    const attributes = parseAttributesQuery(req.query as Record<string, unknown>)

    res.json(
      await evaluateSubclassesForCharacter({
        className,
        attributes,
        faith,
        level,
      }),
    )
  } catch (e) {
    next(e)
  }
})

catalogRouter.get('/clans', async (_req, res, next) => {
  try {
    await refreshReferenceFromDatabase()
    const importedClans = listReference('vampire_clan')
    if (importedClans.length > 0) {
      res.json(
        importedClans.map((row) => ({
          id: row.id,
          name: row.name,
          slug: row.name
            .toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, ''),
          groupName: row.groupName ?? '',
          description: row.description,
          metadata: row.metadata ?? {},
        })),
      )
      return
    }
    const sb = getSupabaseAdmin()
    if (sb) {
      const { data, error } = await sb
        .from('Linhagens')
        .select('id, name, slug')
        .eq('active', true)
        .order('name', { ascending: true })
      if (!error && data && data.length > 0) {
        res.json(data)
        return
      }
    }
    res.json(CLANS)
  } catch (e) {
    next(e)
  }
})

/** Catedrais / Religiões do catálogo de fé (ADM), filtradas por Luz ou Trevas. */
catalogRouter.get('/cathedrals', async (req, res, next) => {
  try {
    await refreshReferenceFromDatabase()
    const path = String(req.query.path ?? '').toLowerCase()
    const faiths = listReference('faith').filter((row) => {
      if (row.faithPath !== 'luz' && row.faithPath !== 'trevas') return false
      if (path !== 'luz' && path !== 'trevas') return true
      return row.faithPath === path
    })

    res.json(
      faiths.map((row) => ({
        id: row.id,
        name: row.name,
        faithPath: row.faithPath,
        metadata: row.metadata ?? {},
        precepts: (row.description ?? '')
          .split(/[·|;]/)
          .map((s) => s.trim())
          .filter(Boolean)
          .slice(0, 6),
      })),
    )
  } catch (e) {
    next(e)
  }
})
