import jwt, { type JwtPayload } from 'jsonwebtoken';
import { env } from '../config/env.js';
import { HttpError } from '../utils/httpError.js';

// Admin tokens are fully separate from mobile-user tokens: their own secret,
// their own audience and their own `type`, so neither kind validates as the other.
const ADMIN_TOKEN_TYPE = 'admin-access';
const JWT_ALGORITHM = 'HS256';
const JWT_ISSUER = 'fixit-api';
const JWT_ADMIN_AUDIENCE = 'fixit-admin';

export type AdminTokenPayload = JwtPayload & {
  sub: string;
  type: typeof ADMIN_TOKEN_TYPE;
  tv: number;
};

export function adminUnavailableError(): HttpError {
  return new HttpError(503, 'ADMIN_UNAVAILABLE', 'Admin API is not configured');
}

function adminSecret(): string {
  if (!env.ADMIN_JWT_SECRET) throw adminUnavailableError();
  return env.ADMIN_JWT_SECRET;
}

export function signAdminToken(adminId: string, tokenVersion: number): string {
  return jwt.sign({ type: ADMIN_TOKEN_TYPE, tv: tokenVersion }, adminSecret(), {
    subject: adminId,
    expiresIn: env.ADMIN_ACCESS_TOKEN_TTL_SECONDS,
    issuer: JWT_ISSUER,
    audience: JWT_ADMIN_AUDIENCE,
    algorithm: JWT_ALGORITHM,
  });
}

export function verifyAdminToken(token: string): AdminTokenPayload {
  const secret = adminSecret();
  let payload: string | JwtPayload;

  try {
    payload = jwt.verify(token, secret, {
      algorithms: [JWT_ALGORITHM],
      issuer: JWT_ISSUER,
      audience: JWT_ADMIN_AUDIENCE,
    });
  } catch {
    throw new HttpError(401, 'UNAUTHORIZED', 'Invalid or expired admin token');
  }

  if (
    typeof payload === 'string' ||
    payload.type !== ADMIN_TOKEN_TYPE ||
    typeof payload.sub !== 'string' ||
    typeof payload.tv !== 'number'
  ) {
    throw new HttpError(401, 'UNAUTHORIZED', 'Invalid or expired admin token');
  }

  return payload as AdminTokenPayload;
}
