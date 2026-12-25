import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { env } from '../../src/config/env.js';
import { HttpError } from '../../src/utils/httpError.js';
import { detectModelSafetyCategories } from '../../src/services/ai/safety.js';
import { liveGroqBrowserResponse } from '../fixtures/groqBrowserLiveResponse.js';
import {
  L2_MODEL_PAGE_TITLE,
  L2_MODEL_PAGE_URL,
  L2_OPENED_PAGE_TEXT,
  L2_SEARS_URL,
  phaseCDoorGasketResponse,
  phaseCFanMotorResponse,
} from '../fixtures/groqPhaseCResponses.js';

const { createChatCompletionMock } = vi.hoisted(() => ({
  createChatCompletionMock: vi.fn(),
}));

vi.mock('../../src/services/groq.service.js', () => ({
  createChatCompletion: createChatCompletionMock,
}));

import {
  buildPartsQuery,
  classifyCompatibility,
  isValidPartsUrl,
  PARTS_NO_SOURCES_NOTE,
  searchReplacementParts,
} from '../../src/services/parts.service.js';
import { logPartsSearch } from '../../src/utils/aiDiagnostics.js';

const originalPartsProvider = env.PARTS_PROVIDER;
const originalAllowedDomains = env.PARTS_ALLOWED_DOMAINS;
const originalMaxResults = env.PARTS_MAX_RESULTS;

const query = {
  brand: 'LG',
  modelNumber: 'WT-H7550',
  modelSource: 'APPLIANCE' as const,
  component: 'drain pump',
  partNumber: 'AP123456',
};

beforeEach(() => {
  createChatCompletionMock.mockReset();
  env.PARTS_PROVIDER = 'none';
  env.PARTS_ALLOWED_DOMAINS = 'lg.com,partselect.com';
  env.PARTS_MAX_RESULTS = 5;
});

afterEach(() => {
  env.PARTS_PROVIDER = originalPartsProvider;
  env.PARTS_ALLOWED_DOMAINS = originalAllowedDomains;
  env.PARTS_MAX_RESULTS = originalMaxResults;
});

describe('buildPartsQuery', () => {
  it('includes exact brand/model/component and optional part number only', () => {
    expect(buildPartsQuery(query)).toBe('LG WT-H7550 drain pump replacement part part AP123456');
    expect(
      buildPartsQuery({
        brand: 'LG',
        modelNumber: 'WT-H7550',
        modelSource: 'USER_MESSAGE',
        component: 'filter',
      }),
    ).toBe('LG WT-H7550 filter replacement part');
  });
});

describe('isValidPartsUrl', () => {
  it('accepts HTTPS URLs on exact or subdomain allowlisted hosts', () => {
    expect(isValidPartsUrl('https://www.lg.com/us/washers')).toBe(true);
    expect(isValidPartsUrl('https://parts.lg.com/ap123456')).toBe(true);
    expect(isValidPartsUrl('https://partselect.com/parts/ap123456')).toBe(true);
  });

  it('accepts HTTPS URLs on hosts outside the allowlist', () => {
    expect(isValidPartsUrl('https://greecomfort.com/parts')).toBe(true);
    expect(isValidPartsUrl('https://www.greehvac.ca/parts')).toBe(true);
  });

  it('rejects non-HTTPS, credentialed, IP, and single-label URLs', () => {
    expect(isValidPartsUrl('http://lg.com/parts')).toBe(false);
    expect(isValidPartsUrl('https://user:pass@lg.com/parts')).toBe(false);
    expect(isValidPartsUrl('https://127.0.0.1/parts')).toBe(false);
    expect(isValidPartsUrl('https://localhost/parts')).toBe(false);
    expect(isValidPartsUrl('not a url')).toBe(false);
  });
});

describe('classifyCompatibility', () => {
  it('requires trusted evidence of both model and part for VERIFIED', () => {
    expect(
      classifyCompatibility({
        query,
        sourceText: 'Fits WT-H7550 drain pump, part AP123456',
        trustedSource: true,
      }),
    ).toBe('VERIFIED');
  });

  it('never classifies VERIFIED without trusted model provenance', () => {
    expect(
      classifyCompatibility({
        query: { ...query, modelSource: undefined as unknown as 'APPLIANCE' },
        sourceText: 'Fits WT-H7550 drain pump, part AP123456',
        trustedSource: true,
      }),
    ).toBe('POSSIBLE_MATCH');
  });

  it('never upgrades model-only or untrusted evidence to VERIFIED', () => {
    expect(
      classifyCompatibility({
        query,
        sourceText: 'For WT-H7550 washing machines',
        trustedSource: true,
      }),
    ).toBe('POSSIBLE_MATCH');
    expect(
      classifyCompatibility({
        query,
        sourceText: 'Fits WT-H7550 drain pump AP123456',
        trustedSource: false,
      }),
    ).toBe('POSSIBLE_MATCH');
    expect(
      classifyCompatibility({
        query,
        sourceText: 'Generic drain pump',
        trustedSource: true,
      }),
    ).toBe('POSSIBLE_MATCH');
    expect(
      classifyCompatibility({
        query,
        sourceText: 'Generic appliance accessories',
        trustedSource: true,
      }),
    ).toBe('UNKNOWN');
  });

  it('does not treat a longer, similar model number as exact', () => {
    expect(
      classifyCompatibility({
        query,
        sourceText: 'Fits WT-H7550X drain pump AP123456',
        trustedSource: true,
      }),
    ).toBe('POSSIBLE_MATCH');
  });

  it('never classifies explicit non-compatibility as a match', () => {
    expect(
      classifyCompatibility({
        query,
        sourceText: 'Not compatible with WT-H7550 drain pump AP123456',
        trustedSource: true,
      }),
    ).toBe('UNKNOWN');
  });
});

describe('searchReplacementParts', () => {
  it('is disabled by default and makes no provider call', async () => {
    const result = await searchReplacementParts(query);

    expect(result).toEqual({
      note: 'Parts search is disabled by configuration.',
      candidates: [],
    });
    expect(createChatCompletionMock).not.toHaveBeenCalled();
  });

  it('uses controlled browser search and backend-derived compatibility', async () => {
    env.PARTS_PROVIDER = 'groq_browser';
    createChatCompletionMock.mockResolvedValue({
      choices: [
        {
          message: {
            executed_tools: [
              {
                browser_results: [
                  {
                    title: 'AP123456 drain pump for WT-H7550',
                    url: 'https://www.lg.com/us/parts/ap123456',
                    content: 'Genuine drain pump part AP123456 fits model WT-H7550.',
                  },
                  {
                    title: 'Universal drain pump',
                    url: 'https://www.lg.com/universal-pump',
                    content: 'This drain pump is not compatible with every washer.',
                  },
                  {
                    title: 'Unsafe source',
                    url: 'http://lg.com/insecure',
                    content: 'Fits WT-H7550 AP123456',
                  },
                  {
                    title: 'Duplicate',
                    url: 'https://www.lg.com/us/parts/ap123456',
                    content: 'Duplicate of the first result.',
                  },
                ],
              },
            ],
          },
        },
      ],
    });

    const result = await searchReplacementParts(query);

    expect(createChatCompletionMock).toHaveBeenCalledWith(
      expect.objectContaining({
        tools: [{ type: 'browser_search' }],
        tool_choice: 'required',
        messages: expect.arrayContaining([
          expect.objectContaining({ role: 'user', content: buildPartsQuery(query) }),
        ]),
      }),
      undefined,
      // Parts lookup uses its own bounded, configurable timeout.
      {
        timeoutMs: env.PARTS_TIMEOUT_MS,
        maxRetries: 0,
        omitProviderText: true,
        onRemainingTokens: expect.any(Function),
      },
    );
    // The search is not restricted to any list of sites.
    expect(createChatCompletionMock.mock.calls[0]?.[0]).not.toHaveProperty('search_settings');
    expect(result.modelNumberUsed).toBe('WT-H7550');
    expect(result.candidates).toHaveLength(2);
    expect(result.candidates[0]).toMatchObject({
      compatibility: 'VERIFIED',
      partNumber: 'AP123456',
      url: 'https://www.lg.com/us/parts/ap123456',
    });
    expect(result.candidates[1]).toMatchObject({
      compatibility: 'UNKNOWN',
      url: 'https://www.lg.com/universal-pump',
    });
    expect(result.candidates[1]?.partNumber).toBeUndefined();
    expect(result.candidates.every((candidate) => isValidPartsUrl(candidate.url))).toBe(true);
  });

  it('shows relevant Gree listings from unfamiliar sites without claiming they fit', async () => {
    env.PARTS_PROVIDER = 'groq_browser';
    const listing = (title: string, url: string, content?: string) => ({ title, url, content });
    createChatCompletionMock.mockResolvedValue({
      choices: [
        {
          message: {
            executed_tools: [
              {
                browser_results: [
                  listing('Gree fan motor', 'https://www.greecomfort.com/fan-motor'),
                  listing(
                    'Fan motor for GWH12QC',
                    'https://greehvac.ca/fan-motor',
                    'This fan motor is compatible with GWH12QC.',
                  ),
                  listing('Condenser fan motor $89', 'https://unknown-seller.example/p/7'),
                  listing('Gree warranty terms', 'https://greecomfort.com/warranty'),
                  listing('Gree fan motor', 'http://greecomfort.com/insecure'),
                ],
              },
            ],
          },
        },
      ],
    });

    const { candidates } = await searchReplacementParts({
      brand: 'Gree',
      modelNumber: 'GWH12QC',
      modelSource: 'APPLIANCE',
      component: 'fan motor',
    });

    expect(candidates.map((candidate) => candidate.url)).toEqual([
      'https://www.greecomfort.com/fan-motor',
      'https://greehvac.ca/fan-motor',
      'https://unknown-seller.example/p/7',
    ]);
    // A fit statement from a site outside the list does not earn VERIFIED.
    expect(candidates.every((candidate) => candidate.compatibility === 'POSSIBLE_MATCH')).toBe(true);
    for (const candidate of candidates) {
      expect(candidate.reason).toContain('technician or the parts seller');
    }
    // The wording is scanned with the model's own text; it must not block the turn.
    expect(detectModelSafetyCategories(candidates.map((candidate) => candidate.reason))).toEqual([]);
  });

  describe('part name matching', () => {
    const shown = async (component: string, titles: string[], partNumber?: string, content = '') => {
      env.PARTS_PROVIDER = 'groq_browser';
      env.PARTS_MAX_RESULTS = 20;
      createChatCompletionMock.mockResolvedValue({
        choices: [
          {
            message: {
              executed_tools: [
                {
                  browser_results: titles.map((title, index) => ({
                    title,
                    url: `https://seller.example/p/${index}`,
                    content,
                  })),
                },
              ],
            },
          },
        ],
      });
      const { candidates } = await searchReplacementParts({
        brand: 'Gree',
        modelNumber: 'GWH12QC',
        modelSource: 'APPLIANCE',
        component,
        ...(partNumber ? { partNumber } : {}),
      });
      return candidates.map((candidate) => candidate.partName);
    };

    it('drops a page titled for the other unit even when its text names the wanted part', async () => {
      const titles = ['Outdoor fan motor', 'Condenser fan motor', 'Indoor and outdoor fan motors'];
      expect(await shown('indoor fan motor', titles, undefined, 'Related products: indoor fan motor')).toEqual([
        'Indoor and outdoor fan motors',
      ]);
    });

    it('keeps an exact part number whatever the title says', async () => {
      expect(await shown('indoor fan motor', ['Outdoor fan motor 1501308'], '1501308')).toEqual([
        'Outdoor fan motor 1501308',
      ]);
    });

    it('does not require filler words and accepts IDU', async () => {
      expect(await shown('indoor fan motor assembly', ['IDU fan motor'])).toEqual(['IDU fan motor']);
    });

    it('keeps alternative names for the same part', async () => {
      const titles = [
        'Indoor fan motor',
        'Indoor blower motor',
        'Evaporator fan motor',
        'Fan motor for indoor unit',
        'Indoor Fan Motors',
      ];
      expect(await shown('indoor fan motor', titles)).toEqual(titles);
    });

    it('drops other motors and pages that match only the model', async () => {
      expect(
        await shown('indoor fan motor', [
          'Outdoor fan motor',
          'Condenser fan motor GWH12QC',
          'Blower motor',
          'Universal motor',
          'Fan motor',
          'Indoor temperature sensor for GWH12QC',
          'GWH12QC parts list',
        ]),
      ).toEqual([]);
    });

    it('keeps the exact part number whatever the listing is called', async () => {
      expect(await shown('indoor fan motor', ['Motor 1501308', 'Motor 15013089'], '1501308')).toEqual([
        'Motor 1501308',
      ]);
    });

    it('does not verify a fit statement that uses another name for the part', () => {
      const gree = {
        brand: 'Gree',
        modelNumber: 'GWH12QC',
        modelSource: 'APPLIANCE' as const,
        component: 'indoor fan motor',
      };
      const classify = (sourceText: string) =>
        classifyCompatibility({ query: gree, sourceText, trustedSource: true });

      expect(classify('This indoor fan motor fits GWH12QC.')).toBe('VERIFIED');
      expect(classify('This indoor blower motor fits GWH12QC.')).toBe('POSSIBLE_MATCH');
    });
  });

  it('words an unknown match so that it does not trip the safety gate', async () => {
    env.PARTS_PROVIDER = 'groq_browser';
    createChatCompletionMock.mockResolvedValue({
      choices: [
        {
          message: {
            executed_tools: [
              {
                browser_results: [
                  {
                    title: 'Drain pump',
                    url: 'https://seller.example/pump',
                    content: 'This drain pump does not fit all models.',
                  },
                ],
              },
            ],
          },
        },
      ],
    });

    const { candidates } = await searchReplacementParts(query);

    expect(candidates[0]).toMatchObject({ compatibility: 'UNKNOWN' });
    expect(detectModelSafetyCategories([candidates[0]!.reason])).toEqual([]);
  });

  it('requires exact model information before enabling search', async () => {
    env.PARTS_PROVIDER = 'groq_browser';

    const result = await searchReplacementParts({
      brand: 'LG',
      modelNumber: '',
      modelSource: 'APPLIANCE',
      component: 'pump',
    });

    expect(result.note).toMatch(/exact brand, model number and component/i);
    expect(result.candidates).toEqual([]);
    expect(createChatCompletionMock).not.toHaveBeenCalled();
  });

  it('refuses model-specific provider calls without trusted model provenance', async () => {
    env.PARTS_PROVIDER = 'groq_browser';

    const result = await searchReplacementParts({
      brand: 'LG',
      modelNumber: 'WT-H7550',
      component: 'drain pump',
    } as Parameters<typeof searchReplacementParts>[0]);

    expect(result.note).toMatch(/trusted appliance model/i);
    expect(result.candidates).toEqual([]);
    expect(createChatCompletionMock).not.toHaveBeenCalled();
  });

  it('honours the configured result cap', async () => {
    env.PARTS_PROVIDER = 'groq_browser';
    env.PARTS_MAX_RESULTS = 1;
    createChatCompletionMock.mockResolvedValue({
      choices: [
        {
          message: {
            executed_tools: [
              {
                browser_results: [
                  {
                    title: 'First pump',
                    url: 'https://lg.com/1',
                    content: 'drain pump information',
                  },
                  {
                    title: 'Second pump',
                    url: 'https://lg.com/2',
                    content: 'drain pump information',
                  },
                ],
              },
            ],
          },
        },
      ],
    });

    const result = await searchReplacementParts(query);
    expect(result.candidates).toHaveLength(1);
  });

  it('rejects malformed and irrelevant browser results', async () => {
    env.PARTS_PROVIDER = 'groq_browser';
    createChatCompletionMock.mockResolvedValue({
      choices: [
        {
          message: {
            executed_tools: [
              {
                browser_results: [
                  null,
                  { title: '', url: 'https://lg.com/bad-title' },
                  { title: 'Missing URL' },
                  { title: 'Laundry guide', url: 'https://lg.com/guide', content: 'Care instructions' },
                  {
                    title: 'Valid pump listing',
                    url: 'https://lg.com/pump',
                    content: 'Replacement drain pump for many washers.',
                  },
                ],
              },
            ],
          },
        },
      ],
    });

    const result = await searchReplacementParts(query);

    expect(result.candidates).toHaveLength(1);
    expect(result.candidates[0]?.url).toBe('https://lg.com/pump');
    expect(result.candidates[0]?.compatibility).toBe('POSSIBLE_MATCH');
  });

  it('extracts candidates from the observed live search_results fixture', async () => {
    env.PARTS_PROVIDER = 'groq_browser';
    createChatCompletionMock.mockResolvedValue(liveGroqBrowserResponse);

    const result = await searchReplacementParts(query);

    expect(result.candidates.length).toBeGreaterThan(0);
    expect(result.candidates[0]?.url).toBe('https://www.lg.com/us/support/washers/wt-h7550');
    expect(result.candidates.every((candidate) => isValidPartsUrl(candidate.url))).toBe(true);
  });

  it('uses opened-page content from the live response but never attaches tool.output to another URL', async () => {
    env.PARTS_PROVIDER = 'groq_browser';
    createChatCompletionMock.mockResolvedValue({
      choices: [
        {
          message: {
            executed_tools: [
              {
                name: 'browser.search',
                type: 'browser_search',
                search_results: {
                  results: [
                    {
                      title: 'Generic support page',
                      url: 'https://www.lg.com/support/generic',
                      content: '',
                      score: 0.8,
                    },
                  ],
                },
                output: `Fits ${query.modelNumber} drain pump, part ${query.partNumber}`,
              },
              {
                name: 'browser.open',
                type: 'browser.open',
                search_results: {
                  results: [
                    {
                      title: 'Drain pump listing',
                      url: 'https://www.lg.com/parts/drain-pump',
                      content: `Fits ${query.modelNumber} drain pump, part ${query.partNumber}.`,
                      score: 0.99,
                    },
                  ],
                },
                output: `Fits ${query.modelNumber} drain pump, part ${query.partNumber}`,
              },
            ],
          },
        },
      ],
    });

    const result = await searchReplacementParts(query);

    expect(result.candidates).toHaveLength(1);
    expect(result.candidates[0]).toMatchObject({
      url: 'https://www.lg.com/parts/drain-pump',
      compatibility: 'VERIFIED',
      partNumber: query.partNumber,
    });
  });

  describe('Phase C live evidence', () => {
    const samsung = (component: string) => ({
      brand: 'Samsung',
      modelNumber: 'RF28T5001SR',
      modelSource: 'APPLIANCE' as const,
      component,
    });

    beforeEach(() => {
      env.PARTS_PROVIDER = 'groq_browser';
      env.PARTS_ALLOWED_DOMAINS = 'repairclinic.com,searspartsdirect.com,appliancepartspros.com';
    });

    it('does not verify the L2 model page from maintenance advice', () => {
      expect(
        classifyCompatibility({
          query: samsung('door gasket'),
          sourceText: `${L2_MODEL_PAGE_TITLE}\n${L2_OPENED_PAGE_TEXT}`,
          trustedSource: true,
        }),
      ).toBe('POSSIBLE_MATCH');
    });

    it('keeps one L2 listing per URL and uses the fetched page text', async () => {
      createChatCompletionMock.mockResolvedValue(phaseCDoorGasketResponse);

      const { candidates } = await searchReplacementParts({ ...samsung('door gasket'), partNumber: 'DA97-13015J' });

      expect(candidates.map((candidate) => candidate.url)).toEqual([L2_SEARS_URL, L2_MODEL_PAGE_URL]);
      // The part number appears only in the opened page's text.
      expect(candidates[1]).toMatchObject({
        partName: L2_MODEL_PAGE_TITLE,
        partNumber: 'DA97-13015J',
        compatibility: 'POSSIBLE_MATCH',
      });
      expect(JSON.stringify(candidates)).not.toMatch(/\$|in stock/i);
    });

    it('does not let a later empty entry replace fetched text', async () => {
      const [searched, opened] = phaseCDoorGasketResponse.choices[0]!.message.executed_tools;
      createChatCompletionMock.mockResolvedValue({
        choices: [{ message: { executed_tools: [opened, searched] } }],
      });

      const { candidates } = await searchReplacementParts({ ...samsung('door gasket'), partNumber: 'DA97-13015J' });
      const modelPage = candidates.filter((candidate) => candidate.url === L2_MODEL_PAGE_URL);

      expect(modelPage).toHaveLength(1);
      expect(modelPage[0]).toMatchObject({ partName: L2_MODEL_PAGE_TITLE, partNumber: 'DA97-13015J' });
    });

    it('shows the fan motor listing and not the L1 model catalogue that omits it', async () => {
      createChatCompletionMock.mockResolvedValue(phaseCFanMotorResponse);

      const { candidates } = await searchReplacementParts(samsung('evaporator fan motor'));

      // The listing outside the allowlist is shown, and not as verified. The
      // catalogue matches the model only.
      expect(candidates).toHaveLength(1);
      expect(candidates[0]).toMatchObject({
        url: 'https://partsdr.com/part/da31-00334c-evaporator-fan-motor',
        compatibility: 'POSSIBLE_MATCH',
      });
    });
  });

  it.each([
    ['Fits WT-H7550 washers.\nDrain pump AP123456.', 'POSSIBLE_MATCH'],
    ['WT-H7550 drain pump. This hose fits most washers.', 'POSSIBLE_MATCH'],
    ['Replace the drain pump on your WT-H7550 when it leaks.', 'POSSIBLE_MATCH'],
    ['Check that this drain pump fits your WT-H7550.', 'POSSIBLE_MATCH'],
    ['Compatibility: WT-H7550 drain pump AP123456', 'POSSIBLE_MATCH'],
    ['Will this drain pump fit? My model is compatible with WT-H7550 drain pump?', 'POSSIBLE_MATCH'],
    ['This drain pump replaces the original on WT-H7550.', 'VERIFIED'],
    ['This drain pump is compatible with WT-H7550.', 'VERIFIED'],
  ])('relates compatibility wording to the part and model: %s', (sourceText, expected) => {
    expect(classifyCompatibility({ query, sourceText, trustedSource: true })).toBe(expected);
  });

  it('propagates provider failures for the orchestrator to degrade safely', async () => {
    env.PARTS_PROVIDER = 'groq_browser';
    createChatCompletionMock.mockRejectedValueOnce(
      new HttpError(503, 'AI_RATE_LIMITED', 'AI provider is rate limited'),
    );

    await expect(searchReplacementParts(query)).rejects.toMatchObject({
      code: 'AI_RATE_LIMITED',
    });
  });
});

describe('empty search note', () => {
  it('calls it a web search and does not report the part unavailable or incompatible', async () => {
    env.PARTS_PROVIDER = 'groq_browser';
    createChatCompletionMock.mockResolvedValue({ choices: [] });

    const result = await searchReplacementParts(query);

    expect(result.candidates).toEqual([]);
    expect(result.note).toBe(PARTS_NO_SOURCES_NOTE);
    expect(result.note).toContain('web search, not a parts database');
    expect(result.note).toContain('does not show that the part is unavailable or incompatible');
  });

  // The note is scanned with the model's own text; it must not block the turn.
  it('does not trip the safety gate', () => {
    expect(detectModelSafetyCategories([PARTS_NO_SOURCES_NOTE])).toEqual([]);
  });
});

describe('searchReplacementParts diagnostics', () => {
  function loggedLines(spy: { mock: { calls: unknown[][] } }): Record<string, unknown>[] {
    return spy.mock.calls
      .map(([line]) => JSON.parse(String(line)) as Record<string, unknown>)
      .filter((entry) => entry.event === 'parts.search');
  }

  it('logs counts and bare hostnames for each filtering stage, and nothing else', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => undefined);
    env.PARTS_PROVIDER = 'groq_browser';
    createChatCompletionMock.mockResolvedValue({
      choices: [
        {
          message: {
            executed_tools: [
              {
                browser_results: [
                  { title: 'Gree AC compressor', url: 'https://gree.example/p/1?session=SECRET-TOKEN#frag' },
                  { title: 'Seller', url: 'https://user:hunter2@shop.example/WT-H7550/AP123456' },
                  { title: 'Plain http', url: 'http://lg.com/insecure' },
                  { title: 'Laundry guide', url: 'https://lg.com/guide', content: 'Care instructions' },
                  { title: 'Valid pump listing', url: 'https://lg.com/pump', content: 'Replacement drain pump.' },
                ],
              },
            ],
          },
        },
      ],
    });

    const result = await searchReplacementParts(query);
    expect(result.candidates).toHaveLength(1);

    const [entry] = loggedLines(info);
    expect(entry).toMatchObject({
      level: 'info',
      rawResults: 5,
      urlSurvivors: 3,
      relevanceSurvivors: 1,
      capped: false,
      elapsedMs: expect.any(Number),
      timeoutMs: env.PARTS_TIMEOUT_MS,
      timedOut: false,
      toolsExecuted: 1,
      parseFailures: 0,
      urlRejected: {
        count: 2,
        hosts: [
          { host: 'shop.example', count: 1 },
          { host: 'lg.com', count: 1 },
        ],
        unparsed: 0,
      },
      relevanceRejected: {
        count: 2,
        hosts: [
          { host: 'gree.example', count: 1 },
          { host: 'lg.com', count: 1 },
        ],
        unparsed: 0,
      },
    });

    const line = JSON.stringify(info.mock.calls);
    for (const forbidden of [
      'SECRET-TOKEN',
      'hunter2',
      'WT-H7550',
      'AP123456',
      'drain pump',
      'Gree AC compressor',
      'Care instructions',
      '/p/1',
      '/guide',
    ]) {
      expect(line).not.toContain(forbidden);
    }
    info.mockRestore();
  });

  it('reports a result set the provider left empty as zero everywhere', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => undefined);
    env.PARTS_PROVIDER = 'groq_browser';
    createChatCompletionMock.mockResolvedValue({ choices: [{ message: { content: 'nothing' } }] });

    const result = await searchReplacementParts(query);

    expect(result.candidates).toEqual([]);
    expect(loggedLines(info)[0]).toMatchObject({
      rawResults: 0,
      urlSurvivors: 0,
      relevanceSurvivors: 0,
      urlRejected: { count: 0, hosts: [] },
    });
    info.mockRestore();
  });

  it('tells apart no tool call, an empty search and unparseable results', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => undefined);
    env.PARTS_PROVIDER = 'groq_browser';
    const reply = (tools?: unknown[]) => ({ choices: [{ message: { executed_tools: tools } }] });
    createChatCompletionMock
      .mockResolvedValueOnce(reply())
      .mockResolvedValueOnce(reply([{ type: 'browser_search', search_results: { results: [] } }]))
      .mockResolvedValueOnce(
        reply([{ type: 'browser_search', search_results: { results: [{ title: 'No URL' }, null] } }]),
      );

    for (let i = 0; i < 3; i += 1) await searchReplacementParts(query);

    expect(loggedLines(info)).toMatchObject([
      { toolsExecuted: 0, rawResults: 0, parseFailures: 0 },
      { toolsExecuted: 1, rawResults: 0, parseFailures: 0 },
      { toolsExecuted: 1, rawResults: 0, parseFailures: 2 },
    ]);
    info.mockRestore();
  });

  it('logs at most 50 rejected hosts, each with its result count, most frequent first', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => undefined);
    // The extractor reads at most 50 results, so this exercises the logger itself.
    const urls = Array.from({ length: 60 }, (_, i) => `https://h${i}.example/x`);
    logPartsSearch({
      elapsedMs: 1,
      timeoutMs: 2,
      timedOut: false,
      toolsExecuted: 1,
      parseFailures: 0,
      rawResults: 62,
      urlSurvivors: 0,
      relevanceSurvivors: 0,
      capped: false,
      urlRejectedUrls: [...urls, 'https://h59.example/y', 'https://h59.example/z'],
      relevanceRejectedHosts: [],
      countryRequested: false,
      fallback: 'not_needed',
      keptHosts: [],
      localSignalHosts: [],
      excludedByLimitHosts: [],
      otherUnitRejectedHosts: [],
    });

    const rejected = loggedLines(info)[0]?.urlRejected as { count: number; hosts: unknown[] };
    expect(rejected.count).toBe(62);
    expect(rejected.hosts).toHaveLength(50);
    expect(rejected.hosts[0]).toEqual({ host: 'h59.example', count: 3 });
    info.mockRestore();
  });

  it('makes a single attempt bounded by PARTS_TIMEOUT_MS', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => undefined);
    env.PARTS_PROVIDER = 'groq_browser';
    createChatCompletionMock.mockResolvedValue({ choices: [] });

    await searchReplacementParts(query);

    expect(createChatCompletionMock.mock.calls[0]?.[2]).toEqual({
      timeoutMs: env.PARTS_TIMEOUT_MS,
      maxRetries: 0,
      omitProviderText: true,
      onRemainingTokens: expect.any(Function),
    });
    info.mockRestore();
  });

  it('logs nothing when the provider is disabled or the call fails', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => undefined);
    await searchReplacementParts(query);
    env.PARTS_PROVIDER = 'groq_browser';
    createChatCompletionMock.mockRejectedValueOnce(new HttpError(503, 'AI_RATE_LIMITED', 'limited'));
    await expect(searchReplacementParts(query)).rejects.toBeDefined();
    expect(loggedLines(info)).toEqual([]);
    info.mockRestore();
  });
});
