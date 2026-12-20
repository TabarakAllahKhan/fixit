import { Router, type NextFunction, type Request, type Response } from 'express';
import {
  getReport,
  listReports,
  login,
  logout,
  me,
  updateReportStatus,
} from '../controllers/admin.controller.js';
import { env } from '../config/env.js';
import { requireAdmin } from '../middleware/adminAuth.middleware.js';
import { rateLimit } from '../middleware/rateLimit.js';
import { validateBody, validateParams, validateQuery } from '../middleware/validate.js';
import { adminUnavailableError } from '../services/adminToken.service.js';
import {
  adminListReportsQuerySchema,
  adminLoginSchema,
  adminReportIdParamsSchema,
  adminUpdateReportStatusSchema,
} from '../validators/admin.validator.js';

export const adminRouter = Router();

function requireAdminEnabled(_req: Request, _res: Response, next: NextFunction): void {
  next(env.ADMIN_JWT_SECRET ? undefined : adminUnavailableError());
}

// Brute-force budget for the login route only; there is no admin registration.
const adminLoginRateLimit = rateLimit({ name: 'admin-login', max: Math.min(10, env.RATE_LIMIT_AUTH_MAX) });
const adminRateLimit = rateLimit({ name: 'admin', max: env.RATE_LIMIT_AUTH_MAX * 2 });

adminRouter.use(requireAdminEnabled);

adminRouter.post('/auth/login', adminLoginRateLimit, validateBody(adminLoginSchema), login);

// Everything below requires a valid admin token.
adminRouter.use(adminRateLimit, requireAdmin);

adminRouter.post('/auth/logout', logout);
adminRouter.get('/auth/me', me);
adminRouter.get('/reports', validateQuery(adminListReportsQuerySchema), listReports);
adminRouter.get('/reports/:id', validateParams(adminReportIdParamsSchema), getReport);
adminRouter.patch(
  '/reports/:id/status',
  validateParams(adminReportIdParamsSchema),
  validateBody(adminUpdateReportStatusSchema),
  updateReportStatus,
);
