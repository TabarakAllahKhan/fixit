import { vi } from 'vitest';

// In-memory stand-in for the Prisma calls the password-reset flow makes. It
// honours the `where` conditions, so the conditional updates behave like the
// real atomic gates. Transactions run one at a time (standing in for the row
// lock) and roll back on failure. It does not prove PostgreSQL behaviour.

type Row = Record<string, unknown>;

export const db = {
  users: [] as Row[],
  codes: [] as Row[],
  tokens: [] as Row[],
};

function matches(row: Row, where: Row): boolean {
  return Object.entries(where).every(([key, condition]) => {
    const value = row[key];
    if (condition === null || typeof condition !== 'object') return value === condition;
    const { gt, lt } = condition as { gt?: Date | number; lt?: number };
    if (gt !== undefined) return (value as Date | number) > gt;
    if (lt !== undefined) return (value as number) < lt;
    return false;
  });
}

function update(rows: Row[], where: Row, data: Row): { count: number } {
  const hits = rows.filter((row) => matches(row, where));
  for (const row of hits) {
    for (const [key, value] of Object.entries(data)) {
      const increment = (value as { increment?: number } | null)?.increment;
      row[key] = increment === undefined ? value : (row[key] as number) + increment;
    }
  }
  return { count: hits.length };
}

let sequence = 0;
let queue: Promise<unknown> = Promise.resolve();

export const prisma = {
  user: {
    findUnique: vi.fn(),
    updateMany: vi.fn(),
  },
  passwordResetCode: {
    count: vi.fn(),
    create: vi.fn(),
    findFirst: vi.fn(),
    updateMany: vi.fn(),
  },
  refreshToken: { updateMany: vi.fn() },
  $queryRaw: vi.fn(),
  $transaction: vi.fn(),
};

export function resetFakeDb(): void {
  db.users.length = 0;
  db.codes.length = 0;
  db.tokens.length = 0;
  sequence = 0;
  queue = Promise.resolve();
  vi.clearAllMocks();

  prisma.user.findUnique.mockImplementation(async ({ where }: { where: Row }) => {
    const user = db.users.find((row) => matches(row, where));
    return user ? { ...user } : null;
  });
  prisma.user.updateMany.mockImplementation(async ({ where, data }: { where: Row; data: Row }) =>
    update(db.users, where, data),
  );
  prisma.passwordResetCode.count.mockImplementation(async ({ where }: { where: Row }) =>
    db.codes.filter((row) => matches(row, where)).length,
  );
  prisma.passwordResetCode.create.mockImplementation(async ({ data }: { data: Row }) => {
    sequence += 1;
    const row = { id: `code-${String(sequence).padStart(4, '0')}`, attempts: 0, usedAt: null, ...data };
    db.codes.push(row);
    return { ...row };
  });
  prisma.passwordResetCode.findFirst.mockImplementation(async ({ where }: { where: Row }) => {
    const row = db.codes
      .filter((candidate) => matches(candidate, where))
      .sort((a, b) => (b.createdAt as Date).getTime() - (a.createdAt as Date).getTime())[0];
    return row ? { ...row } : null;
  });
  prisma.passwordResetCode.updateMany.mockImplementation(async ({ where, data }: { where: Row; data: Row }) =>
    update(db.codes, where, data),
  );
  prisma.refreshToken.updateMany.mockImplementation(async ({ where, data }: { where: Row; data: Row }) =>
    update(db.tokens, where, data),
  );
  prisma.$queryRaw.mockResolvedValue([]);
  prisma.$transaction.mockImplementation((callback: (tx: typeof prisma) => Promise<unknown>) => {
    const run = queue.then(async () => {
      const snapshot = Object.values(db).map((rows) => rows.map((row) => ({ ...row })));
      try {
        return await callback(prisma);
      } catch (error) {
        Object.values(db).forEach((rows, index) => rows.splice(0, rows.length, ...snapshot[index]!));
        throw error;
      }
    });
    queue = run.catch(() => undefined);
    return run;
  });
}
