import { Router, type NextFunction, type Request, type RequestHandler, type Response } from 'express'
import { z } from 'zod'
import { requireUser, type RequestUser } from '../middlewares/optionalUser.js'
import {
  entityMatchesCatalogScope,
  getEntity,
  getScheduledSession,
  getSessionLiveBrief,
  refreshEntitiesFromDatabase,
  resolveCatalogScopeForViewer,
  syncSessionsIfStale,
} from '../services/chronicleStore.js'
import {
  entityPriceParts,
  getCourtWallet,
  listCourtLedger,
  shopLevelOf,
  syncCourtIfStale,
} from '../services/courtStore.js'
import { errorPayload } from '../services/errors.js'
import { getCharacter, listCharacters, syncProfilesIfStale } from '../services/profileStore.js'
import { buyAtTable, openSeatsFor } from '../services/shopPurchase.js'
import { getPurchaseCount, remainingStock, syncShopIfStale } from '../services/shopStore.js'
import {
  applyCraftDiscountToPriceParts,
  matchCharacterCraftForShopItem,
} from '../services/valdombraRules.js'

export const walletsRouter = Router()

function wrapAsync(
  handler: (req: Request, res: Response, next: NextFunction, user: RequestUser) => Promise<void>,
): RequestHandler {
  return (req, res, next) => {
    const user = req.user
    if (!user) {
      res.status(401).json(errorPayload('UNAUTHORIZED', 'Não autenticado.', { requestId: req.requestId }))
      return
    }
    void handler(req, res, next, user).catch(next)
  }
}

const ledgerQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional(),
  offset: z.coerce.number().int().min(0).max(10000).optional(),
})

walletsRouter.get(
  '/active',
  requireUser,
  wrapAsync(async (req, res, _next, user) => {
    await Promise.all([syncCourtIfStale(), syncProfilesIfStale(), syncSessionsIfStale()])
    const requestedCharId = typeof req.query.characterId === 'string' ? req.query.characterId.trim() : ''
    const seats = openSeatsFor(user.email.toLowerCase())
    const activeSeat = seats.length === 1 ? seats[0] : undefined
    const chars = listCharacters(user.email)
    const fallbackChar = chars.find((c) => c.isPrimary) ?? chars[0] ?? null
    const targetChar =
      (requestedCharId ? chars.find((c) => c.id === requestedCharId) : null) ??
      (activeSeat ? getCharacter(user.email, activeSeat.characterId) : null) ??
      fallbackChar
    const wallet = getCourtWallet(user.email, targetChar?.id)
    res.json({
      ...wallet,
      characterId: targetChar?.id ?? null,
      characterName: targetChar?.name ?? null,
    })
  }),
)

walletsRouter.get(
  '/ledger',
  requireUser,
  wrapAsync(async (req, res, _next, user) => {
    const query = ledgerQuerySchema.parse(req.query)
    await syncCourtIfStale()
    res.json(listCourtLedger(user.email, query))
  }),
)

walletsRouter.get(
  '/shop-stock/:entityId',
  requireUser,
  wrapAsync(async (req, res, _next, user) => {
    const { entityId } = z.object({ entityId: z.string().trim().min(1).max(160) }).parse(req.params)
    await Promise.all([
      syncShopIfStale(),
      syncCourtIfStale(),
      syncSessionsIfStale(),
      syncProfilesIfStale(),
      refreshEntitiesFromDatabase(),
    ])
    const requestedCharId = typeof req.query.characterId === 'string' ? req.query.characterId.trim() : ''
    const seats = openSeatsFor(user.email.toLowerCase())
    const activeSeat = seats.length === 1 ? seats[0] : undefined
    const openSession = activeSeat ? getScheduledSession(activeSeat.sessionId) : null
    const seatedChar = activeSeat ? getCharacter(user.email, activeSeat.characterId) : null
    const brief = activeSeat ? getSessionLiveBrief(activeSeat.sessionId) : null
    const entity = getEntity(entityId)
    const scopeContexts = resolveCatalogScopeForViewer(user.email, openSession?.id, user.role)
    if (
      !entity ||
      entity.visibility !== 'published' ||
      !entityMatchesCatalogScope(entity, scopeContexts)
    ) {
      res.status(404).json(errorPayload('NOT_FOUND', 'Item não encontrado.', { requestId: req.requestId }))
      return
    }
    const userChars = listCharacters(user.email)
    const requestedChar = requestedCharId ? userChars.find((c) => c.id === requestedCharId) ?? null : null
    const activeCharacterForDiscount =
      requestedChar ?? seatedChar ?? userChars.find((c) => c.isPrimary) ?? userChars[0] ?? null
    const discountMatch = matchCharacterCraftForShopItem(activeCharacterForDiscount, entity)
    const rawParts = entityPriceParts(entity)
    const discountedParts = discountMatch
      ? applyCraftDiscountToPriceParts(rawParts, discountMatch.discountPercent)
      : rawParts
    const discountedGold = discountedParts.find((p) => p.coin === 'gold')?.amount ?? 0
    const discountedSilver = discountedParts.find((p) => p.coin === 'silver')?.amount ?? 0
    const discountedCopper = discountedParts.find((p) => p.coin === 'copper')?.amount ?? 0

    res.json({
      remaining: remainingStock(entityId),
      ownedByYou: getPurchaseCount(user.email, entityId),
      requiredLevel: shopLevelOf(entity),
      openSeatCount: seats.length,
      openSessionId: openSession?.id ?? null,
      openSessionTitle: openSession?.title ?? null,
      seatedCharacterId: seatedChar?.id ?? null,
      seatedCharacterName: seatedChar?.name ?? null,
      seatedCharacterLevel: seatedChar?.level ?? null,
      restMode: brief?.restMode ?? false,
      discountPercent: discountMatch?.discountPercent ?? 0,
      discountCraftName: discountMatch?.matchedCraftName ?? null,
      discountFamily: discountMatch ? String(discountMatch.matchedFamily) : null,
      discountedPriceGold: discountedGold,
      discountedPriceSilver: discountedSilver,
      discountedPriceCopper: discountedCopper,
    })
  }),
)

const buySchema = z.object({
  entityId: z.string().min(1).max(160),
  characterId: z.string().min(1).max(160).optional(),
  sessionId: z.string().min(1).max(160).optional(),
  operationId: z.string().trim().min(8).max(80).optional(),
  quantity: z.number().int().min(1).max(20).default(1),
})

walletsRouter.post(
  '/shop/buy',
  requireUser,
  wrapAsync(async (req, res, _next, user) => {
    const body = buySchema.parse(req.body)
    const result = await buyAtTable({
      email: user.email,
      entityId: body.entityId,
      quantity: body.quantity,
      sessionId: body.sessionId,
      characterId: body.characterId,
      operationId: body.operationId,
    })
    res.status(result.status).json(result.body)
  }),
)
