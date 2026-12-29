import { Router } from 'express'
import { z } from 'zod'
import { requireUser } from '../../middlewares/requireUser.js'
import { requireAdmin, requireNarrator } from '../../middlewares/requireNarrator.js'
import { errorPayload } from '../../services/errors.js'
import { propagateReferenceWorkbookToChronicle } from '../../services/catalogSync.js'
import { listEntities, refreshEntitiesFromDatabase } from '../../services/sessionsAndCatalogStore.js'
import { hashImportPayload, readImportPreview, signImportPreview } from '../../services/importPreviewTicket.js'
import { runIdempotent } from '../../services/idempotencyStore.js'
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
  referenceCatalogStamp,
  seedCompendiumDefaults,
  upsertReference,
  type ReferenceEntry,
  type ReferenceKind,
  type ReferenceRemovedItem,
  type ReferenceSyncMode,
} from '../../services/compendiumCatalogStore.js'

function entityStamp(): string {
  const rows = listEntities()
  let max = ''
  for (const row of rows) {
    if ((row.updatedAt ?? '') > max) max = row.updatedAt ?? ''
  }
  return `${rows.length}:${max}`
}

export const adminReferenceRouter = Router()
adminReferenceRouter.use(requireUser, requireNarrator)

const kindSchema = z.enum(REFERENCE_KINDS)
const syncModeSchema = z.enum(['merge', 'sync', 'complement'])

const entrySchema = z.object({
  id: z.string().min(1).max(80).optional(),
  name: z.string().max(240).optional().default(''),
  description: z.string().max(4000).optional().default(''),
  className: z.string().max(80).optional().default(''),
  faithPath: z.enum(['', 'luz', 'trevas']).optional().default(''),
  itemKey: z.string().max(160).optional(),
  groupName: z.string().max(120).optional(),
  status: z.enum(['approved', 'specialty', 'candidate', 'partial', 'proposed']).optional(),
  parentKey: z.string().max(160).optional(),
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
        previewToken: z.string().max(4000).optional(),
        syncMode: syncModeSchema.optional().default('complement'),
        sheets: z
          .record(z.string(), z.array(entrySchema).max(1000))
          .refine((s) => Object.keys(s).length <= 25, 'Máximo de 25 abas por importação.'),
      })
      .parse(req.body)

    await Promise.all([refreshReferenceFromDatabase(true), refreshEntitiesFromDatabase()])
    const catalogVersion = `${referenceCatalogStamp()}|${entityStamp()}`
    const payloadHash = hashImportPayload({ syncMode: body.syncMode, sheets: body.sheets })
    const importClaims = !body.preview && body.previewToken ? readImportPreview(body.previewToken) : null
    if (!body.preview && body.previewToken) {
      const sameUser = importClaims?.email === req.user!.email.trim().toLowerCase()
      const samePlan =
        importClaims?.syncMode === body.syncMode &&
        importClaims.payloadHash === payloadHash &&
        importClaims.catalogVersion === catalogVersion
      if (!importClaims || !sameUser || !samePlan) {
        res.status(409).json(
          errorPayload('CONFLICT', 'A prévia envelheceu ou não corresponde a esta planilha. Gere outra prévia antes de gravar.', {
            requestId: req.requestId,
          }),
        )
        return
      }
    }
    const sheetsReport: Record<
      string,
      {
        kind: ReferenceKind
        added: number
        completed: number
        updated: number
        skipped: number
        removed: number
        removedItems: ReferenceRemovedItem[]
        rejected: number
        rejections: Array<{ line: number; key?: string; name?: string; message: string }>
      }
    > = {}
    let totalAdded = 0
    let totalCompleted = 0
    let totalUpdated = 0
    let totalSkipped = 0
    let totalRemoved = 0
    let totalRejected = 0
    const allRemovedItems: ReferenceRemovedItem[] = []

    for (const [sheetName, rows] of Object.entries(body.sheets)) {
      const kind = kindFromSheet(sheetName)
      if (!kind) continue
      // Segurança: abas vazias nunca removem nem sobrescrevem itens existentes
      if (rows.length === 0) {
        sheetsReport[sheetName] = {
          kind,
          added: 0,
          completed: 0,
          updated: 0,
          skipped: 0,
          removed: 0,
          removedItems: [],
          rejected: 0,
          rejections: [],
        }
        continue
      }
      if (body.preview) {
        const preview = previewReferenceKind(kind, rows, body.syncMode)
        sheetsReport[sheetName] = {
          kind,
          added: preview.added,
          completed: preview.completed,
          updated: preview.updated,
          skipped: preview.skipped,
          removed: preview.removed,
          removedItems: preview.removedItems,
          rejected: preview.rejected,
          rejections: preview.rejections,
        }
        totalAdded += preview.added
        totalCompleted += preview.completed
        totalUpdated += preview.updated
        totalSkipped += preview.skipped
        totalRemoved += preview.removed
        totalRejected += preview.rejected
        allRemovedItems.push(...preview.removedItems)
      } else {
        const saved = await mergeReferenceKind(
          kind,
          rows as Array<Partial<ReferenceEntry> & { name: string }>,
          body.syncMode,
        )
        sheetsReport[sheetName] = {
          kind,
          added: saved.added,
          completed: saved.completed,
          updated: saved.updated,
          skipped: saved.skipped,
          removed: saved.removed,
          removedItems: saved.removedItems,
          rejected: saved.rejected,
          rejections: saved.rejections,
        }
        totalAdded += saved.added
        totalCompleted += saved.completed
        totalUpdated += saved.updated
        totalSkipped += saved.skipped
        totalRemoved += saved.removed
        totalRejected += saved.rejected
        allRemovedItems.push(...saved.removedItems)
      }
    }

    let previewToken: string | undefined
    if (body.preview) {
      previewToken = signImportPreview({
        email: req.user!.email.trim().toLowerCase(),
        syncMode: body.syncMode,
        payloadHash,
        catalogVersion,
      })
    }

    let chroniclePropagation: { create: number; completed: number; kept: number; removed: number } | undefined
    if (!body.preview) {
      const allowWithdrawal = body.syncMode === 'sync' && totalRejected === 0 && Boolean(importClaims)
      const propagate = async () => {
        chroniclePropagation = await propagateReferenceWorkbookToChronicle(
          body.sheets as Record<string, Array<Partial<Record<string, unknown>> & { name?: string }>>,
          {
            ownerEmail: req.user!.email,
            canManage: (entity) =>
              req.user!.role === 'admin' ||
              !entity.narratorScope ||
              entity.narratorScope.trim().toLowerCase() === req.user!.email.trim().toLowerCase(),
            mode: body.syncMode === 'complement' ? 'complement' : body.syncMode === 'merge' ? 'update' : 'sync',
            allowWithdrawal,
            kindFromSheet,
          },
        )
      }
      if (importClaims) {
        const replay = await runIdempotent({
          actorEmail: req.user!.email,
          operationId: `workbook:${importClaims.payloadHash}:${importClaims.catalogVersion}`,
          kind: 'workbook-import',
          requestPayload: { payloadHash, syncMode: body.syncMode },
          execute: async () => {
            await propagate()
            return { status: 200, body: { chroniclePropagation } }
          },
        })
        if (replay.body.replayed) {
          chroniclePropagation = replay.body.chroniclePropagation as typeof chroniclePropagation
        }
      } else {
        await propagate()
      }
    }

    res.json({
      preview: body.preview,
      ...(previewToken ? { previewToken } : {}),
      syncMode: body.syncMode,
      added: totalAdded,
      completed: totalCompleted,
      updated: totalUpdated,
      skipped: totalSkipped,
      removed: totalRemoved,
      removedItems: allRemovedItems,
      rejected: totalRejected,
      sheets: sheetsReport,
      ...(chroniclePropagation ? { chroniclePropagation } : {}),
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
    if (kind.data === 'ready_skill' || isCompendiumKind(kind.data)) {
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
    const body = entrySchema.extend({ name: z.string().min(1).max(240) }).parse(req.body)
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
    const syncMode: ReferenceSyncMode =
      req.query.syncMode === 'sync'
        ? 'sync'
        : req.query.syncMode === 'complement'
          ? 'complement'
          : 'merge'
    await refreshReferenceFromDatabase(true)
    if (req.query.preview === '1' || req.query.preview === 'true') {
      res.json(previewReferenceKind(kind, rows, syncMode))
      return
    }
    res.json(
      await mergeReferenceKind(
        kind,
        rows as Array<Partial<ReferenceEntry> & { name: string }>,
        syncMode,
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
