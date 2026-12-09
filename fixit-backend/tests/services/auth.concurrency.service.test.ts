import { beforeEach, describe, expect, it, vi } from 'vitest';

// DB-free checks of operation ORDER and failure handling in login, refresh and
// changePassword. A recording fake stands in for Prisma; it proves what the
// service asks the database to do, not what PostgreSQL does with it (that is
// covered by tests/db/auth-concurrency.integration.test.ts).

const state = vi.hoisted(() => ({
  ops: [] as string[],
  inTransaction: false,
  bcryptInsideTransaction: [] as string[],
  lockRows: [] as Array<Record<string, unknown>>,
  lockCalls: [] as Array<{ sql: string; values: unknown[] }>,
  storedUser: null as null | Record<string, unknown>,
  storedToken: null as null | Record<string, unknown>,
  rotationCount: 1,
  userUpdateCount: 1,
  verifyResult: true,
  writes: [] as Array<{ op: string; args: unknown }>,
}));

vi.mock('../../src/config/prisma.js', () => {
  const record = (op: string, args?: unknown) => {
    state.ops.push(op);
    state.writes.push({ op, args });
  };

  const tx = {
    $queryRaw: vi.fn(async (strings: TemplateStringsArray, ...values: unknown[]) => {
      const sql = strings.join('?').replace(/\s+/g, ' ').trim();
      state.ops.push(`raw:${/FOR (NO KEY UPDATE|SHARE)/.exec(sql)?.[0] ?? 'NO LOCK'}`);
      state.lockCalls.push({ sql, values });
      return state.lockRows;
    }),
    user: {
      updateMany: vi.fn(async (args: unknown) => {
        record('tx.user.updateMany', args);
        return { count: state.userUpdateCount };
      }),
    },
    passwordResetCode: {
      updateMany: vi.fn(async (args: unknown) => {
        record('tx.passwordResetCode.updateMany', args);
        return { count: 1 };
      }),
    },
    refreshToken: {
      updateMany: vi.fn(async (args: unknown) => {
        record('tx.refreshToken.updateMany', args);
        return { count: state.rotationCount };
      }),
      create: vi.fn(async (args: unknown) => {
        record('tx.refreshToken.create', args);
        return {};
      }),
    },
  };

  const prisma = {
    user: {
      findUnique: vi.fn(async () => {
        state.ops.push('user.findUnique');
        return state.storedUser;
      }),
    },
    refreshToken: {
      findUnique: vi.fn(async () => {
        state.ops.push('refreshToken.findUnique');
        return state.storedToken;
      }),
      updateMany: vi.fn(async (args: unknown) => {
        record('refreshToken.updateMany(outside)', args);
        return { count: 1 };
      }),
      create: vi.fn(async (args: unknown) => {
        record('refreshToken.create(outside)', args);
        return {};
      }),
    },
    $transaction: vi.fn(async (callback: (client: typeof tx) => Promise<unknown>) => {
      state.ops.push('tx:begin');
      state.inTransaction = true;
      try {
        const result = await callback(tx);
        state.ops.push('tx:commit');
        return result;
      } catch (error) {
        state.ops.push('tx:rollback');
        throw error;
      } finally {
        state.inTransaction = false;
      }
    }),
  };

  return { prisma };
});

vi.mock('../../src/services/password.service.js', () => ({
  verifyPassword: vi.fn(async () => {
    state.ops.push('bcrypt.verify');
    if (state.inTransaction) state.bcryptInsideTransaction.push('verify');
    return state.verifyResult;
  }),
  hashPassword: vi.fn(async (password: string) => {
    state.ops.push('bcrypt.hash');
    if (state.inTransaction) state.bcryptInsideTransaction.push('hash');
    return `hashed:${password}`;
  }),
}));

import { prisma } from '../../src/config/prisma.js';
import { changePassword, login, refresh } from '../../src/services/auth.service.js';

const NOW = new Date('2026-12-09T00:00:00.000Z');
const USER = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'person@example.com',
  username: 'person',
  passwordHash: 'stored-hash',
  createdAt: NOW,
  updatedAt: NOW,
};

beforeEach(() => {
  vi.clearAllMocks();
  state.ops.length = 0;
  state.writes.length = 0;
  state.lockCalls.length = 0;
  state.bcryptInsideTransaction.length = 0;
  state.inTransaction = false;
  state.rotationCount = 1;
  state.userUpdateCount = 1;
  state.verifyResult = true;
  state.storedUser = { ...USER };
  state.lockRows = [{ passwordHash: USER.passwordHash }];
  state.storedToken = {
    id: 'token-1',
    userId: USER.id,
    familyId: 'family-1',
    expiresAt: new Date(Date.now() + 60_000),
    revokedAt: null,
  };
});

const wroteAfterBegin = () => state.ops.slice(state.ops.indexOf('tx:begin'));

describe('login', () => {
  const credentials = { email: USER.email, password: 'correct-password' } as never;

  it('verifies with bcrypt first, then locks the user row FOR SHARE before creating the token', async () => {
    const result = await login(credentials);

    expect(state.ops).toEqual([
      'user.findUnique',
      'bcrypt.verify',
      'tx:begin',
      'raw:FOR SHARE',
      'tx.refreshToken.create',
      'tx:commit',
    ]);
    expect(state.lockCalls[0]!.values).toEqual([USER.id]);
    expect(state.lockCalls[0]!.sql).toContain('FROM "User"');
    expect(state.bcryptInsideTransaction).toEqual([]);
    expect(result.user).toEqual({
      id: USER.id,
      email: USER.email,
      username: USER.username,
      createdAt: NOW,
      updatedAt: NOW,
    });
    expect(result.tokens.refreshToken).toEqual(expect.any(String));
    expect(prisma.refreshToken.create).not.toHaveBeenCalled();
  });

  it('refuses to issue a token when the password changed after bcrypt verified it', async () => {
    state.lockRows = [{ passwordHash: 'a-newer-hash' }];

    await expect(login(credentials)).rejects.toMatchObject({
      statusCode: 401,
      code: 'INVALID_CREDENTIALS',
    });

    expect(state.ops).toEqual([
      'user.findUnique',
      'bcrypt.verify',
      'tx:begin',
      'raw:FOR SHARE',
      'tx:rollback',
    ]);
  });

  it('refuses to issue a token when the account was deleted after bcrypt verified it', async () => {
    state.lockRows = [];

    await expect(login(credentials)).rejects.toMatchObject({ statusCode: 401, code: 'INVALID_CREDENTIALS' });
    expect(state.ops).not.toContain('tx.refreshToken.create');
  });

  it('opens no transaction for a wrong password or an unknown account', async () => {
    state.verifyResult = false;
    await expect(login(credentials)).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });
    expect(prisma.$transaction).not.toHaveBeenCalled();

    state.storedUser = null;
    await expect(login(credentials)).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});

describe('refresh', () => {
  it('takes FOR SHARE on the user row as the first statement of the rotation transaction', async () => {
    const tokens = await refresh('raw-refresh-token');

    expect(state.ops).toEqual([
      'refreshToken.findUnique',
      'tx:begin',
      'raw:FOR SHARE',
      'tx.refreshToken.updateMany',
      'tx.refreshToken.create',
      'tx:commit',
    ]);
    expect(state.lockCalls[0]!.values).toEqual([USER.id]);
    expect(tokens).toMatchObject({ tokenType: 'Bearer', refreshToken: expect.any(String) });
  });

  it('keeps the conditional rotation: revoke only a live token, then create the successor', async () => {
    await refresh('raw-refresh-token');

    const revoke = state.writes.find((write) => write.op === 'tx.refreshToken.updateMany')!.args as {
      where: Record<string, unknown>;
      data: Record<string, unknown>;
    };
    expect(revoke.where).toMatchObject({ id: 'token-1', revokedAt: null });
    expect(revoke.data.revokedAt).toBeInstanceOf(Date);

    const created = state.writes.find((write) => write.op === 'tx.refreshToken.create')!.args as {
      data: Record<string, unknown>;
    };
    expect(created.data).toMatchObject({ userId: USER.id, familyId: 'family-1' });
  });

  it('still rejects a lost rotation with REFRESH_TOKEN_REUSED and revokes the family afterwards', async () => {
    state.rotationCount = 0;

    await expect(refresh('raw-refresh-token')).rejects.toMatchObject({
      statusCode: 401,
      code: 'REFRESH_TOKEN_REUSED',
    });

    expect(state.ops).toEqual([
      'refreshToken.findUnique',
      'tx:begin',
      'raw:FOR SHARE',
      'tx.refreshToken.updateMany',
      'tx:commit',
      'refreshToken.updateMany(outside)',
    ]);
    const familyRevoke = state.writes.at(-1)!.args as { where: Record<string, unknown> };
    expect(familyRevoke.where).toMatchObject({ familyId: 'family-1', revokedAt: null });
  });

  it('opens no transaction for an unknown, revoked or expired token', async () => {
    state.storedToken = null;
    await expect(refresh('x')).rejects.toMatchObject({ code: 'INVALID_REFRESH_TOKEN' });

    state.storedToken = { id: 'token-1', userId: USER.id, familyId: 'family-1', expiresAt: new Date(Date.now() + 1000), revokedAt: NOW };
    await expect(refresh('x')).rejects.toMatchObject({ code: 'REFRESH_TOKEN_REUSED' });

    state.storedToken = { id: 'token-1', userId: USER.id, familyId: 'family-1', expiresAt: new Date(Date.now() - 1000), revokedAt: null };
    await expect(refresh('x')).rejects.toMatchObject({ code: 'INVALID_REFRESH_TOKEN' });

    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});

describe('changePassword', () => {
  const input = { currentPassword: 'old-password', newPassword: 'new-password' } as never;

  it('locks and re-reads the user row, then updates the user, the reset codes and the tokens', async () => {
    await changePassword(USER.id, input);

    expect(state.ops).toEqual([
      'user.findUnique',
      'bcrypt.verify',
      'bcrypt.hash',
      'tx:begin',
      'raw:FOR NO KEY UPDATE',
      'tx.user.updateMany',
      'tx.passwordResetCode.updateMany',
      'tx.refreshToken.updateMany',
      'tx:commit',
    ]);
    expect(state.lockCalls[0]!.values).toEqual([USER.id]);
    expect(state.lockCalls[0]!.sql).toContain('"passwordHash"');
    expect(state.bcryptInsideTransaction).toEqual([]);
  });

  it('writes the new hash and keeps the existing token revocation', async () => {
    await changePassword(USER.id, input);

    const user = state.writes.find((write) => write.op === 'tx.user.updateMany')!.args;
    expect(user).toEqual({ where: { id: USER.id }, data: { passwordHash: 'hashed:new-password' } });

    const tokens = state.writes.find((write) => write.op === 'tx.refreshToken.updateMany')!.args as {
      where: unknown;
      data: Record<string, unknown>;
    };
    expect(tokens.where).toEqual({ userId: USER.id, revokedAt: null });
    expect(tokens.data.revokedAt).toBeInstanceOf(Date);
  });

  it('marks only unused reset codes of this user as used', async () => {
    await changePassword(USER.id, input);

    const codes = state.writes.find((write) => write.op === 'tx.passwordResetCode.updateMany')!.args as {
      where: unknown;
      data: Record<string, unknown>;
    };
    expect(codes.where).toEqual({ userId: USER.id, usedAt: null });
    expect(Object.keys(codes.data)).toEqual(['usedAt']);
    expect(codes.data.usedAt).toBeInstanceOf(Date);
  });

  it('rejects with 401 INVALID_CREDENTIALS and writes nothing when the hash changed after verification', async () => {
    state.lockRows = [{ passwordHash: 'changed-by-someone-else' }];

    await expect(changePassword(USER.id, input)).rejects.toMatchObject({
      statusCode: 401,
      code: 'INVALID_CREDENTIALS',
      message: 'Current password is incorrect',
    });

    expect(wroteAfterBegin()).toEqual(['tx:begin', 'raw:FOR NO KEY UPDATE', 'tx:rollback']);
    expect(state.writes).toEqual([]);
  });

  it('rejects with 401 UNAUTHORIZED when the account disappeared before the lock', async () => {
    state.lockRows = [];

    await expect(changePassword(USER.id, input)).rejects.toMatchObject({
      statusCode: 401,
      code: 'UNAUTHORIZED',
    });
    expect(state.writes).toEqual([]);
  });

  it('keeps the 401 UNAUTHORIZED and rolls back when the update matches no row', async () => {
    state.userUpdateCount = 0;

    await expect(changePassword(USER.id, input)).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    expect(state.ops.at(-1)).toBe('tx:rollback');
    expect(state.ops).not.toContain('tx.refreshToken.updateMany');
  });

  it('opens no transaction for a wrong current password or an unchanged password', async () => {
    state.verifyResult = false;
    await expect(changePassword(USER.id, input)).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });

    state.verifyResult = true;
    await expect(
      changePassword(USER.id, { currentPassword: 'same-password', newPassword: 'same-password' } as never),
    ).rejects.toMatchObject({ statusCode: 400, code: 'PASSWORD_UNCHANGED' });

    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('opens no transaction for an unknown account', async () => {
    state.storedUser = null;

    await expect(changePassword(USER.id, input)).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
