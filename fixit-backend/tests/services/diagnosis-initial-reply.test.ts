import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MessageRole, Prisma, SessionStatus } from '../../src/generated/prisma/client.js';
import { HttpError } from '../../src/utils/httpError.js';

// POST /diagnosis/:id/initial-reply: the first AI reply to the USER message
// persisted by POST /diagnosis. Prisma and the AI orchestrator are mocked; no
// database, network or provider call is made.

const { prisma, runDiagnosisTurnMock, searchErrorCodesMock, searchReplacementPartsMock } = vi.hoisted(() => ({
  prisma: {
    diagnosisSession: {
      findFirst: vi.fn(),
      updateMany: vi.fn(),
      findUnique: vi.fn(),
    },
    message: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
    },
    $transaction: vi.fn(),
  },
  runDiagnosisTurnMock: vi.fn(),
  searchErrorCodesMock: vi.fn(),
  searchReplacementPartsMock: vi.fn(),
}));

vi.mock('../../src/config/prisma.js', () => ({ prisma }));
vi.mock('../../src/services/ai/orchestrator.js', () => ({ runDiagnosisTurn: runDiagnosisTurnMock }));
vi.mock('../../src/services/parts.service.js', () => ({ searchReplacementParts: searchReplacementPartsMock }));
vi.mock('../../src/services/knowledge.service.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/services/knowledge.service.js')>();
  return { ...actual, searchErrorCodes: searchErrorCodesMock };
});

import { generateInitialReply, sendMessage } from '../../src/services/diagnosis.service.js';

const sessionId = '00000000-0000-7000-8000-000000000001';
const initialId = '00000000-0000-7000-8000-0000000000d1';
const initialContent = 'Samsung, model RT21M6215SG/AA\nError code: 4C\nThe fridge side is not cooling.';

function openSession(overrides: Record<string, unknown> = {}) {
  return {
    id: sessionId,
    status: SessionStatus.OPEN,
    context: null,
    errorCode: '4C',
    symptom: 'The fridge side is not cooling.',
    updatedAt: new Date('2026-11-29T00:00:00.000Z'),
    appliance: { brand: 'Samsung', modelNumber: 'RT21M6215SG/AA' },
    ...overrides,
  };
}

function initialRow(overrides: Record<string, unknown> = {}) {
  return {
    id: initialId,
    sessionId,
    role: MessageRole.USER,
    content: initialContent,
    createdAt: new Date('2026-11-29T00:00:00.000Z'),
    metadata: null,
    clientRequestId: null,
    ...overrides,
  };
}

function assistantRow(id = '00000000-0000-7000-8000-0000000000d2') {
  return {
    id,
    sessionId,
    role: MessageRole.ASSISTANT,
    content: 'Let us check the fridge airflow first.',
    createdAt: new Date('2026-11-29T00:00:01.000Z'),
    metadata: {
      kind: 'ASSISTANT_TURN',
      requestId: initialId,
      progress: { status: 'OPEN', verdict: null, outcome: 'NEEDS_CLARIFICATION' },
      knowledge: { unverified: false, errorCodes: [], repairSteps: [] },
      citations: [],
    },
  };
}

function orchestratorResult() {
  return {
    reply: 'Let us check the fridge airflow first.',
    progress: { status: 'OPEN' as const, verdict: null, outcome: 'NEEDS_CLARIFICATION' as const },
    knowledge: { unverified: false, errorCodes: [], repairSteps: [] },
    citations: [],
    nextContext: { suspectedComponents: [], diagnosticFacts: [], currentOutcome: 'NEEDS_CLARIFICATION' as const },
    issueFixChallenge: false,
  };
}

type FindManyArgs = { where: Record<string, unknown>; select: Record<string, unknown> };

// The initial-state lookup is the only findMany that selects clientRequestId.
let conversationRows: ReturnType<typeof initialRow>[] = [];
let storedReply: ReturnType<typeof assistantRow> | null = null;

beforeEach(() => {
  vi.clearAllMocks();
  conversationRows = [initialRow()];
  storedReply = null;
  prisma.$transaction.mockImplementation(async (callback: (client: typeof prisma) => unknown) => callback(prisma));
  prisma.diagnosisSession.findFirst.mockResolvedValue(openSession());
  prisma.diagnosisSession.updateMany.mockResolvedValue({ count: 1 });
  prisma.diagnosisSession.findUnique.mockResolvedValue({ status: SessionStatus.OPEN });
  prisma.message.findMany.mockImplementation(async (args: FindManyArgs) => {
    if (args.select.clientRequestId) return conversationRows;
    // History and restriction loads must never include the message being answered.
    expect(args.where.id).toEqual({ not: initialId });
    return [];
  });
  prisma.message.findFirst.mockImplementation(async () => storedReply);
  prisma.message.create.mockImplementation(async ({ data }: { data: { role: MessageRole } }) => {
    if (data.role !== MessageRole.ASSISTANT) throw new Error('initial reply must never write a USER message');
    return assistantRow();
  });
  searchErrorCodesMock.mockResolvedValue({ unverified: false, errorCodes: [], repairSteps: [] });
  searchReplacementPartsMock.mockResolvedValue({ note: 'disabled', candidates: [] });
  runDiagnosisTurnMock.mockResolvedValue(orchestratorResult());
});

describe('generateInitialReply', () => {
  it('answers the persisted initial USER message and writes only one ASSISTANT message', async () => {
    const turn = await generateInitialReply('user-1', { id: sessionId });

    expect(runDiagnosisTurnMock).toHaveBeenCalledTimes(1);
    const input = runDiagnosisTurnMock.mock.calls[0]![0] as { userContent: string; history: unknown[] };
    expect(input.userContent).toBe(initialContent);
    expect(input.history).toEqual([]);

    expect(prisma.message.create).toHaveBeenCalledTimes(1);
    expect(prisma.message.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          sessionId,
          role: MessageRole.ASSISTANT,
          // The initial message id keys the reply: the unique index admits one.
          clientRequestId: initialId,
          metadata: expect.objectContaining({ requestId: initialId }),
        }),
      }),
    );
    expect(turn.userMessage).toMatchObject({ id: initialId, role: MessageRole.USER, content: initialContent });
    expect(turn.assistantMessage.role).toBe(MessageRole.ASSISTANT);
    expect(turn.progress.outcome).toBe('NEEDS_CLARIFICATION');
  });

  it('checks ownership through the session lookup', async () => {
    prisma.diagnosisSession.findFirst.mockResolvedValue(null);

    await expect(generateInitialReply('intruder', { id: sessionId })).rejects.toMatchObject({
      statusCode: 404,
      code: 'SESSION_NOT_FOUND',
    });
    expect(prisma.diagnosisSession.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: sessionId, userId: 'intruder' } }),
    );
    expect(runDiagnosisTurnMock).not.toHaveBeenCalled();
  });

  it('returns an already persisted first reply without provider work or writes', async () => {
    storedReply = assistantRow();
    conversationRows = [initialRow(), initialRow({ id: storedReply.id, role: MessageRole.ASSISTANT })];

    const turn = await generateInitialReply('user-1', { id: sessionId });

    expect(turn.assistantMessage.id).toBe(storedReply.id);
    expect(turn.userMessage.id).toBe(initialId);
    expect(runDiagnosisTurnMock).not.toHaveBeenCalled();
    expect(prisma.message.create).not.toHaveBeenCalled();
    expect(prisma.message.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { sessionId, clientRequestId: initialId, role: MessageRole.ASSISTANT },
      }),
    );
  });

  it('still returns the stored first reply after the session was closed', async () => {
    storedReply = assistantRow();
    prisma.diagnosisSession.findFirst.mockResolvedValue(openSession({ status: SessionStatus.COMPLETED }));

    const turn = await generateInitialReply('user-1', { id: sessionId });
    expect(turn.assistantMessage.id).toBe(storedReply.id);
  });

  it('refuses once normal conversation turns exist without a first reply', async () => {
    conversationRows = [
      initialRow(),
      initialRow({ id: '00000000-0000-7000-8000-0000000000e1', clientRequestId: '00000000-0000-4000-8000-0000000000a1' }),
    ];

    await expect(generateInitialReply('user-1', { id: sessionId })).rejects.toMatchObject({
      statusCode: 409,
      code: 'INITIAL_REPLY_NOT_AVAILABLE',
    });
    expect(runDiagnosisTurnMock).not.toHaveBeenCalled();
    expect(prisma.message.create).not.toHaveBeenCalled();
  });

  it.each([
    ['no messages', []],
    ['a first message that came from /messages', [initialRow({ clientRequestId: '00000000-0000-4000-8000-0000000000a1' })]],
    ['an ASSISTANT first message', [initialRow({ role: MessageRole.ASSISTANT })]],
  ])('refuses a session with %s', async (_label, rows) => {
    conversationRows = rows as ReturnType<typeof initialRow>[];

    await expect(generateInitialReply('user-1', { id: sessionId })).rejects.toMatchObject({
      code: 'INITIAL_REPLY_NOT_AVAILABLE',
    });
    expect(runDiagnosisTurnMock).not.toHaveBeenCalled();
  });

  it('refuses a closed session that has no first reply', async () => {
    prisma.diagnosisSession.findFirst.mockResolvedValue(openSession({ status: SessionStatus.COMPLETED }));

    await expect(generateInitialReply('user-1', { id: sessionId })).rejects.toMatchObject({ code: 'SESSION_CLOSED' });
    expect(runDiagnosisTurnMock).not.toHaveBeenCalled();
  });

  it('persists nothing when the provider fails, and a retry generates exactly one reply', async () => {
    runDiagnosisTurnMock.mockRejectedValueOnce(new HttpError(503, 'AI_PROVIDER_UNAVAILABLE', 'AI provider is unavailable'));

    await expect(generateInitialReply('user-1', { id: sessionId })).rejects.toMatchObject({
      code: 'AI_PROVIDER_UNAVAILABLE',
    });
    expect(prisma.message.create).not.toHaveBeenCalled();
    expect(prisma.diagnosisSession.updateMany).not.toHaveBeenCalled();

    const turn = await generateInitialReply('user-1', { id: sessionId });
    expect(turn.assistantMessage.role).toBe(MessageRole.ASSISTANT);
    expect(runDiagnosisTurnMock).toHaveBeenCalledTimes(2);
    expect(prisma.message.create).toHaveBeenCalledTimes(1);
  });

  it('returns the stored reply on a retry after the client lost the first response', async () => {
    await generateInitialReply('user-1', { id: sessionId });
    storedReply = assistantRow();

    const retried = await generateInitialReply('user-1', { id: sessionId });

    expect(retried.assistantMessage.id).toBe(storedReply.id);
    expect(runDiagnosisTurnMock).toHaveBeenCalledTimes(1);
    expect(prisma.message.create).toHaveBeenCalledTimes(1);
  });

  it('shares one in-flight provider call for concurrent requests in this process', async () => {
    let resolveTurn: (value: ReturnType<typeof orchestratorResult>) => void = () => undefined;
    runDiagnosisTurnMock.mockReturnValueOnce(
      new Promise<ReturnType<typeof orchestratorResult>>((resolve) => {
        resolveTurn = resolve;
      }),
    );

    const first = generateInitialReply('user-1', { id: sessionId });
    const second = generateInitialReply('user-1', { id: sessionId });
    await vi.waitFor(() => expect(runDiagnosisTurnMock).toHaveBeenCalledTimes(1));
    resolveTurn(orchestratorResult());

    const [a, b] = await Promise.all([first, second]);
    expect(a).toBe(b);
    expect(runDiagnosisTurnMock).toHaveBeenCalledTimes(1);
    expect(prisma.message.create).toHaveBeenCalledTimes(1);
  });

  it('returns the winner when another process persisted the reply inside the transaction window', async () => {
    // The winner committed between this request's checks and its transaction.
    let lookups = 0;
    prisma.message.findFirst.mockImplementation(async () => (++lookups === 1 ? null : assistantRow('winner-id')));

    const turn = await generateInitialReply('user-1', { id: sessionId });

    expect(turn.assistantMessage.id).toBe('winner-id');
    expect(prisma.diagnosisSession.updateMany).not.toHaveBeenCalled();
    expect(prisma.message.create).not.toHaveBeenCalled();
  });

  it('returns the winner when it loses the session claim to a concurrent process', async () => {
    prisma.diagnosisSession.updateMany.mockResolvedValueOnce({ count: 0 });
    let lookups = 0;
    // Pre-check and in-transaction check see nothing; the post-conflict lookup sees the winner.
    prisma.message.findFirst.mockImplementation(async () => (++lookups <= 2 ? null : assistantRow('winner-id')));

    const turn = await generateInitialReply('user-1', { id: sessionId });

    expect(turn.assistantMessage.id).toBe('winner-id');
    expect(prisma.message.create).not.toHaveBeenCalled();
  });

  it('surfaces SESSION_CONFLICT when the claim is lost to a normal turn, not a first reply', async () => {
    prisma.diagnosisSession.updateMany.mockResolvedValueOnce({ count: 0 });

    await expect(generateInitialReply('user-1', { id: sessionId })).rejects.toMatchObject({ code: 'SESSION_CONFLICT' });
    expect(prisma.message.create).not.toHaveBeenCalled();
  });

  it('returns the winner when the unique index rejects a duplicate reply', async () => {
    let lookups = 0;
    prisma.message.findFirst.mockImplementation(async () => (++lookups <= 2 ? null : assistantRow('winner-id')));
    prisma.message.create.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError('Unique constraint failed', { code: 'P2002', clientVersion: 'test' }),
    );

    const turn = await generateInitialReply('user-1', { id: sessionId });
    expect(turn.assistantMessage.id).toBe('winner-id');
  });
});

describe('sendMessage after the refactor', () => {
  it('still persists a new USER message with the requestId and includes full history', async () => {
    const requestId = '00000000-0000-4000-8000-0000000000a1';
    prisma.message.findMany.mockResolvedValue([]);
    prisma.message.create.mockImplementation(async ({ data }: { data: { role: MessageRole } }) =>
      data.role === MessageRole.ASSISTANT
        ? { ...assistantRow(), metadata: { ...assistantRow().metadata, requestId } }
        : initialRow({ id: '00000000-0000-7000-8000-0000000000e1', content: 'Follow-up' }),
    );

    const turn = await sendMessage('user-1', { id: sessionId }, { requestId, content: 'Follow-up' });

    expect(prisma.message.create).toHaveBeenCalledTimes(2);
    expect(prisma.message.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ role: MessageRole.USER, content: 'Follow-up', clientRequestId: requestId }),
      }),
    );
    // No message is excluded from history on the normal path.
    for (const [args] of prisma.message.findMany.mock.calls as [FindManyArgs][]) {
      expect(args.where).not.toHaveProperty('id');
    }
    expect(turn.userMessage.content).toBe('Follow-up');
  });
});
