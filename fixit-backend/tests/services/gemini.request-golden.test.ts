// Gemini regression baseline (Phase 0 of the provider-independent tool calling
// plan). The snapshot holds the exact interactions.create calls the backend
// sends today. The orchestrator, prompt, tool declarations and Gemini adapter
// are all real; only the SDK and the knowledge lookup are mocked.
//
// A snapshot difference means the Gemini request changed. Do not update the
// snapshot (`vitest -u`) unless that change was approved.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resolveTrustedApplianceIdentity } from '../../src/services/ai/appliance-identity.js';
import { emptyDiagnosisContext, type KnowledgeDto, type PartsDto } from '../../src/validators/ai.validator.js';
import type { MessageDto } from '../../src/types/diagnosis.dto.js';

const { createMock, GoogleGenAIMock } = vi.hoisted(() => {
  const createMock = vi.fn();
  class GoogleGenAIMock {
    interactions = { create: createMock };
  }
  return { createMock, GoogleGenAIMock };
});

vi.mock('@google/genai', () => ({ GoogleGenAI: GoogleGenAIMock }));
vi.mock('../../src/services/knowledge.service.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/services/knowledge.service.js')>();
  return { ...actual, searchErrorCodes: vi.fn(), getApprovedRepairSequence: vi.fn() };
});

import { runDiagnosisTurn, type OrchestratorInput } from '../../src/services/ai/orchestrator.js';
import { searchErrorCodes } from '../../src/services/knowledge.service.js';

const MODEL = 'WW80T3040WW';
const knowledge: KnowledgeDto = { unverified: false, errorCodes: [], repairSteps: [] };

// Deep copies taken at call time. The orchestrator passes its live `steps`
// array to the provider and appends to it afterwards, so the arguments held by
// vi.fn() would show a later state than what was actually sent.
let requests: { params: unknown; options: unknown }[] = [];

function respond(...interactions: unknown[]) {
  const queue = [...interactions];
  createMock.mockImplementation(async (params: unknown, options: Record<string, unknown>) => {
    const { signal, ...rest } = options;
    expect(signal).toBeInstanceOf(AbortSignal);
    requests.push({ params: structuredClone(params), options: structuredClone(rest) });
    const next = queue.shift();
    if (!next) throw new Error('Unexpected extra provider call');
    return next;
  });
}

function functionCall(id: string, name: string, args: unknown) {
  return { type: 'function_call', id, name, arguments: args };
}

function interaction(...steps: unknown[]) {
  return { id: 'interaction', status: 'completed', steps };
}

// Model-generated steps that are not function calls must be replayed verbatim,
// including the signature.
const thought = { type: 'thought', signature: 'opaque-thought-signature', summary: [] };

const submit = (args: Record<string, unknown> = {}) =>
  functionCall('call-submit', 'submit_diagnosis_outcome', {
    reply: 'The drain filter may be blocked.',
    outcome: 'NEEDS_CLARIFICATION',
    followUpQuestion: 'Is there water left in the drum?',
    ...args,
  });

function message(role: MessageDto['role'], content: string, id: string): MessageDto {
  return { id, sessionId: 'session-1', role, content, createdAt: new Date('2026-01-01T00:00:00.000Z') };
}

function input(userContent: string, overrides: Partial<OrchestratorInput> = {}): OrchestratorInput {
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
    partsSearch: vi.fn(),
    ...overrides,
  };
}

beforeEach(() => {
  requests = [];
  createMock.mockReset();
  vi.mocked(searchErrorCodes).mockReset();
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

describe('Gemini request golden baseline', () => {
  it('any -> search_error_codes -> submit_diagnosis_outcome', async () => {
    vi.mocked(searchErrorCodes).mockResolvedValue({ ...knowledge, note: 'No approved record for this code.' });
    respond(
      interaction(thought, functionCall('call-search', 'search_error_codes', { codes: ['5E'] })),
      interaction(submit()),
    );

    const result = await runDiagnosisTurn(
      input('It still shows 5E and will not drain.', {
        history: [
          message('USER', 'My washer stops mid cycle.', 'message-1'),
          message('ASSISTANT', 'Does it show an error code?', 'message-2'),
        ],
        context: { ...emptyDiagnosisContext(), diagnosticFacts: ['Stops mid cycle'] },
        sessionErrorCode: '5E',
        sessionSymptom: 'Washer stops mid cycle',
      }),
    );

    expect(searchErrorCodes).toHaveBeenCalledTimes(1);
    expect(result.progress.outcome).toBe('NEEDS_CLARIFICATION');
    expect(requests).toHaveLength(2);
    expect(requests).toMatchSnapshot();
  });

  it('forced find_replacement_parts -> submit_diagnosis_outcome', async () => {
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
    const partsSearch = vi.fn().mockResolvedValue(parts);
    respond(
      interaction(thought, functionCall('call-parts', 'find_replacement_parts', { component: 'drain pump' })),
      interaction(submit()),
    );

    const result = await runDiagnosisTurn(input('Find me a replacement drain pump', { partsSearch }));

    expect(partsSearch).toHaveBeenCalledTimes(1);
    expect(result.parts?.candidates).toHaveLength(1);
    expect(requests).toHaveLength(2);
    expect(requests).toMatchSnapshot();
  });

  it('falls back deterministically when the forced submit is not called', async () => {
    vi.mocked(searchErrorCodes).mockResolvedValue(knowledge);
    respond(
      interaction(functionCall('call-search', 'search_error_codes', {})),
      { ...interaction(), output_text: 'A plain text answer.' },
    );

    const result = await runDiagnosisTurn(input('The washer will not drain.'));

    expect(result.reply).toMatch(/^I was not able to finish analysing that message/);
    expect(result.reply).not.toContain('A plain text answer.');
    expect(result.progress.outcome).toBe('NEEDS_CLARIFICATION');
    expect(requests).toHaveLength(2);
    expect(requests).toMatchSnapshot();
  });

  it('answers an active hazard without calling the provider', async () => {
    respond();

    const result = await runDiagnosisTurn(input('There is smoke coming out of my washer.'));

    expect(result.progress.outcome).toBe('TECHNICIAN_REQUIRED');
    expect(createMock).not.toHaveBeenCalled();
  });

  it('rejects parallel tool calls with 502', async () => {
    respond(
      interaction(
        functionCall('call-search', 'search_error_codes', { codes: ['5E'] }),
        submit(),
      ),
    );

    await expect(runDiagnosisTurn(input('The washer will not drain.'))).rejects.toMatchObject({
      statusCode: 502,
      code: 'AI_INVALID_RESPONSE',
    });
    expect(searchErrorCodes).not.toHaveBeenCalled();
    expect(requests).toHaveLength(1);
    expect(requests).toMatchSnapshot();
  });
});
