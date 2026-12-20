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
  reportMessage,
  sendMessage,
  sendPhoto,
} from '../controllers/diagnosis.controller.js';
import { env } from '../config/env.js';
import { uploadImage, validateImageFile } from '../middleware/upload.js';
import { sendError } from '../utils/apiResponse.js';
import { requireAuth } from '../middleware/auth.middleware.js';
import type { NextFunction, Request, Response } from 'express';
import { rateLimit } from '../middleware/rateLimit.js';
import { validateBody, validateParams, validateQuery } from '../middleware/validate.js';
import {
  completeSessionSchema,
  confirmFixSchema,
  createSessionSchema,
  listMessagesQuerySchema,
  listSessionsQuerySchema,
  reportMessageParamSchema,
  reportMessageSchema,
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
// Photo of the model sticker. Shares the message-turn rate limit. The sticker
// reader must be enabled; checked before the upload is parsed so a disabled
// feature never writes a file.
function requireStickerReaderEnabled(_req: Request, res: Response, next: NextFunction): void {
  if (!env.OCR_STICKER_ENABLED) {
    sendError(res, 503, 'OCR_STICKER_DISABLED', 'Photo reading is not available right now. Please type the model number instead.');
    return;
  }
  next();
}
diagnosisRouter.post(
  '/:id/photos',
  requireAuth,
  messageRateLimit,
  validateParams(sessionIdParamSchema),
  requireStickerReaderEnabled,
  uploadImage,
  validateImageFile,
  sendPhoto,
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
// Report one assistant reply. Writes one row, so it shares the write rate limit.
diagnosisRouter.post(
  '/:id/messages/:messageId/report',
  requireAuth,
  writeRateLimit,
  validateParams(reportMessageParamSchema),
  validateBody(reportMessageSchema),
  reportMessage,
);
