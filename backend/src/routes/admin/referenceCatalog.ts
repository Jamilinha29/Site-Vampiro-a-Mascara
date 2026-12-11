import { Router } from 'express'
import { z } from 'zod'
import { requireUser } from '../../middlewares/optionalUser.js'
import { requireAdmin, requireNarrator } from '../../middlewares/requireNarrator.js'
import { errorPayload } from '../../services/errors.js'
import {
  REFERENCE_KINDS,
  deleteReference,
  isCompendiumKind,
  kindFromSheet,
  listEffectiveReference,
  listReference,
  mergeReferenceKind,
  previewReferenceKind,
  refreshReferenceFromDatabase,
  seedCompendiumDefaults,
  upsertReference,
  type ReferenceEntry,
  type ReferenceKind,
} from '../../services/referenceCatalog.js'

export const adminReferenceRouter = Router()
adminReferenceRouter.use(requireUser, requireNarrator)

const kindSchema = z.enum(REFERENCE_KINDS)

const entrySchema = z.object({
  id: z.string().min(1).max(80).optional(),
  name: z.string().max(160).optional().default(''),
  description: z.string().max(2000).optional().default(''),
  className: z.string().max(80).optional().default(''),
  faithPath: z.enum(['', 'luz', 'trevas']).optional().default(''),
  itemKey: z.string().max(120).optional(),
  groupName: z.string().max(80).optional(),
  status: z.enum(['approved', 'specialty', 'candidate', 'partial', 'proposed']).optional(),
  parentKey: z.string().max(120).optional(),
  era: z.enum(['medieval', 'fantasia', 'moderna', 'depende_epoca']).optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
  sortOrder: z.number().int().min(0).max(50_000).optional(),
})

adminReferenceRouter.post('/seed-compendium', requireAdmin, async (_req, res, next) => {
  try {
    await refreshReferenceFromDatabase(true)
    const report = await seedCompendiumDefaults()
    res.json(report)
  } catch (error) {
    next(error)
  }
})

adminReferenceRouter.post('/import-workbook', requireAdmin, async (req, res, next) => {
  try {
    const body = z
      .object({
        preview: z.boolean().optional().default(false),
        sheets: z
          .record(z.string(), z.array(entrySchema).max(1000))
          .refine((s) => Object.keys(s).length <= 20, 'Máximo de 20 abas por importação.'),
      })
      .parse(req.body)

    await refreshReferenceFromDatabase(true)
    const sheetsReport: Record<
      string,
      {
        kind: ReferenceKind
        added: number
        updated: number
        skipped: number
        rejected: number
        rejections: Array<{ line: number; key?: string; name?: string; message: string }>
      }
    > = {}
    let totalAdded = 0
    let totalUpdated = 0
    let totalSkipped = 0
    let totalRejected = 0

    for (const [sheetName, rows] of Object.entries(body.sheets)) {
      const kind = kindFromSheet(sheetName)
      if (!kind) continue
      if (body.preview) {
        const preview = previewReferenceKind(kind, rows)
        sheetsReport[sheetName] = {
          kind,
          added: preview.added,
          updated: preview.updated,
          skipped: preview.skipped,
          rejected: preview.rejected,
          rejections: preview.rejections,
        }
        totalAdded += preview.added
        totalUpdated += preview.updated
        totalSkipped += preview.skipped
        totalRejected += preview.rejected
      } else {
        const saved = await mergeReferenceKind(
          kind,
          rows as Array<Partial<ReferenceEntry> & { name: string }>,
        )
        sheetsReport[sheetName] = {
          kind,
          added: saved.added,
          updated: saved.updated,
          skipped: saved.skipped,
          rejected: saved.rejected,
          rejections: saved.rejections,
        }
        totalAdded += saved.added
        totalUpdated += saved.updated
        totalSkipped += saved.skipped
        totalRejected += saved.rejected
      }
    }

    res.json({
      preview: body.preview,
      added: totalAdded,
      updated: totalUpdated,
      skipped: totalSkipped,
      rejected: totalRejected,
      sheets: sheetsReport,
    })
  } catch (error) {
    next(error)
  }
})

adminReferenceRouter.get('/:kind', async (req, res, next) => {
  try {
    const kind = kindSchema.safeParse(req.params.kind)
    if (!kind.success) {
      res.status(400).json(errorPayload('VALIDATION_ERROR', 'Catálogo desconhecido', { requestId: req.requestId }))
      return
    }
    await refreshReferenceFromDatabase()
    if (isCompendiumKind(kind.data)) {
      res.json(listEffectiveReference(kind.data, { includeProposed: true }))
      return
    }
    res.json(listReference(kind.data))
  } catch (error) {
    next(error)
  }
})

adminReferenceRouter.post('/:kind', requireAdmin, async (req, res, next) => {
  try {
    const kind = kindSchema.parse(req.params.kind)
    const body = entrySchema.extend({ name: z.string().min(1).max(160) }).parse(req.body)
    await refreshReferenceFromDatabase(true)
    res.status(201).json(await upsertReference({ ...body, kind }))
  } catch (error) {
    next(error)
  }
})

adminReferenceRouter.put('/:kind', requireAdmin, async (req, res, next) => {
  try {
    const kind = kindSchema.parse(req.params.kind) as ReferenceKind
    const rows = z.array(entrySchema).max(1000).parse(req.body)
    await refreshReferenceFromDatabase(true)
    if (req.query.preview === '1' || req.query.preview === 'true') {
      res.json(previewReferenceKind(kind, rows))
      return
    }
    res.json(
      await mergeReferenceKind(
        kind,
        rows as Array<Partial<ReferenceEntry> & { name: string }>,
      ),
    )
  } catch (error) {
    next(error)
  }
})

adminReferenceRouter.delete('/:kind/:id', requireAdmin, async (req, res, next) => {
  try {
    const kind = kindSchema.parse(req.params.kind)
    await refreshReferenceFromDatabase(true)
    const pool = isCompendiumKind(kind) ? listEffectiveReference(kind, { includeProposed: true }) : listReference(kind)
    const belongs = pool.some((item) => item.id === req.params.id)
    if (!belongs) {
      res.status(404).json(errorPayload('NOT_FOUND', 'Item não encontrado', { requestId: req.requestId }))
      return
    }
    const ok = await deleteReference(String(req.params.id))
    if (!ok) {
      res.status(404).json(errorPayload('NOT_FOUND', 'Item não encontrado', { requestId: req.requestId }))
      return
    }
    res.status(204).send()
  } catch (error) {
    next(error)
  }
})
