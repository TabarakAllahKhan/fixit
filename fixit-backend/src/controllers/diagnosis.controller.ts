import { unlink } from 'node:fs/promises';
import type { NextFunction, Request, Response } from 'express';
import * as diagnosisService from '../services/diagnosis.service.js';
import * as sessionService from '../services/session.service.js';
import { sendSuccess } from '../utils/apiResponse.js';
import { HttpError } from '../utils/httpError.js';
import type {
  CompleteSessionInput,
  ConfirmFixInput,
  CreateSessionInput,
  ListMessagesQuery,
  ListSessionsQuery,
  ReportMessageInput,
  ReportMessageParam,
  SendMessageInput,
  SessionIdParam,
} from '../validators/diagnosis.validator.js';
import { sendPhotoSchema } from '../validators/diagnosis.validator.js';

// Ownership always starts from the verified token. Never take a user id from
// the body, params or query.
function currentUserId(req: Request): string {
  if (!req.user) {
    throw new HttpError(401, 'UNAUTHORIZED', 'Authentication required');
  }
  return req.user.id;
}

export async function createSession(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const result = await sessionService.createSession(currentUserId(req), req.body as CreateSessionInput);
    sendSuccess(res, result, 201);
  } catch (error) {
    next(error);
  }
}

export async function listSessions(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const query = req.validatedQuery as ListSessionsQuery;
    const result = await sessionService.listSessions(currentUserId(req), query);
    sendSuccess(res, result);
  } catch (error) {
    next(error);
  }
}

export async function getSession(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const params = req.params as unknown as SessionIdParam;
    const result = await sessionService.getSessionById(currentUserId(req), params);
    sendSuccess(res, result);
  } catch (error) {
    next(error);
  }
}

export async function deleteSession(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const params = req.params as unknown as SessionIdParam;
    await diagnosisService.deleteSession(currentUserId(req), params);
    sendSuccess(res, { message: 'Diagnosis deleted' });
  } catch (error) {
    next(error);
  }
}

export async function listMessages(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const params = req.params as unknown as SessionIdParam;
    const query = req.validatedQuery as ListMessagesQuery;
    const result = await diagnosisService.listMessages(currentUserId(req), params, query);
    sendSuccess(res, result);
  } catch (error) {
    next(error);
  }
}

export async function sendMessage(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const params = req.params as unknown as SessionIdParam;
    const input = req.body as SendMessageInput;
    const result = await diagnosisService.sendMessage(currentUserId(req), params, input);
    sendSuccess(res, result, 201);
  } catch (error) {
    next(error);
  }
}

export async function generateInitialReply(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const params = req.params as unknown as SessionIdParam;
    const result = await diagnosisService.generateInitialReply(currentUserId(req), params);
    sendSuccess(res, result);
  } catch (error) {
    next(error);
  }
}

export async function confirmFix(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const params = req.params as unknown as SessionIdParam;
    const input = req.body as ConfirmFixInput;
    const result = await diagnosisService.confirmFix(currentUserId(req), params, input);
    sendSuccess(res, result);
  } catch (error) {
    next(error);
  }
}

export async function completeSession(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const params = req.params as unknown as SessionIdParam;
    const input = req.body as CompleteSessionInput;
    const result = await diagnosisService.completeSession(currentUserId(req), params, input);
    sendSuccess(res, result);
  } catch (error) {
    next(error);
  }
}

export async function reportMessage(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const params = req.params as unknown as ReportMessageParam;
    const input = req.body as ReportMessageInput;
    const result = await diagnosisService.reportMessage(currentUserId(req), params, input);
    sendSuccess(res, result, 201);
  } catch (error) {
    next(error);
  }
}

// Photo of the model sticker sent in the chat (multipart: `image` + `requestId`).
// The upload is validated here, not by route middleware, so the temporary file
// is always removed, including on a validation failure.
export async function sendPhoto(req: Request, res: Response, next: NextFunction): Promise<void> {
  const file = req.file;
  try {
    if (!file) {
      throw new HttpError(400, 'VALIDATION_ERROR', 'image: An image file is required');
    }
    const parsed = sendPhotoSchema.safeParse(req.body);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      throw new HttpError(400, 'VALIDATION_ERROR', `${issue?.path.join('.') || 'body'}: ${issue?.message ?? 'Invalid input'}`);
    }
    const params = req.params as unknown as SessionIdParam;
    const result = await diagnosisService.sendPhoto(currentUserId(req), params, parsed.data, file);
    sendSuccess(res, result, 201);
  } catch (error) {
    next(error);
  } finally {
    // The photo itself is never persisted; remove it after every attempt.
    if (file) {
      await unlink(file.path).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== 'ENOENT') console.warn('Failed to remove temporary chat photo', error);
      });
    }
  }
}
