import { Router } from 'express'
import { requireUser } from '../middlewares/optionalUser.js'
import { listSentNotices, syncNoticesIfStale } from '../services/notificationStore.js'

export const newsRouter = Router()
newsRouter.use(requireUser)

newsRouter.get('/', async (_req, res, next) => {
  try {
    await syncNoticesIfStale()
    const posts = listSentNotices().map((notice) => ({
      id: notice.id,
      title: notice.title,
      excerpt: notice.message.slice(0, 180),
      slug: notice.id,
      publishedAt: notice.createdAt,
      href: notice.href,
    }))
    res.json(posts)
  } catch (e) {
    next(e)
  }
})
