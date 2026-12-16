import type { NextFunction, Request, Response } from 'express'
import { ZodError } from 'zod'
import { AppError, errorPayload } from '../services/errors.js'

function scrubLogText(input: string | undefined): string | undefined {
  if (!input) return input
  return input
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [redacted]')
    .replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, '[redacted-jwt]')
    .replace(/\bsb_secret_[A-Za-z0-9_-]+\b/g, '[redacted-secret]')
    .replace(/\bre_[A-Za-z0-9_]{12,}\b/g, '[redacted-resend]')
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[redacted-email]')
}

function zodDetails(err: ZodError) {
  return err.issues.map((issue) => ({
    field: issue.path.length ? issue.path.join('.') : undefined,
    message: issue.message,
  }))
}

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction) {
  const requestId = req.requestId
  if (res.headersSent) return

  if (err instanceof ZodError) {
    const details = zodDetails(err)
    const first = details[0]
    const message = first
      ? first.field
        ? `Dados inválidos (${first.field}: ${first.message}).`
        : `Dados inválidos: ${first.message}`
      : 'Dados inválidos.'
    res.status(400).json(
      errorPayload('VALIDATION_ERROR', message, {
        details,
        requestId,
      }),
    )
    return
  }

  if (err instanceof SyntaxError && 'body' in err) {
    res.status(400).json(errorPayload('INVALID_JSON', 'Corpo JSON malformado.', { requestId }))
    return
  }

  if (
    typeof err === 'object' &&
    err !== null &&
    ('type' in err && (err as { type?: unknown }).type === 'entity.too.large')
  ) {
    res.status(413).json(errorPayload('PAYLOAD_TOO_LARGE', 'Envio acima do limite permitido.', { requestId }))
    return
  }

  if (err instanceof AppError) {
    if (err.status >= 500) {
      let detailSummary: string | undefined
      if (err.details !== undefined) {
        try {
          detailSummary = scrubLogText(JSON.stringify(err.details).slice(0, 600))
        } catch {
          detailSummary = scrubLogText(String(err.details).slice(0, 600))
        }
      }
      console.error(
        JSON.stringify({
          timestamp: new Date().toISOString(),
          level: 'error',
          requestId,
          code: err.code,
          status: err.status,
          message: scrubLogText(err.message),
          ...(detailSummary ? { details: detailSummary } : {}),
          stack: scrubLogText(err.stack),
        }),
      )
    }
    const safeMessage = err.expose ? err.message : 'Erro interno no servidor.'
    res.status(err.status).json(
      errorPayload(err.code, safeMessage, {
        details: err.expose ? err.details : undefined,
        requestId,
      }),
    )
    return
  }

  const rawMessage = err instanceof Error ? err.message : String(err)
  console.error(
    JSON.stringify({
      timestamp: new Date().toISOString(),
      level: 'error',
      requestId,
      code: 'INTERNAL_ERROR',
      message: scrubLogText(rawMessage),
      stack: err instanceof Error ? scrubLogText(err.stack) : undefined,
    }),
  )

  res.status(500).json(
    errorPayload('INTERNAL_ERROR', 'Erro interno no servidor. Se persistir, informe o código de suporte.', {
      requestId,
    }),
  )
}
