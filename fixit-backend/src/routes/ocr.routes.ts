import { Router, type NextFunction, type Request, type Response } from 'express';
import { env } from '../config/env.js';
import { scanErrorCode, scanStickerImage } from '../controllers/ocr.controller.js';
import { requireAuth } from '../middleware/auth.middleware.js';
import { rateLimit } from '../middleware/rateLimit.js';
import { uploadImage, validateImageFile } from '../middleware/upload.js';
import { sendError } from '../utils/apiResponse.js';

export const ocrRouter = Router();

// OCR is comparatively expensive, so it reuses the configured auth write budget.
// Authentication runs first so anonymous callers cannot spend a bucket.
const ocrRateLimit = rateLimit({
  name: 'ocr-scan',
  max: env.RATE_LIMIT_AUTH_MAX,
  key: (req) => req.user?.id ?? req.ip ?? 'unknown',
});

// Sticker OCR has its own bucket (same budget) so it never consumes error-code scans.
const stickerRateLimit = rateLimit({
  name: 'ocr-sticker',
  max: env.RATE_LIMIT_AUTH_MAX,
  key: (req) => req.user?.id ?? req.ip ?? 'unknown',
});

// Checked before the upload is parsed, so a disabled feature never writes a file.
function requireStickerOcrEnabled(_req: Request, res: Response, next: NextFunction): void {
  if (!env.OCR_STICKER_ENABLED) {
    sendError(res, 503, 'OCR_STICKER_DISABLED', 'Sticker scanning is not available right now. Please enter the details manually.');
    return;
  }
  next();
}

ocrRouter.post('/error-code', requireAuth, ocrRateLimit, uploadImage, validateImageFile, scanErrorCode);
ocrRouter.post(
  '/sticker',
  requireAuth,
  requireStickerOcrEnabled,
  stickerRateLimit,
  uploadImage,
  validateImageFile,
  scanStickerImage,
);
