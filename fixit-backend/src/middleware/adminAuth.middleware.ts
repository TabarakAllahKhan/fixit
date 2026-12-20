import type { NextFunction, Request, Response } from 'express';
import { prisma } from '../config/prisma.js';
import { verifyAdminToken } from '../services/adminToken.service.js';
import { sendError } from '../utils/apiResponse.js';

// Guards every /admin route except login. Verifies the admin JWT (admin secret
// and audience only), then loads the Admin row so a deleted admin or a token
// revoked by logout (tokenVersion mismatch) is rejected at once.
export async function requireAdmin(req: Request, res: Response, next: NextFunction): Promise<void> {
  const header = req.headers.authorization;

  if (!header) {
    sendError(res, 401, 'UNAUTHORIZED', 'Authentication required');
    return;
  }

  const [scheme, token] = header.split(' ');
  if (scheme?.toLowerCase() !== 'bearer' || !token) {
    sendError(res, 401, 'UNAUTHORIZED', 'Authorization header must use the Bearer scheme');
    return;
  }

  try {
    const payload = verifyAdminToken(token);
    const admin = await prisma.admin.findUnique({
      where: { id: payload.sub },
      select: { id: true, email: true, tokenVersion: true },
    });

    if (!admin || admin.tokenVersion !== payload.tv) {
      sendError(res, 401, 'UNAUTHORIZED', 'Invalid or expired admin token');
      return;
    }

    req.admin = { id: admin.id, email: admin.email };
    next();
  } catch (error) {
    next(error);
  }
}
