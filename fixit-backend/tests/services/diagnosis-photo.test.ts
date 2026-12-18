import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { MessageRole, SessionStatus } from '../../src/generated/prisma/client.js';

const { prisma, scanStickerMock, runDiagnosisTurnMock } = vi.hoisted(() => ({
  prisma: {
    diagnosisSession: { findFirst: vi.fn(), updateMany: vi.fn(), findUnique: vi.fn() },
    message: { findFirst: vi.fn(), create: vi.fn() },
    $transaction: vi.fn(),
  },
  scanStickerMock: vi.fn(),
  runDiagnosisTurnMock: vi.fn(),
}));

vi.mock('../../src/config/prisma.js', () => ({ prisma }));
vi.mock('../../src/services/sticker-scan.service.js', () => ({ scanSticker: scanStickerMock }));
vi.mock('../../src/services/ai/orchestrator.js', () => ({ runDiagnosisTurn: runDiagnosisTurnMock }));

import { sendPhoto } from '../../src/services/diagnosis.service.js';

const sessionId = '00000000-0000-4000-8000-000000000001';
const requestId = '00000000-0000-4000-8000-0000000000a1';
const params = { id: sessionId };

let dir: string;
let photoPath: string;

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'fixit-photo-test-'));
  photoPath = join(dir, 'sticker.png');
  await writeFile(
    photoPath,
    await sharp({ create: { width: 800, height: 600, channels: 3, background: '#cccccc' } }).png().toBuffer(),
  );
});
afterAll(async () => rm(dir, { recursive: true, force: true }));

function row(role: MessageRole, content: string, metadata: unknown) {
  return { id: `id-${role}`, sessionId, role, content, createdAt: new Date(), metadata };
}

const found = {
  brand: { value: 'Samsung', status: 'DETECTED', candidates: ['Samsung'] },
  modelNumber: { value: null, status: 'UNCERTAIN', candidates: ['WW90T534DAV'] },
  message: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  prisma.$transaction.mockImplementation(async (cb: (c: typeof prisma) => unknown) => cb(prisma));
  prisma.diagnosisSession.findFirst.mockResolvedValue({
    id: sessionId,
    status: SessionStatus.OPEN,
    verdict: null,
    context: null,
    errorCode: null,
    symptom: 'x',
    updatedAt: new Date(),
    appliance: { brand: 'Samsung', modelNumber: null },
  });
  prisma.diagnosisSession.updateMany.mockResolvedValue({ count: 1 });
  prisma.message.findFirst.mockResolvedValue(null);
  prisma.message.create.mockImplementation(
    async ({ data }: { data: { role: MessageRole; content: string; metadata: unknown } }) =>
      row(data.role, data.content, data.metadata),
  );
  scanStickerMock.mockResolvedValue(found);
});

describe('sendPhoto', () => {
  it('reads the sticker, stores a thumbnail and a fixed reply, and never calls the AI', async () => {
    const turn = await sendPhoto('user-1', params, { requestId }, { path: photoPath });

    expect(runDiagnosisTurnMock).not.toHaveBeenCalled();
    expect(scanStickerMock).toHaveBeenCalledWith(photoPath);
    expect(turn.userMessage.photo?.mimeType).toBe('image/jpeg');
    const thumb = Buffer.from(turn.userMessage.photo?.thumbnailBase64 ?? '', 'base64');
    expect((await sharp(thumb).metadata()).width).toBeLessThanOrEqual(360);
    expect(turn.assistantMessage.content).toContain('Is this model number right?');
    expect(turn.photoRead?.modelNumber.candidates).toEqual(['WW90T534DAV']);
    expect(turn.progress).toMatchObject({ status: 'OPEN', verdict: null });
    // Both rows share the idempotency key.
    for (const call of prisma.message.create.mock.calls) {
      expect(call[0].data.clientRequestId).toBe(requestId);
    }
    // The session row is claimed first and any open fix challenge is cleared.
    expect(prisma.diagnosisSession.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ fixConfirmationChallengeId: null }) }),
    );
  });

  it('asks for a retake when nothing can be read', async () => {
    scanStickerMock.mockResolvedValue({
      brand: { value: null, status: 'NOT_FOUND', candidates: [] },
      modelNumber: { value: null, status: 'NOT_FOUND', candidates: [] },
      message: 'Move closer to the sticker.',
    });
    const turn = await sendPhoto('user-1', params, { requestId }, { path: photoPath });
    expect(turn.assistantMessage.content).toBe('Move closer to the sticker.');
  });

  it('replays a stored turn without reading the photo again', async () => {
    const user = row(MessageRole.USER, 'Photo of the model sticker.', null);
    const assistant = row(MessageRole.ASSISTANT, 'stored', {
      kind: 'ASSISTANT_TURN',
      requestId,
      progress: { status: 'OPEN', verdict: null, outcome: 'NEEDS_MODEL_NUMBER' },
      citations: [],
    });
    prisma.message.findFirst.mockImplementation(async ({ where }: { where: { role: MessageRole } }) =>
      where.role === MessageRole.USER ? user : assistant,
    );
    const turn = await sendPhoto('user-1', params, { requestId }, { path: photoPath });
    expect(turn.assistantMessage.content).toBe('stored');
    expect(scanStickerMock).not.toHaveBeenCalled();
    expect(prisma.message.create).not.toHaveBeenCalled();
  });

  it('refuses a closed chat and a foreign or missing chat', async () => {
    prisma.diagnosisSession.findFirst.mockResolvedValueOnce({
      id: sessionId,
      status: SessionStatus.COMPLETED,
      appliance: { brand: 'Samsung', modelNumber: null },
    });
    await expect(sendPhoto('user-1', params, { requestId }, { path: photoPath })).rejects.toMatchObject({
      code: 'SESSION_CLOSED',
    });
    prisma.diagnosisSession.findFirst.mockResolvedValueOnce(null);
    await expect(sendPhoto('user-2', params, { requestId }, { path: photoPath })).rejects.toMatchObject({
      code: 'SESSION_NOT_FOUND',
    });
    expect(scanStickerMock).not.toHaveBeenCalled();
  });

  it('writes nothing when the chat changed during the read', async () => {
    prisma.diagnosisSession.updateMany.mockResolvedValue({ count: 0 });
    prisma.diagnosisSession.findUnique.mockResolvedValue({ status: SessionStatus.OPEN });
    await expect(sendPhoto('user-1', params, { requestId }, { path: photoPath })).rejects.toMatchObject({
      code: 'SESSION_CONFLICT',
    });
    expect(prisma.message.create).not.toHaveBeenCalled();
  });
});
