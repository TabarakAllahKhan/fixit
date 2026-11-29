import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ReviewStatus, SafetyClass, SourceKind } from '../../src/generated/prisma/client.js';

const { findManyMock, findUniqueMock } = vi.hoisted(() => ({
  findManyMock: vi.fn(),
  findUniqueMock: vi.fn(),
}));

vi.mock('../../src/config/prisma.js', () => ({
  prisma: {
    errorCode: {
      findMany: findManyMock,
      findUnique: findUniqueMock,
    },
  },
}));

import {
  extractCandidateCodes,
  getApprovedRepairSequence,
  searchErrorCodes,
} from '../../src/services/knowledge.service.js';

const source = {
  title: 'Service manual',
  url: 'https://example.invalid/manual',
  kind: SourceKind.MANUAL,
};

const context = {
  brand: 'TestBrand',
  modelScope: 'TOP_LOAD' as const,
};

beforeEach(() => {
  findManyMock.mockReset();
  findUniqueMock.mockReset();
});

describe('extractCandidateCodes', () => {
  it('extracts bounded code-like tokens without creating diagnoses', () => {
    expect(extractCandidateCodes(['Error FE on my washer', 'E1 and NF1 maybe'])).toEqual([
      'FE',
      'E1',
      'NF1',
    ]);
    expect(extractCandidateCodes(['THE AND FOR NOT'.split(' ').join(' ')])).toEqual([]);
  });
});

describe('searchErrorCodes', () => {
  it('retrieves only approved rows and marks exact-scope matches as trusted', async () => {
    findManyMock.mockResolvedValue([
      {
        id: '00000000-0000-4000-8000-000000000001',
        code: 'FE',
        meaning: 'Drain issue',
        modelScope: 'TOP_LOAD',
        reviewStatus: ReviewStatus.APPROVED,
        source,
      },
      {
        id: '00000000-0000-4000-8000-000000000002',
        code: 'E1',
        meaning: 'Unknown scope',
        modelScope: 'UNSPECIFIED',
        reviewStatus: ReviewStatus.APPROVED,
        source,
      },
    ]);

    const result = await searchErrorCodes(context, ['fe', 'E1'], false);

    expect(findManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          brand: { equals: 'TestBrand', mode: 'insensitive' },
          code: { in: ['FE', 'E1'], mode: 'insensitive' },
          reviewStatus: { in: [ReviewStatus.APPROVED] },
        },
      }),
    );
    expect(findManyMock.mock.calls[0]?.[0].where).not.toHaveProperty('category');
    expect(result.unverified).toBe(false);
    expect(result.errorCodes[0]).toMatchObject({ code: 'FE', trusted: true });
    expect(result.errorCodes[1]).toMatchObject({ code: 'E1', trusted: false });
    expect(result.errorCodes[1]?.reason).toMatch(/applicability is unspecified/i);
    expect(result.repairSteps).toEqual([]);
  });

  it('looks up mixed-case manufacturer codes case-insensitively', async () => {
    findManyMock.mockResolvedValue([]);

    await searchErrorCodes(context, ['dc'], false);

    expect(findManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ code: { in: ['DC'], mode: 'insensitive' } }),
      }),
    );
  });

  it('labels development-only unreviewed knowledge as unverified', async () => {
    findManyMock.mockResolvedValue([
      {
        id: '00000000-0000-4000-8000-000000000003',
        code: 'DE',
        meaning: 'Door issue',
        modelScope: 'TOP_LOAD',
        reviewStatus: ReviewStatus.UNREVIEWED,
        source,
      },
    ]);

    const result = await searchErrorCodes(context, ['DE'], true);

    expect(result.unverified).toBe(true);
    expect(result.errorCodes[0]?.trusted).toBe(false);
    expect(result.note).toMatch(/must not be treated as authoritative/i);
    expect(findManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          reviewStatus: { in: [ReviewStatus.APPROVED, ReviewStatus.UNREVIEWED] },
        }),
      }),
    );
  });

  it('does not query when no bounded codes are found', async () => {
    const result = await searchErrorCodes(context, [], false);
    expect(findManyMock).not.toHaveBeenCalled();
    expect(result.errorCodes).toEqual([]);
  });

  it('matches a user-typed brand case-insensitively ("Samsung" finds "SAMSUNG")', async () => {
    findManyMock.mockResolvedValue([
      {
        id: '00000000-0000-4000-8000-000000000010',
        brand: 'SAMSUNG',
        code: '4C',
        meaning: 'Water is not being supplied.',
        modelScope: 'UNSPECIFIED',
        reviewStatus: ReviewStatus.APPROVED,
        source,
      },
    ]);

    const result = await searchErrorCodes({ brand: 'Samsung' }, ['4c'], false);

    expect(findManyMock.mock.calls[0]?.[0].where.brand).toEqual({ equals: 'Samsung', mode: 'insensitive' });
    expect(result.errorCodes).toHaveLength(1);
    // UNSPECIFIED is never authoritative, even when approved.
    expect(result.errorCodes[0]).toMatchObject({ code: '4C', trusted: false });
  });

  describe('same brand and code with different meanings', () => {
    const washerSource = { title: 'Samsung -- Washing machine information codes', url: 'https://example.invalid/washer', kind: SourceKind.MANUFACTURER_PAGE };
    const fridgeSource = { title: 'Samsung -- Refrigerator Error Codes', url: 'https://example.invalid/fridge', kind: SourceKind.MANUFACTURER_PAGE };
    const washer5E = {
      id: '00000000-0000-4000-8000-000000000021',
      code: '5E',
      meaning: 'Water is not draining from the washing machine.',
      modelScope: 'UNSPECIFIED',
      reviewStatus: ReviewStatus.APPROVED,
      source: washerSource,
    };
    const fridge5E = {
      id: '00000000-0000-4000-8000-000000000022',
      code: '5E',
      meaning: 'Refrigerator defrost sensor error.',
      modelScope: 'UNSPECIFIED',
      reviewStatus: ReviewStatus.APPROVED,
      source: fridgeSource,
    };

    it('returns every candidate untrusted with its own source and an explanatory note', async () => {
      findManyMock.mockResolvedValue([washer5E, fridge5E]);

      const result = await searchErrorCodes({ brand: 'Samsung' }, ['5E'], false);

      expect(result.errorCodes).toHaveLength(2);
      for (const candidate of result.errorCodes) {
        expect(candidate.trusted).toBe(false);
        expect(candidate.reason).toMatch(/different things on different appliances/i);
      }
      expect(result.errorCodes.map((candidate) => candidate.source.title)).toEqual([
        washerSource.title,
        fridgeSource.title,
      ]);
      expect(result.errorCodes.map((candidate) => candidate.modelScope)).toEqual(['UNSPECIFIED', 'UNSPECIFIED']);
      expect(result.note).toMatch(/mean different things on different appliances/i);
    });

    it('keeps every candidate untrusted when several meanings match the exact scope', async () => {
      findManyMock.mockResolvedValue([
        { ...washer5E, modelScope: 'TOP_LOAD' },
        { ...fridge5E, modelScope: 'TOP_LOAD' },
      ]);

      const result = await searchErrorCodes({ brand: 'SAMSUNG', modelScope: 'TOP_LOAD' }, ['5E'], false);

      expect(result.errorCodes.every((candidate) => !candidate.trusted)).toBe(true);
      expect(result.errorCodes.every((candidate) => /different things/i.test(candidate.reason ?? ''))).toBe(true);
    });

    it('trusts only the approved exact-scope meaning when the scope singles it out', async () => {
      findManyMock.mockResolvedValue([
        { ...washer5E, modelScope: 'TOP_LOAD' },
        { ...fridge5E, modelScope: 'FRENCH_DOOR_BOTTOM_FREEZER' },
      ]);

      const result = await searchErrorCodes({ brand: 'SAMSUNG', modelScope: 'TOP_LOAD' }, ['5E'], false);

      expect(result.errorCodes[0]).toMatchObject({ id: washer5E.id, trusted: true });
      expect(result.errorCodes[0]).not.toHaveProperty('reason');
      expect(result.errorCodes[1]).toMatchObject({ id: fridge5E.id, trusted: false });
      expect(result.errorCodes[1]?.reason).toMatch(/different things on different appliances/i);
    });

    it('does not trust an unapproved exact-scope meaning', async () => {
      findManyMock.mockResolvedValue([
        { ...washer5E, modelScope: 'TOP_LOAD', reviewStatus: ReviewStatus.UNREVIEWED },
        fridge5E,
      ]);

      const result = await searchErrorCodes({ brand: 'SAMSUNG', modelScope: 'TOP_LOAD' }, ['5E'], true);

      expect(result.errorCodes.every((candidate) => !candidate.trusted)).toBe(true);
      expect(result.note).toMatch(/different things/i);
      expect(result.note).toMatch(/must not be treated as authoritative/i);
    });
  });

  it('does not flag codes with one meaning as ambiguous', async () => {
    findManyMock.mockResolvedValue([
      { id: '00000000-0000-4000-8000-000000000031', code: 'FE', meaning: 'Drain issue', modelScope: 'TOP_LOAD', reviewStatus: ReviewStatus.APPROVED, source },
      { id: '00000000-0000-4000-8000-000000000032', code: 'E1', meaning: 'Inlet issue', modelScope: 'TOP_LOAD', reviewStatus: ReviewStatus.APPROVED, source },
    ]);

    const result = await searchErrorCodes(context, ['FE', 'E1'], false);

    expect(result.errorCodes.every((candidate) => candidate.trusted)).toBe(true);
    expect(result.note).toBeUndefined();
  });
});

describe('getApprovedRepairSequence', () => {
  const errorCodeId = '00000000-0000-4000-8000-000000000001';

  function codeWithSteps(overrides: {
    reviewStatus?: ReviewStatus;
    modelScope?: string;
    stepStatus?: ReviewStatus;
    linkStatus?: ReviewStatus;
    safetyClass?: SafetyClass;
    empty?: boolean;
  } = {}) {
    return {
      id: errorCodeId,
      brand: 'TestBrand',
      code: 'FE',
      meaning: 'Drain issue',
      modelScope: overrides.modelScope ?? 'TOP_LOAD',
      reviewStatus: overrides.reviewStatus ?? ReviewStatus.APPROVED,
      source,
      repairStepLinks: overrides.empty
        ? []
        : [
            {
              position: 1,
              reviewStatus: overrides.linkStatus ?? ReviewStatus.APPROVED,
              repairStep: {
                instruction: 'Clear the drain filter.',
                reviewStatus: overrides.stepStatus ?? ReviewStatus.APPROVED,
                safetyClass: overrides.safetyClass ?? SafetyClass.USER_SAFE,
                source,
              },
            },
          ],
    };
  }

  it('returns a complete approved user-safe sequence with a citation', async () => {
    findUniqueMock.mockResolvedValue(codeWithSteps());

    const result = await getApprovedRepairSequence(errorCodeId, context, false);

    expect(result.eligible).toBe(true);
    expect(result.errorCodeId).toBe(errorCodeId);
    expect(result.steps).toEqual([
      { position: 1, instruction: 'Clear the drain filter.', source: { title: source.title, url: source.url, sourceKind: 'MANUAL' } },
    ]);
    expect(result.citation?.title).toBe('Service manual');
  });

  it.each([
    ['unapproved code', { reviewStatus: ReviewStatus.UNREVIEWED }, /not approved/i],
    ['missing scope', { modelScope: 'UNSPECIFIED' }, /model scope/i],
    ['mismatched scope', { modelScope: 'FRONT_LOAD' }, /model scope/i],
    ['empty sequence', { empty: true }, /no approved repair sequence/i],
    ['unapproved link', { linkStatus: ReviewStatus.UNREVIEWED }, /not approved/i],
    ['unapproved step', { stepStatus: ReviewStatus.UNREVIEWED }, /unreviewed/i],
    ['technician-only step', { safetyClass: SafetyClass.TECHNICIAN_ONLY }, /technician-only/i],
  ])('rejects %s', async (_label, overrides, reason) => {
    findUniqueMock.mockResolvedValue(codeWithSteps(overrides));

    const result = await getApprovedRepairSequence(errorCodeId, context, true);

    expect(result.eligible).toBe(false);
    expect(result.steps).toEqual([]);
    expect(result.reason).toMatch(reason);
  });

  it('rejects a code from another brand', async () => {
    findUniqueMock.mockResolvedValue({ ...codeWithSteps(), brand: 'OtherBrand' });

    const result = await getApprovedRepairSequence(errorCodeId, context, false);

    expect(result.eligible).toBe(false);
    expect(result.steps).toEqual([]);
    expect(result.reason).toMatch(/not applicable/i);
  });

  it('compares the brand case-insensitively', async () => {
    findUniqueMock.mockResolvedValue({ ...codeWithSteps(), brand: 'TESTBRAND' });

    const result = await getApprovedRepairSequence(errorCodeId, { ...context, brand: 'testbrand' }, false);

    expect(result.eligible).toBe(true);
  });

  it('never returns repair guidance without a confirmed scope', async () => {
    findUniqueMock.mockResolvedValue(codeWithSteps());

    const result = await getApprovedRepairSequence(errorCodeId, { brand: 'TestBrand' }, true);

    expect(result.eligible).toBe(false);
    expect(result.steps).toEqual([]);
    expect(result.reason).toMatch(/model scope/i);
  });
});
