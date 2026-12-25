import { beforeEach, describe, expect, it, vi } from 'vitest';
import { env } from '../../src/config/env.js';
import { toolCallResponse } from '../helpers/fake-ai-provider.js';
import { resolveTrustedApplianceIdentity } from '../../src/services/ai/appliance-identity.js';
import {
  emptyDiagnosisContext,
  parseDiagnosisContext,
  type DiagnosisContextDto,
  type PartsDto,
} from '../../src/validators/ai.validator.js';

const { createInteractionMock, createChatCompletionMock } = vi.hoisted(() => ({
  createInteractionMock: vi.fn(),
  createChatCompletionMock: vi.fn(),
}));

vi.mock('../../src/services/ai/providers/gemini.js', async () =>
  (await import('../helpers/fake-ai-provider.js')).fakeGeminiModule(createInteractionMock),
);
vi.mock('../../src/services/groq.service.js', () => ({ createChatCompletion: createChatCompletionMock }));
vi.mock('../../src/services/knowledge.service.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/services/knowledge.service.js')>();
  return { ...actual, searchErrorCodes: vi.fn(), getApprovedRepairSequence: vi.fn() };
});

import { runDiagnosisTurn, type OrchestratorInput } from '../../src/services/ai/orchestrator.js';
import { detectModelSafetyCategories } from '../../src/services/ai/safety.js';
import {
  claimsNoSiteAccess,
  detectRequestedCountry,
  sellerSignal,
  withoutLocation,
} from '../../src/services/ai/parts-location.js';
import {
  buildFallbackPartsQuery,
  buildPartsQuery,
  searchReplacementParts,
} from '../../src/services/parts.service.js';

const MODEL = 'WA13CK5441BYRT';
const query = {
  brand: 'Samsung',
  modelNumber: MODEL,
  modelSource: 'APPLIANCE' as const,
  component: 'drain pump',
};

beforeEach(() => {
  createInteractionMock.mockReset();
  createChatCompletionMock.mockReset();
  env.PARTS_PROVIDER = 'groq_browser';
  env.PARTS_MAX_RESULTS = 5;
  vi.spyOn(console, 'info').mockImplementation(() => undefined);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

describe('detectRequestedCountry', () => {
  it.each([
    ['find parts from Pakistani websites', 'PK'],
    ['search Pakistani websites', 'PK'],
    ['can you search local stores in Pakistan', 'PK'],
    ['these are international, I asked for Pakistani websites', 'PK'],
    ['find a drain pump, ships to the UAE', 'AE'],
    ['international sellers are fine too', 'ANY'],
  ])('reads "%s" as %s', (text, code) => {
    expect(detectRequestedCountry(text)).toBe(code);
  });

  it.each([
    'find parts',
    'it was made in China',
    'I bought it in India last year',
    'not from Indian websites',
    'the Turkish coffee setting does not work',
    'these are international',
  ])('reads no country in "%s"', (text) => {
    expect(detectRequestedCountry(text)).toBeUndefined();
  });
});

describe('claimsNoSiteAccess', () => {
  it.each([
    "I don't have access to Pakistani websites or local stores.",
    'I cannot browse local stores.',
    'My search tool does not have access to sites in Pakistan.',
    'I’m unable to check Pakistani sellers.',
  ])('flags "%s"', (text) => {
    expect(claimsNoSiteAccess(text)).toBe(true);
  });

  it.each([
    'I cannot check your appliance from here.',
    'These sites do not list a price.',
    'I cannot confirm that the seller delivers to you.',
  ])('keeps "%s"', (text) => {
    expect(claimsNoSiteAccess(text)).toBe(false);
  });
});

describe('sellerSignal', () => {
  it('reads the web address first, then the page text', () => {
    expect(sellerSignal('https://parts.example.pk/pump', '', 'PK')).toBe('ADDRESS');
    expect(sellerSignal('https://www.samsung.com/pk/pump', '', 'PK')).toBe('ADDRESS');
    expect(sellerSignal('https://shop.example/pump', 'Price PKR 4,000', 'PK')).toBe('PAGE_TEXT');
    expect(sellerSignal('https://shop.example/pump', 'Drain pump', 'PK')).toBe('NONE');
  });
});

function groqResults(urls: string[]) {
  return {
    choices: [
      {
        message: {
          executed_tools: [
            {
              type: 'browser_search',
              search_results: { results: urls.map((url) => ({ url, title: 'Drain pump' })) },
            },
          ],
        },
      },
    ],
  };
}

const international = Array.from({ length: 7 }, (_, i) => `https://intl${i}.example/pump`);

describe('country preference in the parts search', () => {
  it('names the country in the query only when one was asked for', () => {
    expect(buildPartsQuery({ ...query, country: 'PK' })).toBe(
      `Samsung ${MODEL} drain pump replacement part seller in Pakistan`,
    );
    expect(buildPartsQuery(query)).toBe(`Samsung ${MODEL} drain pump replacement part`);
  });

  it('ranks a likely local seller first even when it arrives after the limit', async () => {
    createChatCompletionMock.mockResolvedValue(groqResults([...international, 'https://shop.example.pk/pump']));

    const result = await searchReplacementParts({ ...query, country: 'PK' });

    const request = createChatCompletionMock.mock.calls[0]![0];
    expect(request.messages[1].content).toBe('Samsung drain pump Daraz daraz.pk Pakistan');
    expect(result.candidates).toHaveLength(5);
    expect(result.candidates.map((item) => item.url)).toEqual([
      'https://shop.example.pk/pump',
      ...international.slice(0, 4),
    ]);
    expect(result.candidates.map((item) => item.sellerSignal)).toEqual(['ADDRESS', 'NONE', 'NONE', 'NONE', 'NONE']);
    expect(result.candidates.every((item) => item.reason.includes('Location and delivery are not confirmed.'))).toBe(true);
    expect(result.candidates.every((item) => item.compatibility !== 'VERIFIED')).toBe(true);
    expect(detectModelSafetyCategories(result.candidates.map((item) => item.reason))).toEqual([]);
  });

  it('keeps the provider order and says nothing about location without a country', async () => {
    createChatCompletionMock.mockResolvedValue(groqResults([...international, 'https://shop.example.pk/pump']));

    const result = await searchReplacementParts(query);

    expect(result.candidates.map((item) => item.url)).toEqual(international.slice(0, 5));
    expect(result.candidates[0]!.reason).not.toContain('delivery');
    expect(result.candidates[0]!.sellerSignal).toBeUndefined();
  });

  it('logs each returned host with what happened to it', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => undefined);
    createChatCompletionMock.mockResolvedValue(groqResults([...international, 'https://shop.example.pk/pump']));

    await searchReplacementParts({ ...query, country: 'PK' });

    const line = String(info.mock.calls.at(-1)![0]);
    expect(JSON.parse(line)).toMatchObject({
      countryRequested: true,
      capped: true,
      kept: { count: 5 },
      localSignal: { count: 1, hosts: [{ host: 'shop.example.pk', count: 1 }] },
      excludedByLimit: { count: 3 },
      relevanceRejected: { count: 0 },
      otherUnitRejected: { count: 0 },
    });
    expect(line).not.toContain(MODEL);
  });
});

const listing: PartsDto['candidates'][number] = {
  partName: 'Drain pump',
  sourceName: 'intl.example',
  url: 'https://intl.example/pump',
  compatibility: 'UNKNOWN',
  reason: 'Backend-classified.',
  sellerSignal: 'NONE',
};

function turn(userContent: string, context: Partial<DiagnosisContextDto> = {}): OrchestratorInput {
  return {
    identity: resolveTrustedApplianceIdentity({
      appliance: { brand: 'Samsung', modelNumber: MODEL },
      currentUserContent: userContent,
      userMessages: [],
    }),
    context: { ...emptyDiagnosisContext(), ...context },
    history: [],
    userContent,
    knowledge: { unverified: false, errorCodes: [], repairSteps: [] },
    includeUnreviewed: false,
    partsSearch: vi.fn().mockResolvedValue({ note: 'Backend.', candidates: [listing] }),
  };
}

function script(component: string, reply = 'Here is what I can tell you.') {
  createInteractionMock
    .mockResolvedValueOnce(toolCallResponse('find_replacement_parts', { component }, 'lookup'))
    .mockResolvedValueOnce(
      toolCallResponse('submit_diagnosis_outcome', { reply, outcome: 'NEEDS_CLARIFICATION' }, 'submit'),
    );
}

describe('follow-up searches for a country', () => {
  it.each([
    'search Pakistani websites',
    'can you search local stores in Pakistan',
    'these are international, I asked for Pakistani websites',
  ])('runs a new search for the same part and model on "%s"', async (text) => {
    // The model names a different part; the backend repeats the earlier one.
    script('lid switch');
    const input = turn(text, { lastSearchedPart: 'drain pump' });

    const result = await runDiagnosisTurn(input);

    expect(createInteractionMock.mock.calls[0]![0].toolChoice).toEqual({
      mode: 'specific',
      name: 'find_replacement_parts',
    });
    expect(input.partsSearch).toHaveBeenCalledWith(
      expect.objectContaining({ modelNumber: MODEL, component: 'drain pump', country: 'PK' }),
    );
    expect(result.reply).toContain('none of these listings shows a sign of a seller there');
    expect(parseDiagnosisContext(result.nextContext)).toMatchObject({
      partsCountry: 'PK',
      lastSearchedPart: 'drain pump',
    });
  });

  it('remembers the part and country of the first search', async () => {
    script('drain pump');
    const result = await runDiagnosisTurn(turn('find me the drain pump from Pakistani websites'));

    expect(result.nextContext).toMatchObject({ partsCountry: 'PK', lastSearchedPart: 'drain pump' });
  });

  it('keeps the country for a retry and drops it when the user lifts it', async () => {
    const context = { partsCountry: 'PK', lastSearchedPart: 'drain pump' };
    script('drain pump');
    const retry = turn('search again', context);
    await runDiagnosisTurn(retry);
    expect(retry.partsSearch).toHaveBeenCalledWith(expect.objectContaining({ country: 'PK' }));

    script('drain pump');
    const lifted = turn('find parts, any country', context);
    const result = await runDiagnosisTurn(lifted);
    expect(lifted.partsSearch).toHaveBeenCalledWith(expect.not.objectContaining({ country: expect.anything() }));
    expect(result.nextContext.partsCountry).toBeUndefined();
  });

  it('does not force a search when nothing was searched before', async () => {
    createInteractionMock.mockResolvedValueOnce(
      toolCallResponse(
        'submit_diagnosis_outcome',
        { reply: "I don't have access to Pakistani websites.", outcome: 'NEEDS_CLARIFICATION' },
        'submit',
      ),
    );
    const input = turn('search Pakistani websites');

    const result = await runDiagnosisTurn(input);

    expect(input.partsSearch).not.toHaveBeenCalled();
    expect(result.reply).not.toContain("don't have access");
    expect(result.reply).toContain('No new parts search ran for that message');
  });

  it('replaces a no-access claim with what the search found', async () => {
    script('drain pump', 'I do not have access to local stores in Pakistan.');

    const result = await runDiagnosisTurn(turn('find parts from Pakistani websites'));

    expect(result.reply).not.toContain('do not have access');
    expect(result.reply).toContain('I included Pakistan in the web search');
  });

  it('still refuses a restricted part on a follow-up', async () => {
    const input = turn('search Pakistani websites', { lastSearchedPart: 'thermal fuse' });

    const result = await runDiagnosisTurn(input);

    expect(input.partsSearch).not.toHaveBeenCalled();
    expect(result.reply).toContain('not safe for you to buy or fit');
  });
});

describe('everyday phrasings and location words in the part name', () => {
  it.each([
    'search on websites of Pakistan',
    'find it on pakistani ecommerce websites',
    'find parts for Pakistan',
    'show pakistani results',
    'find pakistani parts',
  ])('detects the country in "%s"', (text) => {
    expect(detectRequestedCountry(text)).toBe('PK');
  });

  it.each([
    ['drain pump from Pakistani websites', 'drain pump'],
    ['drain pump (Pakistan)', 'drain pump'],
    ['pakistani drain pump', 'drain pump'],
    ['drain pump', 'drain pump'],
  ])('keeps only the part in "%s"', (component, part) => {
    expect(withoutLocation(component)).toBe(part);
  });
});

describe('fallback search without the model number', () => {
  const pulsator = { ...query, component: 'pulsator', applianceType: 'washing machine', country: 'IN' };
  const results = (items: { url: string; title: string }[]) => ({
    choices: [{ message: { executed_tools: [{ type: 'browser_search', search_results: { results: items } }] } }],
  });
  const intl = { url: 'https://intl.example/pulsator', title: `Samsung ${MODEL} pulsator` };
  const generic = { url: 'https://shop.example.in/pulsator', title: 'Samsung washing machine pulsator' };
  const sentQueries = () => createChatCompletionMock.mock.calls.map((call) => call[0].messages[1].content);

  it('leaves the model number out of the fallback query', () => {
    expect(buildFallbackPartsQuery(pulsator)).toBe('Samsung washing machine pulsator spare part India');
    expect(buildFallbackPartsQuery({ ...query, component: 'pulsator', country: 'IN' })).toBe(
      'Samsung pulsator spare part India',
    );
  });

  it('runs once when nothing local is found, and keeps the international listing', async () => {
    createChatCompletionMock.mockResolvedValueOnce(results([intl])).mockResolvedValueOnce(results([intl, generic]));

    const result = await searchReplacementParts(pulsator);

    expect(sentQueries()).toEqual([
      `Samsung ${MODEL} pulsator replacement part seller in India`,
      'Samsung washing machine pulsator spare part India',
    ]);
    expect(result.candidates.map((item) => item.url)).toEqual([generic.url, intl.url]);
    expect(result.modelNumberUsed).toBe(MODEL);
  });

  it('runs once even when it finds nothing local either', async () => {
    createChatCompletionMock.mockResolvedValue(results([intl]));

    await searchReplacementParts(pulsator);

    expect(createChatCompletionMock).toHaveBeenCalledTimes(2);
  });

  const locals = (count: number) =>
    Array.from({ length: count }, (_, i) => ({ url: `https://shop${i}.example.in/pulsator`, title: 'Washer pulsator' }));
  const searchLog = () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => undefined);
    return () => JSON.parse(String(info.mock.calls.at(-1)![0]));
  };

  it.each([
    [0, 2],
    [1, 2],
    [2, 2],
    [3, 1],
  ])('with %i local part listings, searches %i time(s)', async (count, searches) => {
    createChatCompletionMock.mockResolvedValue(results([intl, ...locals(count)]));
    const logged = searchLog();

    const result = await searchReplacementParts(pulsator);

    expect(createChatCompletionMock).toHaveBeenCalledTimes(searches);
    // Repeated results are one listing each, and the international one stays.
    expect(result.candidates.map((item) => item.url)).toEqual([...locals(count), intl].map((item) => item.url));
    expect(logged()).toMatchObject({ fallback: searches === 2 ? 'succeeded' : 'not_needed', localPartListings: count });
  });

  it('does not count a repeated URL or a whole appliance that mentions the part', async () => {
    const [first, second] = locals(2);
    const appliance = {
      url: 'https://appliances.example.in/washer',
      title: 'Samsung washing machine price',
      content: 'Has a steel pulsator.',
    };
    createChatCompletionMock.mockResolvedValue(
      results([first!, second!, { ...first!, url: `${first!.url}#reviews` }, appliance]),
    );
    const logged = searchLog();

    await searchReplacementParts(pulsator);

    expect(createChatCompletionMock).toHaveBeenCalledTimes(2);
    expect(logged()).toMatchObject({ localPartListings: 2, localSignal: { count: 3 } });
  });

  it('does not run when no country was asked for', async () => {
    createChatCompletionMock.mockResolvedValue(results([intl]));
    const logged = searchLog();

    await searchReplacementParts({ ...query, component: 'pulsator' });

    expect(createChatCompletionMock).toHaveBeenCalledTimes(1);
    expect(logged().fallback).toBe('not_needed');
    expect(logged()).not.toHaveProperty('localPartListings');
  });

  it('never marks a generic part VERIFIED, even from an allowlisted source', async () => {
    const domains = env.PARTS_ALLOWED_DOMAINS;
    env.PARTS_ALLOWED_DOMAINS = 'shop.example.in';
    createChatCompletionMock
      .mockResolvedValueOnce(results([]))
      .mockResolvedValueOnce(
        results([{ url: generic.url, title: 'Samsung washing machine pulsator, compatible with Samsung washers' }]),
      );

    const result = await searchReplacementParts(pulsator);
    env.PARTS_ALLOWED_DOMAINS = domains;

    expect(result.candidates.map((item) => item.compatibility)).toEqual(['POSSIBLE_MATCH']);
  });

  it('keeps the first listings when the fallback fails', async () => {
    createChatCompletionMock.mockResolvedValueOnce(results([intl])).mockRejectedValueOnce(new Error('timeout'));

    const result = await searchReplacementParts(pulsator);

    expect(result.candidates.map((item) => item.url)).toEqual([intl.url]);
  });

  it('takes the appliance type only from what the user wrote', async () => {
    script('drain pump');
    const named = turn('my washing machine needs a drain pump, find it from Indian websites');
    await runDiagnosisTurn(named);
    expect(named.partsSearch).toHaveBeenCalledWith(expect.objectContaining({ applianceType: 'washing machine' }));

    script('drain pump');
    const unnamed = turn('find me the drain pump from Indian websites');
    await runDiagnosisTurn(unnamed);
    expect(unnamed.partsSearch).toHaveBeenCalledWith(
      expect.not.objectContaining({ applianceType: expect.anything() }),
    );
  });
});
