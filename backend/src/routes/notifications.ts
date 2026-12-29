import { Router } from 'express'
import { z } from 'zod'
import { requireUser } from '../middlewares/requireUser.js'
import { requireAdmin, requireNarrator } from '../middlewares/requireNarrator.js'
import { syncSessionsIfStale } from '../services/sessionsAndCatalogStore.js'
import { requestTimeZone } from '../services/dateFormat.js'
import { syncProfilesIfStale } from '../services/profileStore.js'
import {
  createSentNotice,
  listNotificationsForUser,
  listSentNotices,
  markAllNotificationsRead,
  markNotificationsRead,
  syncNoticesIfStale,
  syncNotificationReadsIfStale,
  unreadNotificationCount,
} from '../services/notificationStore.js'

export const notificationsRouter = Router()

notificationsRouter.use(requireUser)
notificationsRouter.use((_req, _res, next) => {
  void Promise.all([
    syncProfilesIfStale(),
    syncSessionsIfStale(),
    syncNoticesIfStale(),
    syncNotificationReadsIfStale(),
  ])
    .then(() => next())
    .catch(() => next())
})

notificationsRouter.get('/', (req, res) => {
  res.json(listNotificationsForUser(req.user!.email, requestTimeZone(req), req.user!.role))
})

notificationsRouter.get('/unread-count', (req, res) => {
  res.json({ count: unreadNotificationCount(req.user!.email, req.user!.role) })
})

const markSchema = z.object({
  ids: z.array(z.string()).optional(),
  all: z.boolean().optional(),
})

notificationsRouter.get('/sent', requireNarrator, (_req, res) => {
  res.json(listSentNotices())
})

const sendSchema = z.object({
  title: z.string().trim().min(1).max(120),
  message: z.string().trim().min(1).max(500),
})

notificationsRouter.post('/send', requireAdmin, async (req, res, next) => {
  try {
    const body = sendSchema.parse(req.body)
    const created = await createSentNotice({
      ...body,
      senderEmail: req.user!.email,
      senderName: req.user!.displayName,
    })
    res.status(201).json(created)
  } catch (e) {
    next(e)
  }
})

notificationsRouter.post('/mark-read', async (req, res, next) => {
  try {
    const body = markSchema.parse(req.body)
    const email = req.user!.email
    if (body.all) {
      await markAllNotificationsRead(email, req.user!.role)
    } else if (body.ids?.length) {
      await markNotificationsRead(email, body.ids)
    }
    res.json({ count: unreadNotificationCount(email, req.user!.role) })
  } catch (e) {
    next(e)
  }
})
