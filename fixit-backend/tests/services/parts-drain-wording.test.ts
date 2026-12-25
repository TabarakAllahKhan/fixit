// "Drain hose" and "drain pipe" name the same washing-machine part. Groq is mocked.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { env } from '../../src/config/env.js';

const { createChatCompletionMock } = vi.hoisted(() => ({ createChatCompletionMock: vi.fn() }));
vi.mock('../../src/services/groq.service.js', () => ({ createChatCompletion: createChatCompletionMock }));

const { buildFallbackPartsQuery, buildPartsQuery, searchReplacementParts } = await import(
  '../../src/services/parts.service.js'
);

const query = {
  brand: 'Samsung',
  modelNumber: 'WA13CK5441BYRT',
  modelSource: 'APPLIANCE' as const,
  component: 'drain hose',
};

async function search(titles: string[], component = query.component) {
  createChatCompletionMock.mockResolvedValue({
    choices: [
      {
        message: {
          executed_tools: [
            {
              type: 'browser_search',
              search_results: { results: titles.map((title, i) => ({ url: `https://shop.example/p/${i}`, title })) },
            },
          ],
        },
      },
    ],
  });
  return (await searchReplacementParts({ ...query, component })).candidates;
}

const originalProvider = env.PARTS_PROVIDER;

beforeEach(() => {
  env.PARTS_PROVIDER = 'groq_browser';
  createChatCompletionMock.mockReset();
  vi.spyOn(console, 'info').mockImplementation(() => {});
});

afterEach(() => {
  env.PARTS_PROVIDER = originalProvider;
  vi.restoreAllMocks();
});

describe('washing-machine drain wording', () => {
  it.each([
    'ADP-4 Washing Machine Drain Pipe 2 Metres 22 mm Samsung (front load only)',
    'Universal Washing Machine Drain Hose Pipe 1.5 Metres',
    'Washing-Machine Water Drain Pipe',
    'Drain Pipe for Automatic Washing Machine',
  ])('shows %s, without claiming it fits', async (title) => {
    const [candidate] = await search([title]);
    expect(candidate).toMatchObject({ partName: title, compatibility: 'POSSIBLE_MATCH' });
    expect(candidate!.reason).toContain('not confirmed to fit your model');
  });

  it('accepts a washing-machine drain hose when a drain pipe is asked for', async () => {
    expect(await search(['Washing Machine Drain Hose'], 'drain pipe')).toHaveLength(1);
  });

  it.each([
    'Kitchen Sink Drain Pipe',
    'PVC Drain Pipe 2 inch',
    'AC Drain Pipe with rubber washer',
    'Dishwasher Drain Pipe',
    'Haier 8kg Washing Machine with Drain Pipe',
    'Washing Machine Inlet Pipe',
  ])('does not show %s', async (title) => {
    expect(await search([title])).toEqual([]);
  });

  it('leaves other parts alone', async () => {
    expect(await search(['Washing Machine Drain Pipe'], 'inlet hose')).toEqual([]);
  });

  it('searches both wordings for a washing machine only', () => {
    const washer = { ...query, applianceType: 'washing machine', country: 'PK' };
    expect(buildPartsQuery(washer)).toContain('drain hose or drain pipe replacement part');
    expect(buildFallbackPartsQuery(washer)).toBe(
      'Samsung washing machine drain hose or drain pipe spare part Pakistan',
    );
    expect(buildFallbackPartsQuery({ ...washer, component: 'drain pipe' })).toContain('drain pipe or drain hose');
    expect(buildPartsQuery({ ...query, applianceType: 'dishwasher' })).not.toContain('pipe');
    expect(buildPartsQuery(query)).not.toContain('pipe');
  });
});

describe('Daraz first for Pakistan', () => {
  const washer = { ...query, applianceType: 'washing machine', country: 'PK' };
  const page = (url: string) => ({
    choices: [
      {
        message: {
          executed_tools: [
            { type: 'browser_search', search_results: { results: [{ url, title: 'Washing Machine Drain Pipe' }] } },
          ],
        },
      },
    ],
  });
  const daraz = 'https://www.daraz.pk/products/drain-pipe-i1.html';
  const other = 'https://shop.example.pk/pipe';
  const sent = () => createChatCompletionMock.mock.calls.map((call) => call[0].messages[1].content);

  it('searches Daraz first, then other sellers, and lists Daraz first', async () => {
    // The other seller is found first by the ranking's input order.
    createChatCompletionMock.mockResolvedValueOnce(page(other)).mockResolvedValueOnce(page(daraz));

    const { candidates } = await searchReplacementParts(washer);

    expect(sent()).toEqual([
      'Samsung washing machine drain hose or drain pipe Daraz daraz.pk Pakistan',
      buildPartsQuery(washer),
    ]);
    expect(candidates.map((item) => item.url)).toEqual([daraz, other]);
    expect(candidates[0]!.compatibility).toBe('POSSIBLE_MATCH');
  });

  it('keeps the Daraz listings when the second search fails', async () => {
    createChatCompletionMock.mockResolvedValueOnce(page(daraz)).mockRejectedValueOnce(new Error('rate limited'));

    const { candidates } = await searchReplacementParts(washer);

    expect(candidates.map((item) => item.url)).toEqual([daraz]);
  });

  it('does not name Daraz for another country', async () => {
    createChatCompletionMock.mockResolvedValue(page(other));

    await searchReplacementParts({ ...washer, country: 'IN' });

    expect(sent().join(' ')).not.toMatch(/daraz/i);
  });
});
