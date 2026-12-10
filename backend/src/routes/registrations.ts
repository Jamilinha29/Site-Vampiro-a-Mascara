import { Router } from 'express'
import { errorPayload } from '../services/errors.js'

export const registrationsRouter = Router()

registrationsRouter.post('/', (req, res) => {
  res
    .status(501)
    .json(errorPayload('NOT_IMPLEMENTED', 'Inscrição completa indisponível neste momento.', { requestId: req.requestId }))
})
