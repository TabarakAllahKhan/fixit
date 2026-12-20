import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env.js';
import * as adminService from '../services/admin.service.js';
import { sendSuccess } from '../utils/apiResponse.js';
import type {
  AdminListReportsQuery,
  AdminLoginInput,
  AdminUpdateReportStatusInput,
} from '../validators/admin.validator.js';

export async function login(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const result = await adminService.loginAdmin(
      req.body as AdminLoginInput,
      env.ADMIN_ACCESS_TOKEN_TTL_SECONDS,
    );
    sendSuccess(res, result);
  } catch (error) {
    next(error);
  }
}

export async function logout(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    await adminService.logoutAdmin(req.admin!.id);
    sendSuccess(res, { message: 'Logged out.' });
  } catch (error) {
    next(error);
  }
}

export function me(req: Request, res: Response): void {
  sendSuccess(res, { admin: req.admin });
}

export async function listReports(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    sendSuccess(res, await adminService.listReports(req.validatedQuery as AdminListReportsQuery));
  } catch (error) {
    next(error);
  }
}

export async function getReport(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    sendSuccess(res, await adminService.getReport(req.params.id as string));
  } catch (error) {
    next(error);
  }
}

export async function updateReportStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { status } = req.body as AdminUpdateReportStatusInput;
    sendSuccess(res, await adminService.updateReportStatus(req.params.id as string, status));
  } catch (error) {
    next(error);
  }
}
