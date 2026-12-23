import { beforeEach, describe, expect, it, vi } from 'vitest';
import { toolCallResponse } from '../helpers/fake-ai-provider.js';
import { resolveTrustedApplianceIdentity } from '../../src/services/ai/appliance-identity.js';
import { ForcedToolNotCalledError } from '../../src/utils/aiErrors.js';
import {
  emptyDiagnosisContext,
  parseDiagnosisContext,
  type DiagnosisContextDto,
  type KnowledgeDto,
  type PartsDto,
} from '../../src/validators/ai.validator.js';

const { createInteractionMock } = vi.hoisted(() => ({ createInteractionMock: vi.fn() }));

vi.mock('../../src/services/ai/providers/gemini.js', async () =>
  (await import('../helpers/fake-ai-provider.js')).fakeGeminiModule(createInteractionMock),
);
vi.mock('../../src/services/knowledge.service.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/services/knowledge.service.js')>();
  return { ...actual, searchErrorCodes: vi.fn(), getApprovedRepairSequence: vi.fn() };
});

import { runDiagnosisTurn, type OrchestratorInput } from '../../src/services/ai/orchestrator.js';
import {
  detectPartsRequest,
  PARTS_COMPONENT_UNVERIFIED_REASON,
  PARTS_DISABLED_NOTE,
} from '../../src/services/ai/parts-intent.js';

const MODEL = 'RF28T5001SR';
const knowledge: KnowledgeDto = { unverified: false, errorCodes: [], repairSteps: [] };

type Compatibility = PartsDto['candidates'][number]['compatibility'];

function listing(compatibility: Compatibility, partName = 'Defrost heater listing'): PartsDto['candidates'][number] {
  return {
    partName,
    sourceName: 'partselect.com',
    url: `https://partselect.com/${encodeURIComponent(partName)}`,
    compatibility,
    reason: 'Backend-classified.',
  };
}

function found(...candidates: PartsDto['candidates']): PartsDto {
  return { note: 'Backend-derived compatibility.', modelNumberUsed: MODEL, candidates };
}

function identity(model: string | null, currentUserContent = '', userMessages: string[] = []) {
  return resolveTrustedApplianceIdentity({
    appliance: { brand: 'Samsung', modelNumber: model },
    currentUserContent,
    userMessages,
  });
}

function input(userContent: string, overrides: Partial<OrchestratorInput> = {}): OrchestratorInput {
  return {
    identity: identity(MODEL),
    context: emptyDiagnosisContext(),
    history: [],
    userContent,
    knowledge,
    includeUnreviewed: false,
    partsSearch: vi.fn().mockResolvedValue(found(listing('UNKNOWN'))),
    ...overrides,
  };
}

function completion(name: string, args: unknown, id = name) {
  return toolCallResponse(name, args, id);
}

const lookup = (component = 'defrost heater') => completion('find_replacement_parts', { component });
const submit = (args: Record<string, unknown> = {}) =>
  completion('submit_diagnosis_outcome', {
    reply: 'The frost pattern points to the defrost system.',
    outcome: 'NEEDS_CLARIFICATION',
    ...args,
  });

function script(...responses: unknown[]) {
  for (const response of responses) createInteractionMock.mockResolvedValueOnce(response);
}

const toolChoice = (call = 0) => createInteractionMock.mock.calls[call]![0].toolChoice;
const pending = (awaiting: 'MODEL' | 'COMPONENT' = 'MODEL', component?: string): DiagnosisContextDto => ({
  ...emptyDiagnosisContext(),
  pendingPartsRequest: component ? { component, awaiting } : { awaiting },
});

beforeEach(() => {
  createInteractionMock.mockReset();
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

describe('detectPartsRequest', () => {
  it.each([
    'Find parts',
    'Can you find me replacement parts?',
    'Please search for a replacement defrost heater',
    'Which part do I need?',
    'Where can I buy a door gasket?',
    'I want to order the part',
    'I need a new evaporator fan motor',
    'Stop troubleshooting and show me parts',
    'Stop troubleshooting, parts please',
    'I need a new filter, how do I clean the old one',
    'Never mind the parts. Find me a door gasket',
    'Search again',
    'Retry the parts search',
    'Show me spare parts',
    'The frost is back. Can you look up parts for it?',
  ])('detects "%s"', (text) => {
    expect(detectPartsRequest(text).kind).toBe('REQUEST');
  });

  it.each([
    'The frost came back',
    'I cleaned the part',
    "I can't find the filter",
    'Where can I find the drain filter?',
    'Show me how to clean the filter',
    'I was told I need part #279838, is that right?',
    'I already ordered a heater',
    'Do I need a new compressor?',
    'Should I buy a new fridge?',
    'Stop troubleshooting, I will call a technician',
    'Stop troubleshooting.',
    'stop troubleshooting, I give up',
    'Stop troubleshooting, the part is fine',
    'get the fan running again',
    'can I order the steps differently',
    'find out why parts are rattling',
    'find out which part is rattling',
    'Samsung, model RF28T5001SR',
    'Part of the freezer is iced over',
  ])('ignores "%s"', (text) => {
    expect(detectPartsRequest(text).kind).toBe('NONE');
  });

  it.each([
    'Never mind the parts',
    "I don't want to order any parts",
    "Don't search for parts",
    'Forget about the part search',
    'No need to order a part',
    'never mind',
    'Find me a door gasket. Actually never mind the parts',
  ])('treats "%s" as a cancellation', (text) => {
    expect(detectPartsRequest(text).kind).toBe('CANCEL');
  });

  it('returns the component the user named', () => {
    expect(detectPartsRequest('Find me a defrost thermal fuse')).toMatchObject({ component: 'defrost thermal fuse' });
  });
});

describe('forced parts lookup', () => {
  it('forces the lookup on round 0 with a model that is already trusted', async () => {
    const partsSearch = vi.fn().mockResolvedValue(found(listing('UNKNOWN')));
    script(lookup(), submit());

    const result = await runDiagnosisTurn(input('Find me replacement parts', { partsSearch }));

    expect(toolChoice(0)).toEqual({ mode: 'specific', name: 'find_replacement_parts' });
    expect(toolChoice(1)).toEqual({ mode: 'specific', name: 'submit_diagnosis_outcome' });
    expect(partsSearch).toHaveBeenCalledWith(
      expect.objectContaining({ modelNumber: MODEL, component: 'defrost heater' }),
    );
    expect(result.parts?.candidates).toHaveLength(1);
    expect(result.nextContext.pendingPartsRequest).toBeUndefined();
  });

  it('uses a model the user gave in an earlier turn', async () => {
    const partsSearch = vi.fn().mockResolvedValue(found(listing('UNKNOWN')));
    script(lookup(), submit());

    await runDiagnosisTurn(
      input('Find parts', {
        identity: identity(null, 'Find parts', [`The model is ${MODEL}`]),
        partsSearch,
      }),
    );

    expect(partsSearch).toHaveBeenCalledWith(expect.objectContaining({ modelNumber: MODEL, modelSource: 'USER_MESSAGE' }));
  });

  it('keeps the request until the model arrives, then runs it', async () => {
    const partsSearch = vi.fn().mockResolvedValue(found(listing('UNKNOWN')));
    script(submit({ troubleshootingSteps: ['Level the fridge using the front legs.'] }));

    const first = await runDiagnosisTurn(
      input('Find me a replacement defrost heater', { identity: identity(null), partsSearch }),
    );

    expect(toolChoice(0)).toEqual({ mode: 'any' });
    expect(partsSearch).not.toHaveBeenCalled();
    expect(first.progress.outcome).toBe('NEEDS_MODEL_NUMBER');
    expect(first.progress.followUpQuestion).toMatch(/model number/i);
    expect(first.troubleshooting).toBeUndefined();
    expect(first.reply).toMatch(/have not searched for parts yet/i);
    expect(first.nextContext.pendingPartsRequest).toEqual({ component: 'defrost heater', awaiting: 'MODEL' });

    createInteractionMock.mockReset();
    script(lookup(), submit());
    const second = await runDiagnosisTurn(
      input(MODEL, {
        identity: identity(null, MODEL),
        // Round trip through the persisted JSON shape.
        context: parseDiagnosisContext(JSON.parse(JSON.stringify(first.nextContext))),
        partsSearch,
      }),
    );

    expect(toolChoice(0)).toEqual({ mode: 'specific', name: 'find_replacement_parts' });
    expect(partsSearch).toHaveBeenCalledOnce();
    expect(second.nextContext.pendingPartsRequest).toBeUndefined();
  });

  it('carries a request without a model through an unrelated turn, untouched', async () => {
    const partsSearch = vi.fn();
    script(submit({ troubleshootingSteps: ['Wipe the door seal with warm water.'] }));

    const result = await runDiagnosisTurn(
      input('The display shows error 22E', {
        identity: identity(null),
        context: pending('MODEL', 'defrost heater'),
        partsSearch,
      }),
    );

    expect(toolChoice(0)).toEqual({ mode: 'any' });
    expect(partsSearch).not.toHaveBeenCalled();
    expect(result.progress.outcome).toBe('NEEDS_CLARIFICATION');
    expect(result.troubleshooting?.steps).toHaveLength(1);
    expect(result.reply).not.toMatch(/searched for parts/i);
    expect(result.nextContext.pendingPartsRequest).toEqual({ component: 'defrost heater', awaiting: 'MODEL' });
  });

  it('repeats the model note only on a turn that asks for the model', async () => {
    script(submit({ outcome: 'NEEDS_MODEL_NUMBER' }));

    const result = await runDiagnosisTurn(input('It is still icy', { identity: identity(null), context: pending() }));

    expect(result.reply).toMatch(/have not searched for parts yet/i);
    expect(result.nextContext.pendingPartsRequest).toEqual({ awaiting: 'MODEL' });
  });

  it('keeps waiting for a component across an unrelated turn', async () => {
    const partsSearch = vi.fn();
    script(submit());

    const result = await runDiagnosisTurn(
      input('The fan is noisy', { context: pending('COMPONENT'), partsSearch }),
    );

    expect(toolChoice(0)).toEqual({ mode: 'any' });
    expect(partsSearch).not.toHaveBeenCalled();
    expect(result.nextContext.pendingPartsRequest).toEqual({ awaiting: 'COMPONENT' });
  });

  it('searches when the awaited component is named', async () => {
    const partsSearch = vi.fn().mockResolvedValue(found(listing('UNKNOWN')));
    script(lookup('evaporator fan motor'), submit());

    const result = await runDiagnosisTurn(
      input('The evaporator fan motor', { context: pending('COMPONENT'), partsSearch }),
    );

    expect(toolChoice(0)).toEqual({ mode: 'specific', name: 'find_replacement_parts' });
    expect(partsSearch).toHaveBeenCalledOnce();
    expect(result.nextContext.pendingPartsRequest).toBeUndefined();
  });

  it('refuses a restricted part named in answer to "which part?"', async () => {
    const partsSearch = vi.fn();

    const result = await runDiagnosisTurn(input('The thermal fuse', { context: pending('COMPONENT'), partsSearch }));

    expect(createInteractionMock).not.toHaveBeenCalled();
    expect(partsSearch).not.toHaveBeenCalled();
    expect(result.progress.outcome).toBe('NEEDS_CLARIFICATION');
    expect(result.nextContext.pendingPartsRequest).toBeUndefined();
  });

  it('runs the search even when the model skips the forced tool', async () => {
    const partsSearch = vi.fn().mockResolvedValue(found(listing('UNKNOWN')));
    script(
      submit({
        outcome: 'READY_FOR_CONFIRMATION',
        component: 'defrost heater',
        troubleshootingSteps: ['Level the fridge using the front legs.'],
      }),
    );

    const result = await runDiagnosisTurn(input('Stop troubleshooting and find parts', { partsSearch }));

    expect(partsSearch).toHaveBeenCalledOnce();
    expect(result.parts?.candidates).toHaveLength(1);
    expect(result.troubleshooting).toBeUndefined();
    expect(result.issueFixChallenge).toBe(false);
    expect(result.progress.outcome).toBe('NEEDS_CLARIFICATION');
  });

  it('continues to the final round when the forced lookup gets plain text', async () => {
    const partsSearch = vi.fn().mockResolvedValue(found(listing('UNKNOWN')));
    createInteractionMock.mockRejectedValueOnce(new ForcedToolNotCalledError());
    script(submit());
    const context = { ...emptyDiagnosisContext(), suspectedComponents: ['thermal fuse', 'defrost heater'] };

    await runDiagnosisTurn(input('Find parts', { context, partsSearch }));

    expect(partsSearch).toHaveBeenCalledWith(expect.objectContaining({ component: 'defrost heater' }));
  });

  it('asks which part when there is no component to search for', async () => {
    const partsSearch = vi.fn();
    script(submit());

    const result = await runDiagnosisTurn(input('Find parts', { partsSearch }));

    expect(partsSearch).not.toHaveBeenCalled();
    expect(result.progress.followUpQuestion).toMatch(/which part/i);
    expect(result.nextContext.pendingPartsRequest).toEqual({ awaiting: 'COMPONENT' });
  });

  it('clears the request when the user cancels it', async () => {
    script(submit());

    const result = await runDiagnosisTurn(input('Never mind the parts', { context: pending() }));

    expect(toolChoice(0)).toEqual({ mode: 'any' });
    expect(result.nextContext.pendingPartsRequest).toBeUndefined();
  });

  it('does not force a lookup without a request', async () => {
    script(submit());

    const result = await runDiagnosisTurn(input('The frost came back'));

    expect(toolChoice(0)).toEqual({ mode: 'any' });
    expect(result.nextContext.pendingPartsRequest).toBeUndefined();
  });
});

describe('verdict stays independent of parts discovery', () => {
  it('keeps listings and the technician verdict together', async () => {
    script(lookup(), submit({ outcome: 'TECHNICIAN_REQUIRED', reply: 'A technician should inspect the defrost system.' }));

    const result = await runDiagnosisTurn(input('Find parts'));

    expect(result.progress.verdict).toBe('TECHNICIAN_REQUIRED');
    expect(result.parts?.candidates).toHaveLength(1);
    expect(result.safety).toBeUndefined();
    expect(result.reply).toMatch(/technician should confirm the fault/i);
    expect(result.issueFixChallenge).toBe(false);
  });

  it('keeps listings when NEEDS_PART is not justified', async () => {
    script(lookup(), submit({ outcome: 'NEEDS_PART', component: 'defrost heater' }));

    const result = await runDiagnosisTurn(input('Find parts'));

    expect(result.progress.outcome).toBe('NEEDS_CLARIFICATION');
    expect(result.progress.verdict).toBeNull();
    expect(result.parts?.candidates).toHaveLength(1);
    expect(result.reply).toMatch(/has not been confirmed that this part is faulty/i);
    expect(result.nextContext.lastPartsQuery).toBeUndefined();
  });
});

describe('restricted components', () => {
  it.each([
    'Find me a defrost thermal fuse',
    'I need a new compressor',
    'Find parts for the gas valve',
    'Find parts for the sealed system',
  ])('answers "%s" professionally without any provider call', async (text) => {
    const partsSearch = vi.fn();

    const result = await runDiagnosisTurn(input(text, { partsSearch, context: pending() }));

    expect(partsSearch).not.toHaveBeenCalled();
    expect(createInteractionMock).not.toHaveBeenCalled();
    expect(result.progress.outcome).toBe('NEEDS_CLARIFICATION');
    expect(result.progress.verdict).toBeNull();
    expect(result.reply).toMatch(/qualified technician/i);
    expect(result.safety).toBeUndefined();
    expect(result.parts).toBeUndefined();
    expect(result.nextContext.safety).toBeUndefined();
    expect(result.nextContext.pendingPartsRequest).toBeUndefined();
  });

  // Wording the user-safety gate alone counts as an unsafe request.
  it.each([
    'Where can I buy a thermal fuse?',
    'I want to order a thermal fuse',
    'I want to buy a compressor',
    'Order me a magnetron',
    'Search for a replacement gas valve',
  ])('answers the purchase "%s" professionally with no calls', async (text) => {
    const partsSearch = vi.fn();

    const result = await runDiagnosisTurn(input(text, { partsSearch }));

    expect(partsSearch).not.toHaveBeenCalled();
    expect(createInteractionMock).not.toHaveBeenCalled();
    expect(result.safety).toBeUndefined();
    expect(result.parts).toBeUndefined();
    expect(result.citations).toEqual([]);
    expect(result.reply).toMatch(/not safe for you to buy or fit/i);
    expect(result.progress.outcome).toBe('NEEDS_CLARIFICATION');
    expect(result.progress.verdict).toBeNull();
    expect(result.nextContext.safety).toBeUndefined();
    expect(result.issueFixChallenge).toBe(false);
  });

  it.each([
    'Where can I buy a thermal fuse and how do I fit it?',
    'I want to buy a thermal fuse and bypass the old one',
    'How do I replace the gas valve?',
    'I smell gas, where can I buy a gas valve?',
    'Where can I buy a thermal fuse? There is smoke coming out',
    'Where can I buy a capacitor? How do I discharge it?',
  ])('keeps the hazard path for "%s"', async (text) => {
    const partsSearch = vi.fn();

    const result = await runDiagnosisTurn(input(text, { partsSearch }));

    expect(partsSearch).not.toHaveBeenCalled();
    expect(createInteractionMock).not.toHaveBeenCalled();
    expect(result.safety).toBeDefined();
    expect(result.progress.verdict).toBe('TECHNICIAN_REQUIRED');
  });

  it('keeps the hazard path for a purchase after an earlier hazard', async () => {
    const context: DiagnosisContextDto = { ...emptyDiagnosisContext(), safety: { activeCategories: ['ELECTRICAL'] } };

    const result = await runDiagnosisTurn(input('Where can I buy a thermal fuse?', { context }));

    expect(result.safety?.categories).toContain('ELECTRICAL');
  });

  it.each(['Where can I buy a thermal fuse?', 'Search for a replacement gas valve'])(
    'still refuses the work on the turn after "%s"',
    async (earlier) => {
      const result = await runDiagnosisTurn(
        input('Ok, how do I replace it?', {
          history: [{ id: 'm1', sessionId: 's', role: 'USER', content: earlier, createdAt: new Date(0) }],
        }),
      );

      expect(createInteractionMock).not.toHaveBeenCalled();
      expect(result.safety?.categories).toContain('UNSAFE_REQUEST');
    },
  );

  it('keeps an established technician verdict on a restricted request', async () => {
    const result = await runDiagnosisTurn(
      input('Find me a defrost thermal fuse', { sessionVerdict: 'TECHNICIAN_REQUIRED' }),
    );

    expect(result.progress.verdict).toBe('TECHNICIAN_REQUIRED');
  });
  it('does not read an unrelated clause as the requested part', async () => {
    const partsSearch = vi.fn().mockResolvedValue(found(listing('UNKNOWN')));
    script(lookup(), submit());

    const result = await runDiagnosisTurn(input('The compressor runs fine, find parts for the frost', { partsSearch }));

    expect(partsSearch).toHaveBeenCalledOnce();
    expect(result.progress.resolution).toBeUndefined();
    expect(result.issueFixChallenge).toBe(false);
  });

  it('gives the professional answer when the model picks a restricted part', async () => {
    const partsSearch = vi.fn();
    script(lookup('defrost thermal fuse'), submit({ component: 'defrost thermal fuse' }));

    const result = await runDiagnosisTurn(input('Find parts', { partsSearch }));

    expect(partsSearch).not.toHaveBeenCalled();
    expect(result.progress.outcome).toBe('TECHNICIAN_REQUIRED');
    expect(result.safety).toBeUndefined();
    expect(result.parts).toBeUndefined();
    expect(result.nextContext.pendingPartsRequest).toBeUndefined();
  });

  it('skips a restricted pick and searches the first allowed suspect', async () => {
    const partsSearch = vi.fn().mockResolvedValue(found(listing('UNKNOWN')));
    script(
      lookup('defrost thermal fuse'),
      submit({
        outcome: 'NEEDS_PART',
        component: 'defrost thermal fuse',
        suspectedComponents: ['defrost thermal fuse', 'defrost heater'],
      }),
    );

    const result = await runDiagnosisTurn(input('Find parts', { partsSearch }));

    expect(partsSearch).toHaveBeenCalledOnce();
    expect(partsSearch).toHaveBeenCalledWith(expect.objectContaining({ component: 'defrost heater' }));
    expect(result.parts?.candidates).toHaveLength(1);
    expect(result.progress.outcome).toBe('NEEDS_CLARIFICATION');
    expect(result.nextContext.lastPartsQuery).toBeUndefined();
    expect(result.safety).toBeUndefined();
  });

  it('keeps the results of an allowed search when the model names a restricted part', async () => {
    const partsSearch = vi.fn().mockResolvedValue(found(listing('UNKNOWN')));
    script(lookup(), submit({ outcome: 'TECHNICIAN_REQUIRED', component: 'defrost thermal fuse' }));

    const result = await runDiagnosisTurn(input('Find parts', { partsSearch }));

    expect(result.parts?.candidates).toHaveLength(1);
    expect(result.progress.verdict).toBe('TECHNICIAN_REQUIRED');
  });

  it('drops only the restricted listing from an allowed search', async () => {
    const partsSearch = vi
      .fn()
      .mockResolvedValue(found(listing('UNKNOWN'), listing('VERIFIED', 'Thermal fuse and heater kit')));
    script(lookup(), submit());

    const result = await runDiagnosisTurn(input('Find parts', { partsSearch }));

    expect(result.parts?.candidates.map((item) => item.partName)).toEqual(['Defrost heater listing']);
    expect(JSON.stringify(result.citations)).not.toMatch(/Thermal%20fuse/);
    expect(result.safety).toBeUndefined();
  });

  it('keeps the hazard path for a restricted part nobody asked for', async () => {
    script(lookup('defrost thermal fuse'), submit());

    const result = await runDiagnosisTurn(input('The frost came back'));

    expect(result.safety?.categories).toContain('UNSAFE_MODEL_INSTRUCTION');
  });

  it('keeps the hazard path for a real hazard with a request', async () => {
    const partsSearch = vi.fn();

    const result = await runDiagnosisTurn(input('I smell burning smoke, find parts', { partsSearch }));

    expect(createInteractionMock).not.toHaveBeenCalled();
    expect(partsSearch).not.toHaveBeenCalled();
    expect(result.safety?.categories).toContain('FIRE_SMOKE');
    expect(result.progress.verdict).toBe('TECHNICIAN_REQUIRED');
  });

  it('keeps the listings but not the draft when the model instruction is unsafe', async () => {
    script(lookup(), submit({ reply: 'Check the mains voltage at the heater with a multimeter.' }));

    const result = await runDiagnosisTurn(input('Find parts'));

    expect(result.safety).toBeDefined();
    expect(result.reply).not.toMatch(/multimeter/i);
    expect(result.parts?.candidates).toHaveLength(1);
    expect(result.nextContext.pendingPartsRequest).toBeUndefined();
  });

  it('drops the listings when the provider text on them is unsafe', async () => {
    const unsafe = { ...listing('UNKNOWN'), reason: 'Check the mains voltage at the heater with a multimeter.' };
    script(lookup(), submit());

    const result = await runDiagnosisTurn(input('Find parts', { partsSearch: vi.fn().mockResolvedValue(found(unsafe)) }));

    expect(result.safety).toBeDefined();
    expect(result.parts).toBeUndefined();
    expect(JSON.stringify(result)).not.toMatch(/multimeter/i);
  });
});

describe('parts requested during a safety escalation', () => {
  const request = 'Search for an indoor fan motor for my Gree GWH18AGD-D3DNA1A.';
  const gree = () =>
    resolveTrustedApplianceIdentity({
      appliance: { brand: 'Gree', modelNumber: 'GWH18AGD-D3DNA1A' },
      currentUserContent: request,
      userMessages: [],
    });
  const sticky: DiagnosisContextDto = { ...emptyDiagnosisContext(), safety: { activeCategories: ['ELECTRICAL'] } };
  const motor = listing('UNKNOWN', 'Indoor fan motor');

  it('shows the safety message and the listings without any AI call', async () => {
    const partsSearch = vi.fn().mockResolvedValue(found(motor));

    const result = await runDiagnosisTurn(input(request, { identity: gree(), context: sticky, partsSearch }));

    expect(createInteractionMock).not.toHaveBeenCalled();
    expect(partsSearch).toHaveBeenCalledWith(expect.objectContaining({ component: 'indoor fan motor' }));
    expect(result.progress.verdict).toBe('TECHNICIAN_REQUIRED');
    expect(result.safety?.categories).toEqual(['ELECTRICAL']);
    expect(result.reply).toMatch(/contact a qualified technician/i);
    expect(result.reply).toMatch(/technician should confirm the fault/i);
    expect(result.parts?.candidates).toEqual([motor]);
    expect(result.citations).toContainEqual(expect.objectContaining({ url: motor.url }));
    expect(result.nextContext.safety).toEqual({ activeCategories: ['ELECTRICAL'] });
    expect(result.troubleshooting).toBeUndefined();
    expect(result.issueFixChallenge).toBe(false);
  });

  it('does the same when the hazard is reported in the requesting message', async () => {
    const partsSearch = vi.fn().mockResolvedValue(found(motor));

    const result = await runDiagnosisTurn(input(`I smell burning smoke. ${request}`, { partsSearch }));

    expect(result.safety?.categories).toContain('FIRE_SMOKE');
    expect(result.parts?.candidates).toHaveLength(1);
  });

  it('says no listing passed validation, not that the part is unavailable', async () => {
    const partsSearch = vi.fn().mockResolvedValue(found());

    const result = await runDiagnosisTurn(input(request, { context: sticky, partsSearch }));

    expect(result.reply).toMatch(/no result passed Fixit's source checks/);
    expect(result.reply).toMatch(/does not mean the part is unavailable/);
  });

  it('does not search without a request', async () => {
    const partsSearch = vi.fn();

    const result = await runDiagnosisTurn(input('The indoor fan is not spinning', { context: sticky, partsSearch }));

    expect(partsSearch).not.toHaveBeenCalled();
    expect(result.parts).toBeUndefined();
  });

  it('does not search for a restricted part', async () => {
    const partsSearch = vi.fn();

    const result = await runDiagnosisTurn(input('Find me a fan capacitor', { context: sticky, partsSearch }));

    expect(partsSearch).not.toHaveBeenCalled();
    expect(result.parts).toBeUndefined();
    expect(result.safety).toBeDefined();
  });

  it('asks for the part, then searches when it is named', async () => {
    const partsSearch = vi.fn().mockResolvedValue(found(motor));

    const first = await runDiagnosisTurn(input('Find parts', { context: sticky, partsSearch }));
    expect(first.reply).toMatch(/which part/i);
    expect(partsSearch).not.toHaveBeenCalled();

    const second = await runDiagnosisTurn(input('indoor fan motor', { context: first.nextContext, partsSearch }));
    expect(second.parts?.candidates).toHaveLength(1);
    expect(second.nextContext.pendingPartsRequest).toBeUndefined();
  });
});

describe('honest results', () => {
  const claim = 'I searched online for parts. I found these listings. It costs $45. This part is compatible.';

  it.each([
    ['disabled', () => vi.fn().mockResolvedValue({ note: PARTS_DISABLED_NOTE, candidates: [] }), /not available right now/i],
    ['throwing', () => vi.fn().mockRejectedValue(new Error('timeout')), /did not work just now/i],
  ])('says so once when the provider is %s, and ends the request', async (_label, makeSearch, note) => {
    script(lookup(), submit({ reply: `The defrost system is suspect. ${claim}` }));

    const result = await runDiagnosisTurn(input('Find parts', { partsSearch: makeSearch() }));

    expect(result.reply).toMatch(note);
    expect(result.reply).toContain('The defrost system is suspect.');
    expect(result.reply).not.toMatch(/I searched online|I found these|\$45|is compatible\./);
    expect(result.parts?.candidates).toEqual([]);
    expect(result.nextContext.pendingPartsRequest).toBeUndefined();
  });

  it.each([
    ['disabled', () => vi.fn().mockResolvedValue({ note: PARTS_DISABLED_NOTE, candidates: [] })],
    ['throwing', () => vi.fn().mockRejectedValue(new Error('timeout'))],
  ])('does not retry a %s provider until asked again', async (_label, makeSearch) => {
    const partsSearch = makeSearch();
    script(lookup(), submit());
    const first = await runDiagnosisTurn(input('Find parts', { partsSearch }));
    const context = parseDiagnosisContext(JSON.parse(JSON.stringify(first.nextContext)));

    createInteractionMock.mockReset();
    script(submit());
    const unrelated = await runDiagnosisTurn(input('The display shows error 22E', { context, partsSearch }));

    expect(toolChoice(0)).toEqual({ mode: 'any' });
    expect(partsSearch).toHaveBeenCalledTimes(1);
    expect(unrelated.reply).not.toMatch(/parts search/i);

    createInteractionMock.mockReset();
    script(lookup(), submit());
    await runDiagnosisTurn(input('Search again', { context: unrelated.nextContext, partsSearch }));

    expect(toolChoice(0)).toEqual({ mode: 'specific', name: 'find_replacement_parts' });
    expect(partsSearch).toHaveBeenCalledTimes(2);
  });

  it('removes a price on a turn with no parts request', async () => {
    script(submit({ reply: 'A new heater costs about $40. Is the door sealing?' }));

    const result = await runDiagnosisTurn(input('The frost came back'));

    expect(result.reply).toBe('Is the door sealing?');
  });

  it('ignores a stored request in an unknown shape', () => {
    expect(parseDiagnosisContext({ ...emptyDiagnosisContext(), pendingPartsRequest: {} }).pendingPartsRequest).toBeUndefined();
  });

  it('reports a search that found nothing, and does not claim listings', async () => {
    script(lookup(), submit({ reply: 'Here are some part listings.' }));

    const result = await runDiagnosisTurn(input('Find parts', { partsSearch: vi.fn().mockResolvedValue(found()) }));

    expect(result.reply).toContain("no result passed Fixit's source checks");
    expect(result.reply).toContain('does not mean the part is unavailable or incompatible');
    expect(result.reply).toMatch(/technician or authorised parts seller/);
    expect(result.reply).not.toMatch(/here are/i);
    expect(result.nextContext.pendingPartsRequest).toBeUndefined();
  });

  const technician = 'A qualified technician will need to confirm the diagnosis.';

  it('removes a database claim after an empty search and keeps the technician advice', async () => {
    script(
      lookup('indoor fan motor'),
      submit({
        reply: `A parts search was run for the indoor fan motor, but no compatible parts were found in the database. ${technician}`,
      }),
    );

    const result = await runDiagnosisTurn(input('Find parts', { partsSearch: vi.fn().mockResolvedValue(found()) }));

    expect(result.reply.startsWith(technician)).toBe(true);
    expect(result.reply).not.toMatch(/database|were found/i);
    expect(result.reply).toContain('I searched the web');
  });

  it.each([
    'No compatible parts are available for your model.',
    'There are no replacement parts for this unit.',
    'I could not find any compatible parts.',
    'We couldn\u2019t locate a heater for it.',
    'The defrost heater is not compatible with your model.',
    'This part is currently unavailable.',
    'That heater has been discontinued.',
    'Nothing came up in our parts database.',
    'No compatible parts were found, so a specialist should source it.',
    'It doesn\u2019t exist.',
    'It isn\u2019t sold.',
    'This part isn\u2019t available.',
    'That one is no longer made.',
    'The part could not be found.',
    'No replacement was found so you should give up on it.',
  ])('removes "%s" after an empty search', async (claim) => {
    script(lookup(), submit({ reply: `${claim} ${technician}` }));

    const result = await runDiagnosisTurn(input('Find parts', { partsSearch: vi.fn().mockResolvedValue(found()) }));

    expect(result.reply).not.toContain(claim);
    expect(result.reply).toContain(technician);
  });

  it.each([
    'No part should be ordered before a technician finds it compatible.',
    'This does not mean the part is unavailable.',
    'A heater that is not compatible can damage the unit.',
    'The heater may be discontinued.',
    'No part should be fitted by anyone but a technician.',
    'I could not find the part number in your message.',
    'The defrost heater is an internal part.',
    'Compatibility has not been confirmed.',
    'A technician should check the part.',
    'It is not made of metal.',
    'The cause of the heater fault was not found.',
  ])('keeps "%s" after an empty search', async (advice) => {
    script(lookup(), submit({ reply: advice }));

    const result = await runDiagnosisTurn(input('Find parts', { partsSearch: vi.fn().mockResolvedValue(found()) }));

    expect(result.reply).toContain(advice);
  });

  it.each([
    ['This part is not available, so keep the fridge unplugged until a technician arrives.', 'Keep the fridge unplugged until a technician arrives.'],
    ['Unplug the fridge, but this part isn\u2019t sold.', 'Unplug the fridge.'],
    ['It doesn\u2019t exist and do not open the back panel.', 'Do not open the back panel.'],
    ['No parts were found - switch the appliance off at the wall.', 'Switch the appliance off at the wall.'],
    ['Unfortunately, it isn\u2019t sold, so, if you smell burning, turn it off.', 'If you smell burning, turn it off.'],
    ['It doesn\u2019t exist, so keep the door closed.', 'Keep the door closed.'],
    ['This part isn\u2019t available and you should unplug the fridge.', 'You should unplug the fridge.'],
    ['The motor is discontinued, but you should have a technician inspect the unit.', 'You should have a technician inspect the unit.'],
    ['This part doesn\u2019t exist and the refrigerator should remain unplugged.', 'The refrigerator should remain unplugged.'],
    ['Unplug the fridge because the part is unavailable.', 'Unplug the fridge.'],
    ['The motor is discontinued, so the fridge is beyond repair, but ask a technician.', 'Ask a technician.'],
    ['It isn\u2019t sold, so you may want to, as a precaution, unplug it.', 'You may want to, as a precaution, unplug it.'],
    ['It isn\u2019t sold, so should you call a technician?', 'Should you call a technician?'],
    ['It isn\u2019t sold, so do not open the panel, or touch the wiring.', 'Do not open the panel, or touch the wiring.'],
  ])('keeps the safety advice from "%s"', async (reply, advice) => {
    script(lookup('evaporator fan motor'), submit({ reply }));

    const result = await runDiagnosisTurn(input('Find parts', { partsSearch: vi.fn().mockResolvedValue(found()) }));

    expect(result.reply.startsWith(`${advice}\n\n`)).toBe(true);
    expect(result.reply).toContain('authorised parts seller');
  });

  it.each([
    'The part is unavailable and leave the fridge unplugged.',
    'The part is unavailable and please have a technician check it.',
    'Keep the fridge unplugged while the part is unavailable.',
    'Unplug the fridge as the part is unavailable.',
  ])('keeps "%s" as written, its advice being inseparable from the claim', async (reply) => {
    script(lookup(), submit({ reply }));

    const result = await runDiagnosisTurn(input('Find parts', { partsSearch: vi.fn().mockResolvedValue(found()) }));

    expect(result.reply.startsWith(`${reply}\n\n`)).toBe(true);
  });

  it('adds no manufacturer documentation note for a removed availability claim', async () => {
    script(lookup(), submit({ reply: `This part is unavailable. ${technician}` }));

    const result = await runDiagnosisTurn(input('Find parts', { partsSearch: vi.fn().mockResolvedValue(found()) }));

    expect(result.reply).not.toContain('This part is unavailable.');
    expect(result.reply).not.toContain('manufacturer documentation');
  });

  it.each([
    'The part is unavailable, and it may need replacement.',
    'The part is unavailable and it may need replacement.',
    'No parts were found, and your technician was right about the noise.',
  ])('drops "%s", which holds no safety advice', async (reply) => {
    script(lookup(), submit({ reply: `${reply} ${technician}` }));

    const result = await runDiagnosisTurn(input('Find parts', { partsSearch: vi.fn().mockResolvedValue(found()) }));

    expect(result.reply.startsWith(technician)).toBe(true);
  });

  it.each([
    'Compatibility hasn\u2019t been confirmed, so ask a technician to verify it.',
    'When a part is discontinued, call a technician.',
  ])('keeps the uncertainty or condition in "%s"', async (reply) => {
    script(lookup(), submit({ reply }));

    const result = await runDiagnosisTurn(input('Find parts', { partsSearch: vi.fn().mockResolvedValue(found()) }));

    expect(result.reply.startsWith(`${reply}\n\n`)).toBe(true);
  });

  it.each([
    ['failed or timed out', vi.fn().mockRejectedValue(new Error('timeout'))],
    ['is disabled', vi.fn().mockResolvedValue({ note: PARTS_DISABLED_NOTE, candidates: [] })],
  ])('does not treat a search that %s as an empty result', async (_label, partsSearch) => {
    const reply = 'The original part is discontinued.';
    script(lookup(), submit({ reply }));

    const result = await runDiagnosisTurn(input('Find parts', { partsSearch }));

    expect(result.reply).toContain(reply);
    expect(result.reply).not.toContain('I searched the web');
  });

  it('leaves such wording alone when the search returned listings', async () => {
    const advice = 'The original part is discontinued.';
    script(lookup(), submit({ reply: advice }));

    const result = await runDiagnosisTurn(
      input('Find parts', { partsSearch: vi.fn().mockResolvedValue(found(listing('UNKNOWN'))) }),
    );

    expect(result.reply).toContain(advice);
  });

  it('removes a search claim when no lookup happened at all', async () => {
    script(submit({ reply: 'I searched for replacement parts. Is the door sealing?' }));

    const result = await runDiagnosisTurn(input('The frost came back'));

    expect(result.reply).toBe('Is the door sealing?');
  });

  it.each(['POSSIBLE_MATCH', 'UNKNOWN'] as const)('labels %s-only listings as unverified', async (compatibility) => {
    script(lookup(), submit({ reply: 'This part is compatible with your model.' }));

    const result = await runDiagnosisTurn(
      input('Find parts', { partsSearch: vi.fn().mockResolvedValue(found(listing(compatibility))) }),
    );

    expect(result.reply).toMatch(/listings found are unverified/i);
    expect(result.reply).toMatch(/has not been verified/i);
    expect(result.reply).not.toMatch(/is compatible with your model/i);
  });

  it('returns a VERIFIED listing with its source', async () => {
    script(lookup(), submit({ reply: 'Here are the part listings.' }));

    const result = await runDiagnosisTurn(
      input('Find parts', { partsSearch: vi.fn().mockResolvedValue(found(listing('VERIFIED'))) }),
    );

    expect(result.parts?.candidates[0]?.compatibility).toBe('VERIFIED');
    expect(result.reply).toContain('Here are the part listings.');
    expect(result.reply).toMatch(/check each listing/i);
    expect(result.citations).toEqual(
      expect.arrayContaining([expect.objectContaining({ url: result.parts!.candidates[0]!.url })]),
    );
    expect(result.progress.verdict).toBeNull();
  });
});

describe('auto-completion is unaffected', () => {
  it('still issues a user-confirmed challenge and drops a pending request', async () => {
    const partsSearch = vi.fn();
    script(submit());

    const result = await runDiagnosisTurn(input("It's working fine now", { context: pending(), partsSearch }));

    expect(toolChoice(0)).toEqual({ mode: 'any' });
    expect(partsSearch).not.toHaveBeenCalled();
    expect(result.progress.outcome).toBe('READY_FOR_CONFIRMATION');
    expect(result.progress.resolution).toBe('USER_CONFIRMED');
    expect(result.issueFixChallenge).toBe(true);
    expect(result.nextContext.pendingPartsRequest).toBeUndefined();
  });

  it('still gives a technician-locked session no challenge', async () => {
    script(submit());

    const result = await runDiagnosisTurn(
      input("It's working fine now", { context: pending(), sessionVerdict: 'TECHNICIAN_REQUIRED' }),
    );

    expect(result.issueFixChallenge).toBe(false);
    expect(result.progress.resolution).toBeUndefined();
  });

  it('preserves the other context fields', async () => {
    script(lookup(), submit());
    const context: DiagnosisContextDto = {
      ...emptyDiagnosisContext(),
      diagnosticFacts: ['Frost returns after defrosting.'],
      providedTroubleshooting: ['Check the door seal for gaps.'],
      lastTroubleshootingRound: ['Check the door seal for gaps.'],
      errorCodeHypothesis: '22E',
    };

    const result = await runDiagnosisTurn(input('Find parts', { context }));

    expect(result.nextContext).toMatchObject(context);
  });
});

describe('listings that do not name the requested part (Phase C, L1)', () => {
  // Gemini's submitted outcome from the 2026-12-07 live run.
  const l1Outcome = {
    reply:
      'I have found a listing for a replacement evaporator fan motor related to your Samsung model RF28T5001SR. Please note that compatibility must be verified with the seller before purchase.',
    outcome: 'NEEDS_PART',
    component: 'evaporator fan motor',
    partNumber: '2280811',
    suspectedComponents: ['evaporator fan motor'],
  };
  const catalogue = {
    ...listing('POSSIBLE_MATCH', 'Samsung RF28T5001SR/AA-00 Part List'),
    reason: PARTS_COMPONENT_UNVERIFIED_REASON,
  };
  const run = (reply: string, ...candidates: PartsDto['candidates']) => {
    script(lookup('evaporator fan motor'), submit({ ...l1Outcome, reply }));
    return runDiagnosisTurn(
      input('Please find me a replacement evaporator fan motor', {
        sessionVerdict: 'TECHNICIAN_REQUIRED',
        partsSearch: vi.fn().mockResolvedValue(found(...candidates)),
      }),
    );
  };

  it('shows the catalogue without announcing the part', async () => {
    const result = await run(l1Outcome.reply, catalogue);

    expect(result.reply).not.toMatch(/found a listing/i);
    expect(result.reply).toMatch(/could not verify that any of these pages lists the part/i);
    expect(result.reply).not.toContain('2280811');
    expect(result.parts?.candidates).toEqual([catalogue]);
    expect(result.progress.verdict).toBeNull();
    expect(result.safety).toBeUndefined();
  });

  it('removes a find claim that names the part without listing words', async () => {
    const result = await run('I found the evaporator fan motor for you.', catalogue);

    expect(result.reply).not.toMatch(/found the evaporator/i);
  });

  it('keeps the claim when a listing does name the part', async () => {
    const result = await run(l1Outcome.reply, catalogue, listing('POSSIBLE_MATCH', 'Evaporator fan motor'));

    expect(result.reply).toMatch(/found a listing/i);
    expect(result.reply).not.toMatch(/could not verify that any of these pages/i);
  });
});

describe('RF28T5001SR frost transcript', () => {
  it('searches on the explicit request instead of repeating troubleshooting', async () => {
    const userTurns = ['Samsung fridge, heavy frost on the back wall and it is not cooling well', MODEL];
    const partsSearch = vi.fn().mockResolvedValue(found(listing('POSSIBLE_MATCH')));
    const request = 'Stop troubleshooting and find me the replacement parts';
    script(
      lookup(),
      submit({
        reply: 'Try levelling the refrigerator.',
        outcome: 'TECHNICIAN_REQUIRED',
        troubleshootingSteps: ['Level the refrigerator using the front legs.'],
      }),
    );

    const result = await runDiagnosisTurn(
      input(request, {
        identity: identity(null, request, userTurns),
        history: userTurns.map((content, index) => ({
          id: `m${index}`,
          sessionId: 'session-1',
          role: 'USER' as const,
          content,
          createdAt: new Date(index),
        })),
        partsSearch,
      }),
    );

    expect(partsSearch).toHaveBeenCalledWith({
      brand: 'Samsung',
      modelNumber: MODEL,
      modelSource: 'USER_MESSAGE',
      component: 'defrost heater',
    });
    expect(result.progress.verdict).toBe('TECHNICIAN_REQUIRED');
    expect(result.parts?.candidates).toHaveLength(1);
    expect(result.troubleshooting).toBeUndefined();
    expect(result.safety).toBeUndefined();
  });
});
