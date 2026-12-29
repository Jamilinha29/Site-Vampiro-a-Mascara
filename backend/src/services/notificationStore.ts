import { randomUUID } from 'node:crypto'
import { listHandouts, listPublishedSessionsForPlayers } from './sessionsAndCatalogStore.js'
import { getProfile } from './profileStore.js'
import {
  checkRemoteDocumentRevision,
  commitDocument,
  documentWeight,
  getLoadedDocumentRevision,
  loadDocument,
  runExclusive,
} from './campaignDocuments.js'
import { formatSessionWhenBR } from './dateFormat.js'
import { readJsonFile, writeJsonFile } from './localJsonStorage.js'

export type NotificationKind = 'session' | 'chronicle' | 'system' | 'news'

export type AppNotification = {
  id: string
  kind: NotificationKind
  title: string
  message: string
  createdAt: string
  href: string | null
  unread: boolean
  scheduledAt?: string
  sessionLabel?: string
}

const readByUser = new Map<string, Set<string>>()

export type SentNotice = {
  id: string
  title: string
  message: string
  senderEmail?: string
  senderName?: string
  recipientEmail?: string | null
  recipientRole?: 'narrator' | 'admin' | null
  createdAt: string
  href: string | null
}

const NOTICE_FILE = 'sent-notices.json'
const sentNotices: SentNotice[] = readJsonFile<SentNotice[]>(NOTICE_FILE) ?? []

function emailKey(email: string) {
  return email.trim().toLowerCase()
}

export function listSentNotices() {
  return [...sentNotices]
    .filter((n) => !n.recipientEmail && !n.recipientRole)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map(({ senderEmail: _senderEmail, recipientEmail: _r, recipientRole: _rr, ...rest }) => rest)
}

function sanitizeNoticeHref(raw?: string | null): string {
  const trimmed = raw?.trim()
  if (!trimmed) return '/user'
  if (/^\/(?!\/)/.test(trimmed)) return trimmed
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return trimmed
  } catch {
    // cai no padrão seguro
  }
  return '/user'
}

export async function syncNoticesIfStale() {
  const remoteRev = await checkRemoteDocumentRevision('notices')
  if (remoteRev > getLoadedDocumentRevision('notices')) {
    const doc = await loadDocument<SentNotice[]>('notices')
    if (doc && Array.isArray(doc.body)) {
      sentNotices.splice(0, sentNotices.length, ...doc.body)
    }
  }
}

export async function syncNotificationReadsIfStale() {
  const remoteRev = await checkRemoteDocumentRevision('notification-reads')
  if (remoteRev > getLoadedDocumentRevision('notification-reads')) {
    const readsDoc = await loadDocument<Record<string, string[]>>('notification-reads')
    if (readsDoc?.body) {
      readByUser.clear()
      for (const [k, ids] of Object.entries(readsDoc.body)) {
        readByUser.set(emailKey(k), new Set(ids))
      }
    }
  }
}

export async function createSentNotice(input: {
  title: string
  message: string
  href?: string | null
  senderEmail?: string
  senderName?: string
  recipientEmail?: string | null
  recipientRole?: 'narrator' | 'admin' | null
}) {
  return runExclusive('store:notices', async () => {
    await syncNoticesIfStale()
    const row: SentNotice = {
      id: randomUUID(),
      title: input.title.trim(),
      message: input.message.trim(),
      senderEmail: input.senderEmail,
      senderName: input.senderName,
      ...(input.recipientEmail ? { recipientEmail: emailKey(input.recipientEmail) } : {}),
      ...(input.recipientRole ? { recipientRole: input.recipientRole } : {}),
      createdAt: new Date().toISOString(),
      href: sanitizeNoticeHref(input.href),
    }
    const backup = [...sentNotices]
    sentNotices.unshift(row)
    try {
      await commitDocument('notices', sentNotices)
      if (process.env.NODE_ENV !== 'test') {
        writeJsonFile(NOTICE_FILE, sentNotices)
      }
      const { senderEmail: _senderEmail, recipientEmail: _r, recipientRole: _rr, ...publicRow } = row
      return publicRow
    } catch (err) {
      sentNotices.splice(0, sentNotices.length, ...backup)
      throw err
    }
  })
}

export const createTargetedNotice = createSentNotice

export async function hydrateNotices() {
  const [doc, readsDoc] = await Promise.all([
    loadDocument<SentNotice[]>('notices'),
    loadDocument<Record<string, string[]>>('notification-reads'),
  ])
  if (doc && documentWeight(doc.body) > 0) {
    sentNotices.splice(0, sentNotices.length, ...doc.body)
  }
  if (readsDoc && readsDoc.body) {
    readByUser.clear()
    for (const [k, ids] of Object.entries(readsDoc.body)) {
      readByUser.set(emailKey(k), new Set(ids))
    }
  }
}

export function resetNoticesForTests() {
  sentNotices.length = 0
  readByUser.clear()
}

function formatSessionWhen(iso: string, timeZone?: string) {
  return formatSessionWhenBR(iso, timeZone)
}

function mesaLabel(chronicleName: string | undefined, title: string) {
  return chronicleName?.trim() || title.replace(/^Mesa\s*[—-]\s*/i, '').trim() || title
}

export function listNotificationsForUser(
  email: string,
  timeZone?: string,
  viewerRoleOverride?: string,
): AppNotification[] {
  const key = emailKey(email)
  const read = readByUser.get(key) ?? new Set<string>()
  const prefs = getProfile(email)?.preferences
  const allowSessionNotices = prefs?.notifySessions !== false
  const allowChronicleNotices = prefs?.notifyChronicle !== false
  const now = Date.now()
  const items: AppNotification[] = []

  // Somente sessões públicas ou em que o usuário participa (não vazar sessões privadas)
  const allVisibleSessions = listPublishedSessionsForPlayers(email, { includeClosed: true })
  if (allowSessionNotices) {
    const sessions = allVisibleSessions
      .filter((s) => s.status !== 'closed')
      .filter((s) => new Date(s.scheduledAt).getTime() >= now - 86_400_000)
      .sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt))

    for (const s of sessions) {
      const id = `session-${s.id}`
      const upcoming = new Date(s.scheduledAt).getTime() >= now
      const label = mesaLabel(s.chronicleName, s.title)
      items.push({
        id,
        kind: 'session',
        title: upcoming ? 'Sessão de RPG marcada' : 'Sessão recente',
        message: `${label} · ${formatSessionWhen(s.scheduledAt, timeZone)}`,
        createdAt: s.scheduledAt,
        href:
          s.modalidade === 'presencial' || s.needsModalityChoice
            ? `/user/sessions#${s.id}`
            : `/user/sessions/${s.id}/table`,
        unread: !read.has(id),
        scheduledAt: s.scheduledAt,
        sessionLabel: label,
      })
    }
  }

  const visibleSessionIds = new Set(allVisibleSessions.map((s) => s.id))
  if (allowChronicleNotices) {
    const chronicles = listHandouts(false)
      .filter((h) => h.status === 'closed' && h.publishedToPlayers)
      .filter((h) => !h.scheduledSessionId || visibleSessionIds.has(h.scheduledSessionId))
      .sort((a, b) => (b.closedAt ?? b.createdAt).localeCompare(a.closedAt ?? a.createdAt))
      .slice(0, 6)

    for (const h of chronicles) {
      const id = `chronicle-${h.id}`
      items.push({
        id,
        kind: 'chronicle',
        title: 'Crônica publicada',
        message: `${mesaLabel(h.chronicleName, h.title)} — resumo disponível para leitura.`,
        createdAt: h.closedAt ?? h.createdAt,
        href: h.scheduledSessionId ? `/user/sessions#${h.scheduledSessionId}` : '/user/sessions',
        unread: !read.has(id),
      })
    }
  }

  const viewerProfile = getProfile(email)
  const viewerRole = viewerRoleOverride ?? viewerProfile?.role ?? 'player'
  for (const notice of sentNotices) {
    const isBroadcast = !notice.recipientEmail && !notice.recipientRole
    const matchesEmail = Boolean(notice.recipientEmail && emailKey(notice.recipientEmail) === key)
    const matchesRole = Boolean(
      notice.recipientRole &&
        (viewerRole === 'admin' || (notice.recipientRole === 'narrator' && viewerRole === 'narrator')) &&
        (!notice.senderEmail || emailKey(notice.senderEmail) !== key),
    )
    if (!isBroadcast && !matchesEmail && !matchesRole) continue
    items.push({
      id: `notice-${notice.id}`,
      kind: isBroadcast ? 'news' : 'system',
      title: notice.title,
      message: notice.message,
      createdAt: notice.createdAt,
      href: notice.href,
      unread: !read.has(`notice-${notice.id}`),
    })
  }

  items.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  return items
}

export function unreadNotificationCount(email: string, viewerRoleOverride?: string) {
  return listNotificationsForUser(email, undefined, viewerRoleOverride).filter((n) => n.unread).length
}

async function persistReads() {
  const body: Record<string, string[]> = {}
  for (const [k, set] of readByUser) body[k] = [...set]
  await commitDocument('notification-reads', body)
}

export async function markNotificationsRead(email: string, ids: string[]) {
  return runExclusive('store:notices-reads', async () => {
    await syncNotificationReadsIfStale()
    const key = emailKey(email)
    const cleanIds = ids
      .filter((id) => typeof id === 'string')
      .map((id) => id.trim())
      .filter((id) => id.length > 0 && id.length <= 120)
      .slice(0, 200)
    const set = new Set(readByUser.get(key) ?? [])
    for (const id of cleanIds) set.add(id)
    const trimmed = [...set].slice(-500)
    const prev = readByUser.get(key)
    readByUser.set(key, new Set(trimmed))
    try {
      await persistReads()
    } catch (err) {
      if (prev) readByUser.set(key, prev)
      else readByUser.delete(key)
      throw err
    }
  })
}

export async function markAllNotificationsRead(email: string, viewerRoleOverride?: string) {
  const all = listNotificationsForUser(email, undefined, viewerRoleOverride).map((n) => n.id)
  await markNotificationsRead(email, all)
}

export async function purgeUserNotificationReads(email: string) {
  return runExclusive('store:notices-reads', async () => {
    await syncNotificationReadsIfStale()
    const key = emailKey(email)
    if (!readByUser.has(key)) return
    const prev = readByUser.get(key)
    readByUser.delete(key)
    try {
      await persistReads()
    } catch (err) {
      if (prev) readByUser.set(key, prev)
      throw err
    }
  })
}
