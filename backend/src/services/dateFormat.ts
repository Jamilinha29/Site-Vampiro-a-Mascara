import type { Request } from 'express'

export const DEFAULT_TIME_ZONE = 'America/Sao_Paulo'

/**
 * Resolves a caller-supplied IANA timezone (from request headers), falling back
 * safely to Brasília (`America/Sao_Paulo`) so serverless UTC runtimes never
 * leak UTC clock strings into Brazilian Portuguese notifications or dates.
 */
export function resolveSafeTimeZone(raw?: string | string[] | null): string {
  const candidate = Array.isArray(raw) ? raw[0] : raw
  const trimmed = candidate?.trim()
  if (!trimmed || trimmed.length > 80) return DEFAULT_TIME_ZONE
  try {
    new Intl.DateTimeFormat('pt-BR', { timeZone: trimmed }).format(0)
    return trimmed
  } catch {
    return DEFAULT_TIME_ZONE
  }
}

export function requestTimeZone(req?: Pick<Request, 'headers'> | null): string {
  if (!req?.headers) return DEFAULT_TIME_ZONE
  return resolveSafeTimeZone(req.headers['x-timezone'])
}

function parseValidDate(iso: string): Date | null {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? null : d
}

export function formatSessionWhenBR(iso: string, timeZone = DEFAULT_TIME_ZONE): string {
  const d = parseValidDate(iso)
  if (!d) return iso
  return d.toLocaleString('pt-BR', {
    timeZone: resolveSafeTimeZone(timeZone),
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function formatDateTimeBR(iso: string, timeZone = DEFAULT_TIME_ZONE): string {
  const d = parseValidDate(iso)
  if (!d) return iso
  return d.toLocaleString('pt-BR', {
    timeZone: resolveSafeTimeZone(timeZone),
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function formatDateBR(iso: string, timeZone = DEFAULT_TIME_ZONE): string {
  const d = parseValidDate(iso)
  if (!d) return iso
  return d.toLocaleDateString('pt-BR', {
    timeZone: resolveSafeTimeZone(timeZone),
  })
}

export function formatShortDayMonthBR(date: Date, timeZone = DEFAULT_TIME_ZONE): string {
  return date.toLocaleDateString('pt-BR', {
    timeZone: resolveSafeTimeZone(timeZone),
    day: '2-digit',
    month: 'short',
  })
}

type ZonedParts = { year: number; month: number; day: number; hour: number; minute: number; second: number; weekday: number }

const WEEKDAY_MAP: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
}

function getZonedParts(date: Date, timeZone: string): ZonedParts {
  const tz = resolveSafeTimeZone(timeZone)
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    weekday: 'short',
    hour12: false,
  }).formatToParts(date)
  const map = new Map<string, string>()
  for (const part of parts) map.set(part.type, part.value)
  const rawHour = Number(map.get('hour') ?? '0')
  return {
    year: Number(map.get('year') ?? '1970'),
    month: Number(map.get('month') ?? '1'),
    day: Number(map.get('day') ?? '1'),
    hour: rawHour === 24 ? 0 : rawHour,
    minute: Number(map.get('minute') ?? '0'),
    second: Number(map.get('second') ?? '0'),
    weekday: WEEKDAY_MAP[map.get('weekday') ?? 'Sun'] ?? 0,
  }
}

/** Converts a wall-clock YYYY-MM-DD HH:mm:ss in `timeZone` into a UTC Date instant. */
export function zonedWallClockToUtc(
  year: number,
  month: number,
  day: number,
  hour = 0,
  minute = 0,
  second = 0,
  timeZone = DEFAULT_TIME_ZONE,
): Date {
  const tz = resolveSafeTimeZone(timeZone)
  const guessMs = Date.UTC(year, month - 1, day, hour, minute, second, 0)
  const firstParts = getZonedParts(new Date(guessMs), tz)
  const firstAsUtc = Date.UTC(
    firstParts.year,
    firstParts.month - 1,
    firstParts.day,
    firstParts.hour,
    firstParts.minute,
    firstParts.second,
    0,
  )
  const adjustedMs = guessMs + (guessMs - firstAsUtc)
  const secondParts = getZonedParts(new Date(adjustedMs), tz)
  const secondAsUtc = Date.UTC(
    secondParts.year,
    secondParts.month - 1,
    secondParts.day,
    secondParts.hour,
    secondParts.minute,
    secondParts.second,
    0,
  )
  return new Date(adjustedMs + (guessMs - secondAsUtc))
}

export function zonedDayStart(date: Date, timeZone = DEFAULT_TIME_ZONE, dayOffset = 0): Date {
  const tz = resolveSafeTimeZone(timeZone)
  const shifted = new Date(date.getTime() + dayOffset * 86_400_000)
  const p = getZonedParts(shifted, tz)
  return zonedWallClockToUtc(p.year, p.month, p.day, 0, 0, 0, tz)
}

export function zonedMondayWeekStart(date: Date, timeZone = DEFAULT_TIME_ZONE): Date {
  const tz = resolveSafeTimeZone(timeZone)
  const p = getZonedParts(date, tz)
  const mondayOffset = -((p.weekday + 6) % 7)
  return zonedDayStart(date, tz, mondayOffset)
}

export function zonedMonthStart(date: Date, timeZone = DEFAULT_TIME_ZONE, monthOffset = 0): Date {
  const tz = resolveSafeTimeZone(timeZone)
  const p = getZonedParts(date, tz)
  const totalMonths = p.year * 12 + (p.month - 1) + monthOffset
  const targetYear = Math.floor(totalMonths / 12)
  const targetMonth = (totalMonths % 12) + 1
  return zonedWallClockToUtc(targetYear, targetMonth, 1, 0, 0, 0, tz)
}

/** Returns the next `targetHour:00` in `timeZone` strictly after `nowDate`. */
export function nextEveningInTimeZone(
  targetHour = 20,
  timeZone = DEFAULT_TIME_ZONE,
  nowDate = new Date(),
): Date {
  const tz = resolveSafeTimeZone(timeZone)
  const p = getZonedParts(nowDate, tz)
  const todaySlot = zonedWallClockToUtc(p.year, p.month, p.day, targetHour, 0, 0, tz)
  if (todaySlot.getTime() > nowDate.getTime()) return todaySlot
  const tomorrow = new Date(nowDate.getTime() + 86_400_000)
  const tp = getZonedParts(tomorrow, tz)
  return zonedWallClockToUtc(tp.year, tp.month, tp.day, targetHour, 0, 0, tz)
}
