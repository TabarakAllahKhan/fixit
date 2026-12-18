import { createHash } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MessageRole, Prisma, SessionStatus, Verdict } from '../../src/generated/prisma/client.js';
import { HttpError } from '../../src/utils/httpError.js';
import { parseAssistantMetadata } from '../../src/validators/ai.validator.js';

const {
  prisma,
  runDiagnosisTurnMock,
  searchErrorCodesMock,
  searchReplacementPartsMock,
} = vi.hoisted(() => ({
  prisma: {
    diagnosisSession: {
      findFirst: vi.fn(),
      updateMany: vi.fn(),
      update: vi.fn(),
      findUnique: vi.fn(),
      findUniqueOrThrow: vi.fn(),
      delete: vi.fn(),
    },
    message: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      count: vi.fn(),
      deleteMany: vi.fn(),
    },
    appliance: { delete: vi.fn(), deleteMany: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
    $queryRaw: vi.fn(),
    $transaction: vi.fn(),
  },
  runDiagnosisTurnMock: vi.fn(),
  searchErrorCodesMock: vi.fn(),
  searchReplacementPartsMock: vi.fn(),
}));

vi.mock('../../src/config/prisma.js', () => ({ prisma }));
vi.mock('../../src/services/ai/orchestrator.js', () => ({ runDiagnosisTurn: runDiagnosisTurnMock }));
vi.mock('../../src/services/parts.service.js', () => ({
  searchReplacementParts: searchReplacementPartsMock,
}));
vi.mock('../../src/services/knowledge.service.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/services/knowledge.service.js')>();
  return { ...actual, searchErrorCodes: searchErrorCodesMock };
});

import {
  completeSession,
  confirmFix,
  deleteSession,
  sendMessage,
} from '../../src/services/diagnosis.service.js';

const sessionId = '00000000-0000-4000-8000-000000000001';
const requestId = '00000000-0000-4000-8000-0000000000a1';

function openSession(overrides: Record<string, unknown> = {}) {
  return {
    id: sessionId,
    status: SessionStatus.OPEN,
    context: null,
    errorCode: null,
    appliance: { brand: 'TestBrand', modelNumber: null },
    ...overrides,
  };
}

function userRow() {
  return {
    id: '00000000-0000-4000-8000-0000000000b1',
    sessionId,
    role: MessageRole.USER,
    content: 'Why is it not draining?',
    createdAt: new Date('2026-11-19T00:00:00.000Z'),
    metadata: null,
  };
}

function assistantRow() {
  return {
    id: '00000000-0000-4000-8000-0000000000b2',
    sessionId,
    role: MessageRole.ASSISTANT,
    content: 'Let us narrow down the drain issue.',
    createdAt: new Date('2026-11-19T00:00:01.000Z'),
    metadata: {
      kind: 'ASSISTANT_TURN',
      requestId,
      progress: { status: 'OPEN', verdict: null, outcome: 'NEEDS_CLARIFICATION' },
      knowledge: { unverified: false, errorCodes: [], repairSteps: [] },
      citations: [],
    },
  };
}

function orchestratorResult() {
  return {
    reply: 'Let us narrow down the drain issue.',
    progress: { status: 'OPEN' as const, verdict: null, outcome: 'NEEDS_CLARIFICATION' as const },
    knowledge: { unverified: false, errorCodes: [], repairSteps: [] },
    citations: [],
    nextContext: {
      suspectedComponents: [],
      diagnosticFacts: [],
      currentOutcome: 'NEEDS_CLARIFICATION' as const,
    },
    issueFixChallenge: false,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  prisma.$transaction.mockImplementation(async (callback: (client: typeof prisma) => unknown) =>
    callback(prisma),
  );
  prisma.diagnosisSession.findFirst.mockResolvedValue(openSession());
  prisma.diagnosisSession.updateMany.mockResolvedValue({ count: 1 });
  prisma.diagnosisSession.update.mockResolvedValue({});
  prisma.diagnosisSession.findUniqueOrThrow.mockResolvedValue({
    id: sessionId,
    applianceId: '00000000-0000-4000-8000-0000000000c1',
    symptom: 'Not draining',
    errorCode: null,
    status: SessionStatus.OPEN,
    verdict: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  prisma.message.findMany.mockResolvedValue([]);
  prisma.message.findFirst.mockResolvedValue(null);
  prisma.message.create.mockImplementation(async ({ data }: { data: { role: MessageRole } }) =>
    data.role === MessageRole.ASSISTANT ? assistantRow() : userRow(),
  );
  searchErrorCodesMock.mockResolvedValue({ unverified: false, errorCodes: [], repairSteps: [] });
  searchReplacementPartsMock.mockResolvedValue({ note: 'disabled', candidates: [] });
  runDiagnosisTurnMock.mockResolvedValue(orchestratorResult());
});

describe('sendMessage reliability', () => {
  it('returns the stored turn for a replayed request without provider work or writes', async () => {
    prisma.message.findFirst.mockImplementation(async ({ where }: { where: { role: MessageRole } }) =>
      where.role === MessageRole.USER ? userRow() : assistantRow(),
    );

    const result = await sendMessage('user-1', { id: sessionId }, {
      requestId,
      content: 'Why is it not draining?',
    });

    expect(result.assistantMessage.id).toBe(assistantRow().id);
    expect(runDiagnosisTurnMock).not.toHaveBeenCalled();
    expect(prisma.message.create).not.toHaveBeenCalled();
  });

  it('does not persist a partial turn when the provider fails', async () => {
    const failures = [
      new HttpError(503, 'AI_PROVIDER_UNAVAILABLE', 'AI provider is unavailable'),
      new HttpError(502, 'AI_PROVIDER_REJECTED', 'AI provider rejected the request'),
    ];

    for (const failure of failures) {
      runDiagnosisTurnMock.mockRejectedValueOnce(failure);

      await expect(
        sendMessage('user-1', { id: sessionId }, { requestId, content: 'Provider fails' }),
      ).rejects.toMatchObject({ code: failure.code });

      expect(prisma.message.create).not.toHaveBeenCalled();
      expect(prisma.diagnosisSession.update).not.toHaveBeenCalled();
    }
  });

  it('shares one in-flight provider turn for concurrent duplicate requests', async () => {
    let resolveTurn: (value: ReturnType<typeof orchestratorResult>) => void = () => undefined;
    const pending = new Promise<ReturnType<typeof orchestratorResult>>((resolve) => {
      resolveTurn = resolve;
    });
    runDiagnosisTurnMock.mockReturnValueOnce(pending);

    const first = sendMessage('user-1', { id: sessionId }, { requestId, content: 'Concurrent duplicate' });
    const second = sendMessage('user-1', { id: sessionId }, { requestId, content: 'Concurrent duplicate' });
    resolveTurn(orchestratorResult());

    const [a, b] = await Promise.all([first, second]);
    expect(a).toBe(b);
    expect(runDiagnosisTurnMock).toHaveBeenCalledTimes(1);
  });

  it('rejects a stale concurrent turn without overwriting session context', async () => {
    prisma.diagnosisSession.updateMany.mockResolvedValueOnce({ count: 0 });
    prisma.diagnosisSession.findUnique.mockResolvedValueOnce({ status: SessionStatus.OPEN });

    await expect(
      sendMessage('user-1', { id: sessionId }, { requestId, content: 'Stale snapshot' }),
    ).rejects.toMatchObject({ code: 'SESSION_CONFLICT' });

    expect(prisma.message.create).not.toHaveBeenCalled();
  });

  it('recovers from a uniqueness race by returning the winning turn', async () => {
    let storedTurnAvailable = false;
    prisma.message.findFirst.mockImplementation(async ({ where }: { where: { role: MessageRole } }) => {
      if (!storedTurnAvailable) return null;
      return where.role === MessageRole.USER ? userRow() : assistantRow();
    });
    prisma.message.create
      .mockImplementationOnce(async () => {
        storedTurnAvailable = true;
        throw new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
          code: 'P2002',
          clientVersion: 'test',
        });
      })
      .mockImplementationOnce(async () => userRow())
      .mockImplementationOnce(async () => assistantRow());

    const result = await sendMessage('user-1', { id: sessionId }, {
      requestId,
      content: 'Concurrent duplicate',
    });

    expect(runDiagnosisTurnMock).toHaveBeenCalledTimes(1);
    expect(result.assistantMessage.id).toBe(assistantRow().id);
  });

  it('keeps the AI provider outside the persistence transaction', async () => {
    let providerCalledInsideTransaction = false;
    prisma.$transaction.mockImplementation(async (callback: (client: typeof prisma) => unknown) => {
      providerCalledInsideTransaction = true;
      try {
        return await callback(prisma);
      } finally {
        providerCalledInsideTransaction = false;
      }
    });
    runDiagnosisTurnMock.mockImplementation(async () => {
      expect(providerCalledInsideTransaction).toBe(false);
      return orchestratorResult();
    });

    await sendMessage('user-1', { id: sessionId }, { requestId, content: 'No long transaction' });

    expect(runDiagnosisTurnMock).toHaveBeenCalledTimes(1);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });
});

describe('sendMessage trusted identity resolution', () => {
  function historyRow(role: MessageRole, content: string, suffix: string) {
    return {
      id: `00000000-0000-4000-8000-${suffix}`,
      sessionId,
      role,
      content,
      createdAt: new Date(),
      metadata: null,
    };
  }

  function lastOrchestratorInput() {
    expect(runDiagnosisTurnMock).toHaveBeenCalledTimes(1);
    return runDiagnosisTurnMock.mock.calls[0]![0] as {
      identity: {
        brand: string;
        modelNumber: string | null;
        modelSource: string | null;
        modelScope: string | null;
        modelConflict: boolean;
      };
      context: Record<string, unknown>;
      history: unknown[];
      userContent: string;
      sessionErrorCode?: string | null;
      sessionSymptom?: string | null;
    };
  }

  it('uses the fresh registered appliance model over user, assistant and legacy claims', async () => {
    prisma.diagnosisSession.findFirst.mockResolvedValue(
      openSession({
        appliance: { brand: 'FreshBrand', modelNumber: 'DB-MODEL' },
        context: {
          confirmedModelNumber: 'LEGACY-MODEL',
          modelNumberSource: 'USER_MESSAGE',
          modelScope: 'TOP_LOAD',
          suspectedComponents: [],
          diagnosticFacts: [],
        },
      }),
    );
    prisma.message.findMany.mockResolvedValue([
      historyRow(MessageRole.USER, 'My model is USER-MODEL', '0000000000b1'),
      historyRow(MessageRole.ASSISTANT, 'You said it was ASSISTANT-MODEL', '0000000000b2'),
    ]);

    await sendMessage('user-1', { id: sessionId }, {
      requestId,
      content: 'It shows FE',
    });

    const call = lastOrchestratorInput();
    expect(call.identity).not.toHaveProperty('category');
    expect(call.identity).toMatchObject({
      brand: 'FreshBrand',
      modelNumber: 'DB-MODEL',
      modelSource: 'APPLIANCE',
      modelScope: null,
      modelConflict: false,
    });
    expect(call.context).not.toHaveProperty('confirmedModelNumber');
    expect(call.context).not.toHaveProperty('modelScope');
    expect(call.history).toHaveLength(2);
    expect(searchErrorCodesMock).toHaveBeenCalledWith(
      { brand: 'FreshBrand', modelScope: undefined },
      expect.anything(),
      false,
    );
  });

  it('persists versioned USER_MESSAGE identity across turns and ignores assistant text', async () => {
    prisma.diagnosisSession.findFirst.mockResolvedValue(
      openSession({
        context: {
          trustedApplianceIdentity: {
            version: 1,
            modelNumber: 'USER-MODEL',
            modelSource: 'USER_MESSAGE',
            modelScope: 'TOP_LOAD',
            scopeSource: 'USER_MESSAGE',
          },
          suspectedComponents: [],
          diagnosticFacts: [],
        },
      }),
    );
    prisma.message.findMany.mockResolvedValue([
      historyRow(MessageRole.ASSISTANT, 'The model is AI-FACT-MODEL', '0000000000b3'),
    ]);

    await sendMessage('user-1', { id: sessionId }, {
      requestId,
      content: 'What should I check next?',
    });

    expect(lastOrchestratorInput().identity).toMatchObject({
      modelNumber: 'USER-MODEL',
      modelSource: 'USER_MESSAGE',
      modelScope: 'TOP_LOAD',
      scopeSource: 'USER_MESSAGE',
    });
  });

  it('does not promote a stale APPLIANCE-source model when the registered model is cleared', async () => {
    prisma.diagnosisSession.findFirst.mockResolvedValue(
      openSession({
        appliance: { brand: 'TestBrand', modelNumber: null },
        context: {
          trustedApplianceIdentity: {
            version: 1,
            modelNumber: 'OLD-REGISTERED',
            modelSource: 'APPLIANCE',
            modelScope: 'TOP_LOAD',
            scopeSource: 'USER_MESSAGE',
          },
          suspectedComponents: [],
          diagnosticFacts: [],
        },
      }),
    );

    await sendMessage('user-1', { id: sessionId }, {
      requestId,
      content: 'Still not draining',
    });

    expect(lastOrchestratorInput().identity).toMatchObject({
      modelNumber: null,
      modelSource: null,
      modelConflict: false,
    });
  });

  it('passes conflicting user claims through as unknown identity for clarification', async () => {
    prisma.message.findMany.mockResolvedValue([
      historyRow(MessageRole.USER, 'Model WW80T3040AA', '0000000000b4'),
    ]);

    await sendMessage('user-1', { id: sessionId }, {
      requestId,
      content: 'No, the model is WW80T3040BB',
    });

    expect(lastOrchestratorInput().identity).toMatchObject({
      modelNumber: null,
      modelSource: null,
      modelConflict: true,
    });
  });

  it('uses the persisted user-entered error code as the first lookup clue', async () => {
    prisma.diagnosisSession.findFirst.mockResolvedValue(openSession({ errorCode: 'FE' }));
    prisma.message.findMany.mockResolvedValue([
      historyRow(MessageRole.ASSISTANT, 'A previous answer mentioned code ZZ12', '0000000000b5'),
    ]);

    await sendMessage('user-1', { id: sessionId }, {
      requestId,
      content: 'What should I check next?',
    });

    const codes = searchErrorCodesMock.mock.calls[0]![1] as string[];
    expect(codes[0]).toBe('FE');
    expect(searchErrorCodesMock).toHaveBeenCalledWith(
      { brand: 'TestBrand', modelScope: undefined },
      codes,
      false,
    );
  });

  it('passes identity and knowledge context with no category for any appliance', async () => {
    prisma.diagnosisSession.findFirst.mockResolvedValue(
      openSession({ appliance: { brand: 'AnyBrand', modelNumber: 'MODEL-9' } }),
    );

    await sendMessage('user-1', { id: sessionId }, {
      requestId,
      content: 'It is a top-load machine showing FE',
    });

    const call = lastOrchestratorInput();
    expect(call.identity).not.toHaveProperty('category');
    expect(call.identity).toMatchObject({
      brand: 'AnyBrand',
      modelNumber: 'MODEL-9',
      modelScope: 'TOP_LOAD',
    });
    expect(searchErrorCodesMock).toHaveBeenCalledWith(
      { brand: 'AnyBrand', modelScope: 'TOP_LOAD' },
      expect.anything(),
      false,
    );
    const select = prisma.diagnosisSession.findFirst.mock.calls[0]![0].select;
    expect(select.appliance.select).toEqual({ brand: true, modelNumber: true });
  });

  it('threads the persisted intake error code and symptom into every turn', async () => {
    prisma.diagnosisSession.findFirst.mockResolvedValue(
      openSession({
        appliance: { brand: 'Kenwood', modelNumber: null },
        errorCode: 'E1',
        symptom: 'Kenwood kettle switches off before boiling',
      }),
    );

    await sendMessage('user-1', { id: sessionId }, { requestId, content: 'It did it again' });

    const call = lastOrchestratorInput();
    expect(call.sessionErrorCode).toBe('E1');
    expect(call.sessionSymptom).toBe('Kenwood kettle switches off before boiling');
  });
});

describe('confirmFix and completeSession', () => {
  it('confirms only the issued challenge and sets FIXED atomically', async () => {
    const challenge = 'server-issued-challenge';
    prisma.diagnosisSession.findFirst.mockResolvedValue(
      openSession({
        fixConfirmationChallengeId: createHash('sha256').update(challenge).digest('hex'),
        fixConfirmationIssuedAt: new Date(),
        fixConfirmationExpiresAt: new Date(Date.now() + 60_000),
      }),
    );

    await expect(
      confirmFix('user-1', { id: sessionId }, { challengeId: 'wrong' }),
    ).rejects.toMatchObject({ code: 'INVALID_FIX_CONFIRMATION' });
    expect(prisma.diagnosisSession.updateMany).not.toHaveBeenCalled();

    const result = await confirmFix('user-1', { id: sessionId }, { challengeId: challenge });
    expect(result.status).toBe(SessionStatus.OPEN);
    expect(prisma.diagnosisSession.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: SessionStatus.COMPLETED,
          verdict: Verdict.FIXED,
          fixConfirmationChallengeId: null,
        }),
      }),
    );
  });

  const challengeId = 'issued-challenge';
  const confirmable = (overrides: Record<string, unknown> = {}) =>
    openSession({
      verdict: null,
      fixConfirmationChallengeId: createHash('sha256').update(challengeId).digest('hex'),
      fixConfirmationExpiresAt: new Date(Date.now() + 60_000),
      ...overrides,
    });
  const confirmIt = () => confirmFix('user-1', { id: sessionId }, { challengeId });

  it('rejects a TECHNICIAN_REQUIRED session even with a valid challenge', async () => {
    prisma.diagnosisSession.findFirst.mockResolvedValue(confirmable({ verdict: Verdict.TECHNICIAN_REQUIRED }));

    await expect(confirmIt()).rejects.toMatchObject({ code: 'INVALID_FIX_CONFIRMATION' });
    expect(prisma.diagnosisSession.updateMany).not.toHaveBeenCalled();
  });

  it('completes a NEEDS_PART session as FIXED and guards the write against TECHNICIAN_REQUIRED', async () => {
    prisma.diagnosisSession.findFirst.mockResolvedValue(confirmable({ verdict: Verdict.NEEDS_PART }));

    await confirmIt();

    expect(prisma.diagnosisSession.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          userId: 'user-1',
          OR: [{ verdict: null }, { verdict: { not: Verdict.TECHNICIAN_REQUIRED } }],
        }),
        data: expect.objectContaining({ status: SessionStatus.COMPLETED, verdict: Verdict.FIXED }),
      }),
    );
  });

  it.each([
    ['expired', { fixConfirmationExpiresAt: new Date(Date.now() - 1) }, 'INVALID_FIX_CONFIRMATION'],
    ['already used', { fixConfirmationChallengeId: null }, 'INVALID_FIX_CONFIRMATION'],
    ['closed', { status: SessionStatus.COMPLETED }, 'SESSION_CLOSED'],
  ])('rejects an %s challenge without writing', async (_label, overrides, code) => {
    prisma.diagnosisSession.findFirst.mockResolvedValue(confirmable(overrides));

    await expect(confirmIt()).rejects.toMatchObject({ code });
    expect(prisma.diagnosisSession.updateMany).not.toHaveBeenCalled();
  });

  it('rejects the loser of two concurrent confirmations', async () => {
    prisma.diagnosisSession.findFirst.mockResolvedValue(confirmable());
    prisma.diagnosisSession.updateMany.mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 0 });

    const results = await Promise.allSettled([confirmIt(), confirmIt()]);

    expect(results.map((result) => result.status).sort()).toEqual(['fulfilled', 'rejected']);
  });

  it('hides another user\'s session', async () => {
    prisma.diagnosisSession.findFirst.mockResolvedValue(null);

    await expect(confirmIt()).rejects.toMatchObject({ code: 'SESSION_NOT_FOUND' });
  });

  it('closes a chat with no verdict as UNRESOLVED and keeps an existing verdict', async () => {
    prisma.diagnosisSession.findFirst.mockResolvedValue(openSession({ verdict: null }));
    await completeSession('user-1', { id: sessionId }, { acknowledged: true });
    expect(prisma.diagnosisSession.updateMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ verdict: null }),
        data: expect.objectContaining({
          status: SessionStatus.COMPLETED,
          verdict: Verdict.UNRESOLVED,
          fixConfirmationChallengeId: null,
        }),
      }),
    );

    prisma.diagnosisSession.findFirst.mockResolvedValue(
      openSession({ verdict: Verdict.TECHNICIAN_REQUIRED }),
    );
    await completeSession('user-1', { id: sessionId }, { acknowledged: true });
    const data = prisma.diagnosisSession.updateMany.mock.calls.at(-1)?.[0].data;
    expect(data.status).toBe(SessionStatus.COMPLETED);
    expect(data).not.toHaveProperty('verdict');
  });

  it('never closes through /complete when the chat is closed or already FIXED', async () => {
    prisma.diagnosisSession.findFirst.mockResolvedValue(openSession({ status: SessionStatus.COMPLETED }));
    await expect(
      completeSession('user-1', { id: sessionId }, { acknowledged: true }),
    ).rejects.toMatchObject({ code: 'SESSION_CLOSED' });

    prisma.diagnosisSession.findFirst.mockResolvedValue(openSession({ verdict: Verdict.FIXED }));
    await expect(
      completeSession('user-1', { id: sessionId }, { acknowledged: true }),
    ).rejects.toMatchObject({ code: 'SESSION_NOT_COMPLETABLE' });
  });
});

describe('restricted follow-up window loading (I3, third remediation)', () => {
  function row(role: MessageRole, content: string, index: number) {
    return {
      id: `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
      sessionId,
      role,
      content,
      createdAt: new Date(Date.UTC(2026, 10, 28, 0, index)),
      metadata: null,
    };
  }

  it('loads the last six USER turns separately from the Gemini history and passes the session error code', async () => {
    prisma.diagnosisSession.findFirst.mockResolvedValue(openSession({ errorCode: 'OE' }));
    // Newest first, as the database query orders them.
    const userTurns = Array.from({ length: 6 }, (_, i) => row(MessageRole.USER, `user turn ${6 - i}`, 20 - i));
    const mixedHistory = [row(MessageRole.ASSISTANT, 'assistant reply', 30), row(MessageRole.USER, 'user turn 6', 20)];
    prisma.message.findMany.mockImplementation(async ({ where }: { where: { role?: MessageRole } }) =>
      where.role === MessageRole.USER ? userTurns : mixedHistory,
    );

    await sendMessage('user-1', { id: sessionId }, { requestId, content: 'What now?' });

    expect(prisma.message.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { sessionId, role: MessageRole.USER }, take: 6 }),
    );
    const call = runDiagnosisTurnMock.mock.calls[0]![0] as {
      history: unknown[];
      restrictionUserHistory: string[];
      sessionErrorCode: string | null;
    };
    expect(call.history).toHaveLength(2);
    expect(call.restrictionUserHistory).toEqual([
      'user turn 1',
      'user turn 2',
      'user turn 3',
      'user turn 4',
      'user turn 5',
      'user turn 6',
    ]);
    expect(call.sessionErrorCode).toBe('OE');
  });

  it('refuses a follow-up to a dangerous request that is outside the Gemini history but inside the user-turn window', async () => {
    const userTurns = [
      row(MessageRole.USER, 'The drum is still noisy.', 25),
      row(MessageRole.USER, 'The drum is still noisy.', 24),
      row(MessageRole.USER, 'The drum is still noisy.', 23),
      row(MessageRole.USER, 'The drum is still noisy.', 22),
      row(MessageRole.USER, 'The drum is still noisy.', 21),
      row(MessageRole.USER, 'How do I discharge the capacitor in my microwave?', 20),
    ];
    prisma.message.findMany.mockImplementation(async ({ where }: { where: { role?: MessageRole } }) =>
      where.role === MessageRole.USER ? userTurns : [],
    );
    const { assessUserSafety } = await import('../../src/services/ai/safety.js');

    await sendMessage('user-1', { id: sessionId }, { requestId, content: 'What tool would I need for that?' });

    const call = runDiagnosisTurnMock.mock.calls[0]![0] as {
      history: Array<{ role: string; content: string }>;
      restrictionUserHistory: string[];
      userContent: string;
      context: { safety?: { activeCategories: [] } };
    };
    expect(call.history).toEqual([]);
    expect(assessUserSafety({ ...call, restrictionWindow: 6 })).toEqual(['UNSAFE_REQUEST']);
  });
});

describe('resolution flag', () => {
  it('persists a confirmed resolution with its challenge and passes the stored verdict', async () => {
    prisma.diagnosisSession.findFirst.mockResolvedValue(openSession({ verdict: Verdict.UNRESOLVED }));
    runDiagnosisTurnMock.mockResolvedValue({
      ...orchestratorResult(),
      progress: { status: 'OPEN', verdict: null, outcome: 'READY_FOR_CONFIRMATION', resolution: 'USER_CONFIRMED' },
      issueFixChallenge: true,
    });

    await sendMessage('user-1', { id: sessionId }, { requestId, content: 'The problem is solved.' });

    expect(runDiagnosisTurnMock).toHaveBeenCalledWith(expect.objectContaining({ sessionVerdict: Verdict.UNRESOLVED }));
    const assistant = prisma.message.create.mock.calls
      .map(([args]) => (args as { data: { role: MessageRole; metadata?: unknown } }).data)
      .find((data) => data.role === MessageRole.ASSISTANT);
    expect(assistant?.metadata).toMatchObject({
      progress: { resolution: 'USER_CONFIRMED', fixChallenge: expect.any(String) },
    });
  });

  it('still parses metadata stored without the flag', () => {
    expect(parseAssistantMetadata(assistantRow().metadata)?.progress.resolution).toBeUndefined();
  });
});

describe('deleteSession', () => {
  beforeEach(() => {
    prisma.$queryRaw.mockResolvedValue([{ id: sessionId }]);
    prisma.message.deleteMany.mockResolvedValue({ count: 2 });
    prisma.diagnosisSession.delete.mockResolvedValue({ id: sessionId });
  });

  const notFound = { statusCode: 404, code: 'SESSION_NOT_FOUND', message: 'Diagnosis session not found' };

  it('locks the owned row, then deletes only its messages and the session, in one transaction', async () => {
    await expect(deleteSession('user-1', { id: sessionId })).resolves.toBeUndefined();

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    const [sql, ...values] = prisma.$queryRaw.mock.calls[0] as [TemplateStringsArray, ...unknown[]];
    expect(sql.join('?')).toMatch(/FROM "DiagnosisSession"[\s\S]*"userId" = \?::uuid[\s\S]*FOR UPDATE/);
    expect(values).toEqual([sessionId, 'user-1']);
    expect(prisma.message.deleteMany).toHaveBeenCalledWith({ where: { sessionId } });
    expect(prisma.diagnosisSession.delete).toHaveBeenCalledWith({ where: { id: sessionId, userId: 'user-1' } });

    const order = [prisma.$queryRaw, prisma.message.deleteMany, prisma.diagnosisSession.delete].map(
      (mock) => mock.mock.invocationCallOrder[0]!,
    );
    expect(order).toEqual([...order].sort((a, b) => a - b));
    for (const mock of Object.values(prisma.appliance)) expect(mock).not.toHaveBeenCalled();
  });

  // A pending parts request lives in session context, which deletion never reads.
  it('deletes without reading the session context or running a turn', async () => {
    await deleteSession('user-1', { id: sessionId });

    expect(prisma.diagnosisSession.findFirst).not.toHaveBeenCalled();
    expect(runDiagnosisTurnMock).not.toHaveBeenCalled();
  });

  it('returns 404 and deletes nothing when the session is missing or foreign', async () => {
    prisma.$queryRaw.mockResolvedValue([]);

    await expect(deleteSession('user-2', { id: sessionId })).rejects.toMatchObject(notFound);
    expect(prisma.message.deleteMany).not.toHaveBeenCalled();
    expect(prisma.diagnosisSession.delete).not.toHaveBeenCalled();
  });

  it('maps a Prisma P2025 miss to the same 404', async () => {
    prisma.diagnosisSession.delete.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('missing', { code: 'P2025', clientVersion: 'test' }),
    );

    await expect(deleteSession('user-1', { id: sessionId })).rejects.toMatchObject(notFound);
  });

  it('passes other database failures through unchanged', async () => {
    const failure = new Error('connection lost');
    prisma.message.deleteMany.mockRejectedValue(failure);

    await expect(deleteSession('user-1', { id: sessionId })).rejects.toBe(failure);
    expect(prisma.diagnosisSession.delete).not.toHaveBeenCalled();
  });
});
