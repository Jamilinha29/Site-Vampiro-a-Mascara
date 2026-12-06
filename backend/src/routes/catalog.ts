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
import { listSubclassesForClass } from '../services/subclassCatalog.js'
import { getSupabaseAdmin } from '../services/supabaseClient.js'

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

    const filterOptionalByCampaign = <T extends { status?: ReferenceStatus; groupName?: string }>(rows: T[]) => {
      if (includeProposed) return rows
      return rows.filter((r) => {
        const st = r.status ?? 'approved'
        if (st === 'approved' || st === 'specialty' || st === 'partial') return true
        if (r.groupName && enabledGroups.has(r.groupName.toLowerCase())) return true
        return false
      })
    }

    res.json({
      rules,
      attributes: listEffectiveReference('attribute', { era: eraFilter, allowEpochDependent, includeProposed: true }),
      abilities: filterOptionalByCampaign(
        listEffectiveReference('ability', { era: eraFilter, allowEpochDependent, includeProposed: true }),
      ),
      crafts: listEffectiveReference('craft', { era: eraFilter, allowEpochDependent, includeProposed: true }),
      resources: filterOptionalByCampaign(
        listEffectiveReference('resource', { era: eraFilter, allowEpochDependent, includeProposed: true }),
      ),
      conditions: filterOptionalByCampaign(
        listEffectiveReference('condition', { era: eraFilter, allowEpochDependent, includeProposed: true }),
      ),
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
    if (isCompendiumKind(kind.data)) {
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
    res.json(listReference(kind.data))
  } catch (e) {
    next(e)
  }
})

catalogRouter.get('/subclasses', async (req, res, next) => {
  try {
    const className = String(req.query.class ?? '').trim()
    if (!className) {
      res.json([])
      return
    }
    res.json(await listSubclassesForClass(className))
  } catch (e) {
    next(e)
  }
})

catalogRouter.get('/clans', async (_req, res, next) => {
  try {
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

/** Catedrais do catálogo de fé (ADM), filtradas por Luz ou Trevas. */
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
