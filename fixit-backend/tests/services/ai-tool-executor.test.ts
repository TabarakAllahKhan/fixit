import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resolveTrustedApplianceIdentity } from '../../src/services/ai/appliance-identity.js';
import { emptyDiagnosisContext, type KnowledgeDto } from '../../src/validators/ai.validator.js';

vi.mock('../../src/services/knowledge.service.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/services/knowledge.service.js')>();
  return { ...actual, searchErrorCodes: vi.fn(), getApprovedRepairSequence: vi.fn() };
});

const { generateMock } = vi.hoisted(() => ({ generateMock: vi.fn() }));

vi.mock('../../src/services/ai/providers/gemini.js', async () =>
  (await import('../helpers/fake-ai-provider.js')).fakeGeminiModule(generateMock),
);

import { runDiagnosisTurn } from '../../src/services/ai/orchestrator.js';
import type { ModelRequest } from '../../src/services/ai/types.js';
import { toolCallResponse } from '../helpers/fake-ai-provider.js';
import { diagnosisToolSpecs } from '../../src/services/ai/tool-definitions.js';
import {
  executeToolCall,
  parseToolArguments,
  ToolCallError,
} from '../../src/services/ai/tools/executor.js';
import type { ToolContext } from '../../src/services/ai/tools/types.js';
import { getApprovedRepairSequence, searchErrorCodes } from '../../src/services/knowledge.service.js';

const knowledge: KnowledgeDto = { unverified: false, errorCodes: [], repairSteps: [] };

const record = (id: string, trusted = true) =>
  ({ id, code: 'FE', trusted }) as unknown as KnowledgeDto['errorCodes'][number];

function context(userContent = 'The washer shows FE.'): ToolContext {
  return {
    input: {
      identity: resolveTrustedApplianceIdentity({
        appliance: { brand: 'Samsung', modelNumber: 'WW80T3040WW' },
        currentUserContent: userContent,
        userMessages: [],
      }),
      context: emptyDiagnosisContext(),
      history: [],
      userContent,
      knowledge,
      includeUnreviewed: false,
      partsSearch: vi.fn(),
    },
    state: {},
  };
}

async function failureOf(run: () => unknown): Promise<ToolCallError> {
  try {
    await run();
  } catch (error) {
    expect(error).toBeInstanceOf(ToolCallError);
    return error as ToolCallError;
  }
  throw new Error('Expected a ToolCallError');
}

beforeEach(() => {
  vi.mocked(searchErrorCodes).mockReset();
  vi.mocked(getApprovedRepairSequence).mockReset();
});

describe('diagnosis tool registry', () => {
  it('defines the four tools once, in the order the model sees them', () => {
    expect(diagnosisToolSpecs.map((spec) => spec.name)).toEqual([
      'search_error_codes',
      'get_repair_steps',
      'find_replacement_parts',
      'submit_diagnosis_outcome',
    ]);
  });
});

describe('parseToolArguments', () => {
  it('accepts an object or a JSON string', () => {
    expect(parseToolArguments({ a: 1 })).toEqual({ a: 1 });
    expect(parseToolArguments('{"a":1}')).toEqual({ a: 1 });
  });

  it.each([['bad JSON', '{'], ['null', null], ['an array', []], ['a number', 3], ['nothing', undefined]])(
    'rejects %s',
    async (_label, raw) => {
      expect((await failureOf(() => parseToolArguments(raw))).message).toBe(
        'AI provider returned invalid tool arguments',
      );
    },
  );
});

describe('executeToolCall', () => {
  it('rejects an unknown tool', async () => {
    const error = await failureOf(() => executeToolCall('delete_account', {}, context()));
    expect(error.message).toBe('AI provider requested an unknown tool');
    expect(error.zodIssuePaths).toBeUndefined();
  });

  it('reports Zod issue paths and never runs the handler', async () => {
    const tool = context();
    const error = await failureOf(() => executeToolCall('search_error_codes', { codes: ['ok', ''] }, tool));
    expect(error).toMatchObject({ message: 'AI tool arguments failed validation', zodIssuePaths: [['codes', '1']] });
    expect(searchErrorCodes).not.toHaveBeenCalled();
  });

  it('turns a handler failure into the same failure as before', async () => {
    vi.mocked(searchErrorCodes).mockRejectedValue(new Error('database down'));
    const error = await failureOf(() => executeToolCall('search_error_codes', {}, context()));
    expect(error.message).toBe('AI tool arguments failed validation');
    expect(error.zodIssuePaths).toBeUndefined();
  });

  it('cuts the serialized result to 4000 characters', async () => {
    vi.mocked(searchErrorCodes).mockResolvedValue({ ...knowledge, note: 'x'.repeat(5000) });
    const output = await executeToolCall('search_error_codes', {}, context());
    expect(output).toHaveLength(4000);
    expect(output.endsWith('x...')).toBe(true);
  });

  it('returns the approved repair steps for a single trusted code', async () => {
    const steps = [{ position: 1, instruction: 'Clean the filter.', source: { title: 'Manual', sourceKind: 'MANUAL' as const } }];
    vi.mocked(searchErrorCodes).mockResolvedValue({ ...knowledge, errorCodes: [record('code-1')] });
    vi.mocked(getApprovedRepairSequence).mockResolvedValue({ eligible: true, steps } as never);
    const tool = context();

    const output = await executeToolCall('get_repair_steps', { errorCode: ' fe ' }, tool);

    expect(vi.mocked(searchErrorCodes).mock.calls[0]![1]).toEqual(['FE']);
    expect(vi.mocked(getApprovedRepairSequence).mock.calls[0]![0]).toBe('code-1');
    expect(JSON.parse(output)).toEqual({ eligible: true, stepCount: 1, steps });
    expect(tool.state.repairSequence).toMatchObject({ eligible: true });
  });

  it.each([
    ['no record', []],
    ['an untrusted record', [record('code-1', false)]],
    ['two trusted records', [record('code-1'), record('code-2')]],
  ])('gives no repair steps for %s', async (_label, errorCodes) => {
    vi.mocked(searchErrorCodes).mockResolvedValue({ ...knowledge, errorCodes });
    const tool = context();

    const output = await executeToolCall('get_repair_steps', { errorCode: 'FE' }, tool);

    expect(JSON.parse(output)).toMatchObject({ eligible: false, stepCount: 0, steps: [] });
    expect(getApprovedRepairSequence).not.toHaveBeenCalled();
    expect(tool.state.repairSequence?.eligible).toBe(false);
  });

  it('takes the parts identity from the backend, not from the arguments', async () => {
    const tool = context();
    vi.mocked(tool.input.partsSearch).mockResolvedValue({ note: 'n', candidates: [] });

    await executeToolCall('find_replacement_parts', { component: 'drain pump', modelNumber: 'INVENTED' }, tool);

    expect(tool.input.partsSearch).toHaveBeenCalledWith(
      expect.objectContaining({ brand: 'Samsung', modelNumber: 'WW80T3040WW', component: 'drain pump' }),
    );
    expect(tool.state.partsStatus).toBe('RAN');
  });

  it.each([['missing', undefined], ['null', null], ['empty', ''], ['blank', '  ']])(
    'treats a %s part number as unknown',
    async (_label, partNumber) => {
      const tool = context();
      vi.mocked(tool.input.partsSearch).mockResolvedValue({ note: 'n', candidates: [] });

      await executeToolCall('find_replacement_parts', { component: 'drain pump', partNumber }, tool);

      expect(tool.input.partsSearch).toHaveBeenCalledTimes(1);
      expect(vi.mocked(tool.input.partsSearch).mock.calls[0]![0]).not.toHaveProperty('partNumber');
      expect(tool.state.partsStatus).toBe('RAN');
    },
  );

  it('passes a real part number through trimmed and still rejects an oversized or non-string one', async () => {
    const tool = context();
    vi.mocked(tool.input.partsSearch).mockResolvedValue({ note: 'n', candidates: [] });
    await executeToolCall('find_replacement_parts', { component: 'drain pump', partNumber: ' AP123456 ' }, tool);
    expect(tool.input.partsSearch).toHaveBeenCalledWith(expect.objectContaining({ partNumber: 'AP123456' }));

    for (const partNumber of ['x'.repeat(65), 12345, {}]) {
      const error = await failureOf(() =>
        executeToolCall('find_replacement_parts', { component: 'drain pump', partNumber }, context()),
      );
      expect(error.zodIssuePaths).toEqual([['partNumber']]);
    }
    expect(tool.input.partsSearch).toHaveBeenCalledTimes(1);
  });

  it('never searches for a restricted part', async () => {
    const tool = context();
    await executeToolCall('find_replacement_parts', { component: 'thermal fuse' }, tool);
    expect(tool.input.partsSearch).not.toHaveBeenCalled();
    expect(tool.state.partsStatus).toBe('RESTRICTED');
  });

  it.each([['missing', undefined], ['null', null], ['empty', ''], ['blank', '  ']])(
    'accepts a %s part number on the final outcome as unknown',
    async (_label, partNumber) => {
      const tool = context();
      const output = await executeToolCall(
        'submit_diagnosis_outcome',
        { reply: 'Hi', outcome: 'UNRESOLVED', partNumber },
        tool,
      );
      expect(output).toBe('{"accepted":true}');
      expect(tool.state.final?.partNumber ?? '').toBe('');
    },
  );

  it('keeps a real final part number trimmed and still rejects an oversized or non-string one', async () => {
    const tool = context();
    await executeToolCall('submit_diagnosis_outcome', { reply: 'Hi', outcome: 'UNRESOLVED', partNumber: ' AP123456 ' }, tool);
    expect(tool.state.final?.partNumber).toBe('AP123456');

    for (const partNumber of ['x'.repeat(65), 12345, {}]) {
      const error = await failureOf(() =>
        executeToolCall('submit_diagnosis_outcome', { reply: 'Hi', outcome: 'UNRESOLVED', partNumber }, context()),
      );
      expect(error.zodIssuePaths).toEqual([['partNumber']]);
    }
  });

  it('records the final outcome', async () => {
    const tool = context();
    const output = await executeToolCall('submit_diagnosis_outcome', { reply: 'Hi', outcome: 'UNRESOLVED' }, tool);
    expect(output).toBe('{"accepted":true}');
    expect(tool.state.final).toEqual({ reply: 'Hi', outcome: 'UNRESOLVED' });
  });
});

// The cut is made on the serialized string, so a long result stops being JSON.
// That is safe only while it is passed on as text and the backend keeps using
// the full result from the turn state.
describe('a tool result longer than 4000 characters', () => {
  it('reaches the provider as cut text, while the turn keeps the full result', async () => {
    const candidates = Array.from({ length: 10 }, (_, index) => ({
      partName: `Drain pump ${index}`,
      sourceName: 'partselect.com',
      url: `https://partselect.com/drain-pump-${index}`,
      compatibility: 'UNKNOWN' as const,
      reason: 'r'.repeat(300),
    }));
    generateMock
      .mockResolvedValueOnce(toolCallResponse('find_replacement_parts', { component: 'drain pump' }, 'call-parts'))
      .mockResolvedValueOnce(
        toolCallResponse(
          'submit_diagnosis_outcome',
          { reply: 'Here you go.', outcome: 'NEEDS_CLARIFICATION' },
          'call-submit',
        ),
      );
    const { input } = context('Find me a replacement drain pump');
    vi.mocked(input.partsSearch).mockResolvedValue({ note: 'n', candidates });

    const result = await runDiagnosisTurn(input);

    const request = generateMock.mock.calls[1]![0] as ModelRequest;
    const sent = request.items.find((item) => item.kind === 'tool_result');
    const output = sent?.kind === 'tool_result' ? sent.output : '';
    expect(output).toHaveLength(4000);
    expect(() => JSON.parse(output)).toThrow(SyntaxError);
    expect(result.parts?.candidates).toEqual(candidates);
  });
});
