import { Router } from 'express';
import {
  completeSession,
  confirmFix,
  createSession,
  deleteSession,
  generateInitialReply,
  getSession,
  listMessages,
  listSessions,
  sendMessage,
} from '../controllers/diagnosis.controller.js';
import { env } from '../config/env.js';
import { requireAuth } from '../middleware/auth.middleware.js';
import { rateLimit } from '../middleware/rateLimit.js';
import { validateBody, validateParams, validateQuery } from '../middleware/validate.js';
import {
  completeSessionSchema,
  confirmFixSchema,
  createSessionSchema,
  listMessagesQuerySchema,
  listSessionsQuerySchema,
  sendMessageSchema,
  sessionIdParamSchema,
} from '../validators/diagnosis.validator.js';

export const diagnosisRouter = Router();

const messageRateLimit = rateLimit({
  name: 'diagnosis-message',
  max: env.RATE_LIMIT_MESSAGE_MAX,
  key: (req) => req.user?.id ?? req.ip ?? 'unknown',
});

const writeRateLimit = rateLimit({
  name: 'diagnosis-write',
  max: env.RATE_LIMIT_AUTH_MAX,
  key: (req) => req.user?.id ?? req.ip ?? 'unknown',
});

// Authentication runs before request validation so an unauthenticated caller
// cannot probe the validation rules.
diagnosisRouter.post('/', requireAuth, validateBody(createSessionSchema), createSession);
diagnosisRouter.get('/', requireAuth, validateQuery(listSessionsQuerySchema), listSessions);
diagnosisRouter.get('/:id', requireAuth, validateParams(sessionIdParamSchema), getSession);
diagnosisRouter.delete(
  '/:id',
  requireAuth,
  writeRateLimit,
  validateParams(sessionIdParamSchema),
  deleteSession,
);
diagnosisRouter.get(
  '/:id/messages',
  requireAuth,
  validateParams(sessionIdParamSchema),
  validateQuery(listMessagesQuerySchema),
  listMessages,
);
diagnosisRouter.post(
  '/:id/messages',
  requireAuth,
  messageRateLimit,
  validateParams(sessionIdParamSchema),
  validateBody(sendMessageSchema),
  sendMessage,
);
// First AI reply to the initial USER message persisted by POST /diagnosis. No
// body; idempotent per session. Shares the message-turn rate limit because it
// runs the same AI turn.
diagnosisRouter.post(
  '/:id/initial-reply',
  requireAuth,
  messageRateLimit,
  validateParams(sessionIdParamSchema),
  generateInitialReply,
);
diagnosisRouter.post(
  '/:id/confirm',
  requireAuth,
  validateParams(sessionIdParamSchema),
  validateBody(confirmFixSchema),
  confirmFix,
);
diagnosisRouter.post(
  '/:id/complete',
  requireAuth,
  validateParams(sessionIdParamSchema),
  validateBody(completeSessionSchema),
  completeSession,
);
