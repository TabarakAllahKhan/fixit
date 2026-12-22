// Shared contract: the same orchestrator scenarios against every real adapter,
// with only the provider SDKs and the knowledge lookup mocked. Each adapter must
// produce the same OrchestratorResult and call the same backend services, which
// guards against business logic leaking into an adapter.
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { resolveTrustedApplianceIdentity } from '../../src/services/ai/appliance-identity.js';
import type { OrchestratorInput, runDiagnosisTurn } from '../../src/services/ai/orchestrator.js';
import { emptyDiagnosisContext, type KnowledgeDto, type PartsDto } from '../../src/validators/ai.validator.js';

const { geminiCreate, openaiCreate, searchErrorCodes } = vi.hoisted(() => ({
  geminiCreate: vi.fn(),
  openaiCreate: vi.fn(),
  searchErrorCodes: vi.fn(),
}));

vi.mock('@google/genai', () => ({
  GoogleGenAI: class {
    interactions = { create: geminiCreate };
  },
}));
vi.mock('openai', async (importOriginal) => ({
  ...(await importOriginal<typeof import('openai')>()),
  default: class {
    responses = { create: openaiCreate };
  },
}));
vi.mock('../../src/services/knowledge.service.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/services/knowledge.service.js')>()),
  searchErrorCodes,
}));

const PROVIDERS = ['gemini', 'openai'] as const;
type Provider = (typeof PROVIDERS)[number];

type Call = { name: string; args: Record<string, unknown> | string };
type Turn = { calls?: Call[]; text?: string };
type OpenAiRequest = { tools: { name: string; parameters: { properties: object } }[] };

const MODEL = 'WW80T3040WW';
const knowledge: KnowledgeDto = { unverified: false, errorCodes: [], repairSteps: [] };
const run = {} as Record<Provider, typeof runDiagnosisTurn>;

beforeAll(async () => {
  for (const name of PROVIDERS) {
    vi.resetModules();
    process.env.AI_PROVIDER = name;
    process.env.OPENAI_API_KEY = 'sk-test-dummy-openai-key';
    process.env.OPENAI_MODEL = 'test-model';
    run[name] = (await import('../../src/services/ai/orchestrator.js')).runDiagnosisTurn;
  }
  delete process.env.AI_PROVIDER;
  delete process.env.OPENAI_API_KEY;
  delete process.env.OPENAI_MODEL;
});

// Each provider's wire form of the same model turns.
function script(provider: Provider, turns: Turn[]) {
  let index = 0;
  const next = () => {
    const turn = turns[index];
    index += 1;
    if (!turn) throw new Error('Unexpected extra provider call');
    return { id: index, calls: turn.calls ?? [], text: turn.text };
  };

  geminiCreate.mockReset().mockImplementation(async () => {
    const { id, calls, text } = next();
    return {
      status: 'completed',
      output_text: text,
      steps: calls.map((call, position) => ({
        type: 'function_call',
        id: `call-${id}-${position}`,
        name: call.name,
        arguments: call.args,
      })),
    };
  });

  openaiCreate.mockReset().mockImplementation(async (body: OpenAiRequest) => {
    const { id, calls, text } = next();
    return {
      status: 'completed',
      output: [
        ...calls.map((call, position) => {
          // Strict mode makes the model send every property, so what the
          // scenario leaves out arrives as null.
          const properties = body.tools.find((tool) => tool.name === call.name)?.parameters.properties ?? {};
          const nulls = Object.fromEntries(Object.keys(properties).map((key) => [key, null]));
          return {
            type: 'function_call',
            call_id: `call-${id}-${position}`,
            name: call.name,
            arguments: typeof call.args === 'string' ? call.args : JSON.stringify({ ...nulls, ...call.args }),
          };
        }),
        ...(text ? [{ type: 'message', content: [{ type: 'output_text', text }] }] : []),
      ],
    };
  });
}

function input(userContent: string, partsSearch: OrchestratorInput['partsSearch']): OrchestratorInput {
  return {
    identity: resolveTrustedApplianceIdentity({
      appliance: { brand: 'Samsung', modelNumber: MODEL },
      currentUserContent: userContent,
      userMessages: [],
    }),
    context: emptyDiagnosisContext(),
    history: [],
    userContent,
    knowledge,
    includeUnreviewed: false,
    partsSearch,
  };
}

const parts: PartsDto = {
  note: 'Backend-derived compatibility.',
  modelNumberUsed: MODEL,
  candidates: [
    {
      partName: 'Drain pump listing',
      sourceName: 'partselect.com',
      url: 'https://partselect.com/drain-pump',
      compatibility: 'UNKNOWN',
      reason: 'Backend-classified.',
    },
  ],
};

// Runs one scenario on every provider and checks they are indistinguishable.
async function onEveryProvider(userContent: string, turns: Turn[]) {
  const observed = [];
  for (const provider of PROVIDERS) {
    script(provider, turns);
    searchErrorCodes.mockClear();
    const partsSearch = vi.fn().mockResolvedValue(parts);
    const outcome = await run[provider](input(userContent, partsSearch)).then(
      (result) => ({ result }),
      (error: { statusCode?: number; code?: string }) => ({
        error: { statusCode: error.statusCode, code: error.code },
      }),
    );
    observed.push({
      ...outcome,
      providerCalls: (provider === 'gemini' ? geminiCreate : openaiCreate).mock.calls.length,
      searches: structuredClone(searchErrorCodes.mock.calls),
      partsSearches: structuredClone(partsSearch.mock.calls),
    });
  }
  expect(observed[1]).toEqual(observed[0]);
  return observed[0]!;
}

const search: Call = { name: 'search_error_codes', args: { codes: ['5E'] } };
const submit: Call = {
  name: 'submit_diagnosis_outcome',
  args: {
    reply: 'The drain filter may be blocked.',
    outcome: 'NEEDS_CLARIFICATION',
    followUpQuestion: 'Is there water left in the drum?',
  },
};
const invalid = { error: { statusCode: 502, code: 'AI_INVALID_RESPONSE' } };

beforeEach(() => {
  searchErrorCodes.mockReset().mockResolvedValue(knowledge);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

describe('AI provider contract', () => {
  it('looks up an error code, then submits', async () => {
    const seen = await onEveryProvider('It shows 5E and will not drain.', [{ calls: [search] }, { calls: [submit] }]);
    expect(seen).toMatchObject({ result: { progress: { outcome: 'NEEDS_CLARIFICATION' } }, providerCalls: 2 });
    expect(seen.searches).toHaveLength(1);
  });

  it('runs a forced parts lookup with the optional part number omitted', async () => {
    const seen = await onEveryProvider('Find me a replacement drain pump', [
      { calls: [{ name: 'find_replacement_parts', args: { component: 'drain pump' } }] },
      { calls: [submit] },
    ]);
    expect(seen).toMatchObject({ result: { parts: { candidates: [{ partName: 'Drain pump listing' }] } } });
    expect(seen.partsSearches).toHaveLength(1);
  });

  it.each([['null', null], ['an empty string', ''], ['spaces', '   ']])(
    'treats a part number sent as %s as unknown, on every provider',
    async (_label, partNumber) => {
      const seen = await onEveryProvider('Find me a replacement drain pump', [
        { calls: [{ name: 'find_replacement_parts', args: { component: 'drain pump', partNumber } }] },
        { calls: [submit] },
      ]);
      expect(seen).toMatchObject({ result: { parts: { candidates: [{ partName: 'Drain pump listing' }] } } });
      expect(seen.partsSearches).toHaveLength(1);
      expect(seen.partsSearches[0]).not.toHaveProperty('partNumber');
    },
  );

  it.each([['null', null], ['an empty string', ''], ['spaces', '   ']])(
    'accepts a final outcome whose part number is %s, on every provider',
    async (_label, partNumber) => {
      const seen = await onEveryProvider('The washer will not drain.', [
        { calls: [{ name: 'search_error_codes', args: { codes: ['5E'] } }] },
        { calls: [{ name: 'submit_diagnosis_outcome', args: { ...(submit.args as Record<string, unknown>), partNumber } }] },
      ]);
      expect(seen).toMatchObject({ result: { progress: { outcome: 'NEEDS_CLARIFICATION' } }, providerCalls: 2 });
    },
  );

  it('still searches for parts when the forced lookup is answered in text', async () => {
    const seen = await onEveryProvider('Find me a replacement drain pump', [
      { text: 'A plain text answer.' },
      { calls: [submit] },
    ]);
    expect(seen).toMatchObject({ providerCalls: 2 });
    expect(seen.partsSearches).toHaveLength(1);
  });

  it('falls back when the forced submit is not called', async () => {
    const seen = await onEveryProvider('The washer will not drain.', [
      { calls: [{ name: 'search_error_codes', args: {} }] },
      { text: 'A plain text answer.' },
    ]);
    expect(seen).toMatchObject({
      result: { reply: expect.stringMatching(/^I was not able to finish analysing that message/) },
    });
  });

  it('answers an active hazard without calling the provider', async () => {
    const seen = await onEveryProvider('There is smoke coming out of my washer.', []);
    expect(seen).toMatchObject({ result: { progress: { outcome: 'TECHNICIAN_REQUIRED' } }, providerCalls: 0 });
  });

  it.each<[string, Turn[]]>([
    ['no tool call', [{ text: 'A plain text answer.' }]],
    ['parallel tool calls', [{ calls: [search, submit] }]],
    ['unreadable arguments', [{ calls: [{ name: 'search_error_codes', args: '{' }] }]],
    ['invalid arguments', [{ calls: [{ name: 'search_error_codes', args: { codes: [1] } }] }]],
    ['an unknown tool', [{ calls: [{ name: 'delete_everything', args: {} }] }]],
    ['a repeated call', [{ calls: [search] }, { calls: [search] }]],
  ])('fails the turn on %s', async (_label, turns) => {
    await expect(onEveryProvider('The washer will not drain.', turns)).resolves.toMatchObject(invalid);
  });
});
