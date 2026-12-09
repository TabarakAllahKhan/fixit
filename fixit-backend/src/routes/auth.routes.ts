
// This files contains the routes for authentication related endpoints
import { createHash } from 'node:crypto';
import { Router, type NextFunction, type Request, type Response } from 'express';
import {
  changePassword,
  forgotPassword,
  login,
  logout,
  me,
  refresh,
  register,
  resetPassword,
  verifyResetCode,
} from '../controllers/auth.controller.js';
import { env } from '../config/env.js';
import { requireAuth } from '../middleware/auth.middleware.js';
import { rateLimit } from '../middleware/rateLimit.js';
import { validateBody } from '../middleware/validate.js';
import { passwordResetUnavailableError } from '../services/passwordReset.service.js';
import {
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  refreshTokenSchema,
  registerSchema,
  resetPasswordSchema,
  verifyResetCodeSchema,
} from '../validators/auth.validator.js';

export const authRouter = Router();

const authRateLimit = rateLimit({ name: 'auth', max: env.RATE_LIMIT_AUTH_MAX });

// Password reset has its own budgets on top of the shared auth one. The numbers
// are the approved ones; the per-email windows are one hour.
const HOUR_MS = 60 * 60 * 1000;

// Forgot-password only, per RATE_LIMIT_WINDOW_MS (60 s by default).
const forgotPasswordIpRateLimit = rateLimit({ name: 'pwreset-ip', max: 5 });

// Runs after validateBody, so the email is already normalised. It applies to
// unknown emails too (a 429 reveals nothing), and the key is hashed so no
// address sits in the limiter's memory.
function emailRateLimit(name: string, max: number) {
  return rateLimit({
    name,
    max,
    windowMs: HOUR_MS,
    key: (req) => createHash('sha256').update((req.body as { email: string }).email).digest('hex'),
  });
}

// One budget for both routes that test a code against an email.
const resetCodeEmailRateLimit = emailRateLimit('pwreset-verify-email', 10);

function requirePasswordResetEnabled(_req: Request, _res: Response, next: NextFunction): void {
  next(env.PASSWORD_RESET_HMAC_SECRET ? undefined : passwordResetUnavailableError());
}

authRouter.post('/register', authRateLimit, validateBody(registerSchema), register);
authRouter.post('/login', authRateLimit, validateBody(loginSchema), login);
authRouter.post('/refresh', authRateLimit, validateBody(refreshTokenSchema), refresh);
authRouter.post('/logout', authRateLimit, validateBody(refreshTokenSchema), logout);
authRouter.post(
  '/forgot-password',
  requirePasswordResetEnabled,
  authRateLimit,
  forgotPasswordIpRateLimit,
  validateBody(forgotPasswordSchema),
  emailRateLimit('pwreset-email', 3),
  forgotPassword,
);
authRouter.post(
  '/verify-reset-code',
  requirePasswordResetEnabled,
  authRateLimit,
  validateBody(verifyResetCodeSchema),
  resetCodeEmailRateLimit,
  verifyResetCode,
);
authRouter.post(
  '/reset-password',
  requirePasswordResetEnabled,
  authRateLimit,
  validateBody(resetPasswordSchema),
  resetCodeEmailRateLimit,
  resetPassword,
);
authRouter.post(
  '/change-password',
  requireAuth,
  authRateLimit,
  validateBody(changePasswordSchema),
  changePassword,
);
authRouter.get('/me', requireAuth, me);
