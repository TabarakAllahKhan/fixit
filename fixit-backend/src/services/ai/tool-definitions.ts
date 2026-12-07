import type { AiFunctionDeclaration } from './provider.js';

// Small explicit tool surface. The model may request work, but backend code
// validates every argument and decides what may be returned or persisted.
// These are native Gemini Interactions API function declarations. Zod schemas
// in ai.validator.ts remain the only authority for executed arguments.

const outcomeValues = [
  'NEEDS_CLARIFICATION',
  'NEEDS_MODEL_NUMBER',
  'READY_FOR_CONFIRMATION',
  'NEEDS_PART',
  'TECHNICIAN_REQUIRED',
  'UNRESOLVED',
  'FIXED',
];

// Gemini's function schema subset does not accept `type: ["string", "null"]`.
// Optional fields still accept omissions/null at the Zod boundary; the
// descriptions tell the model exactly how to omit them.
function normalizeSchema(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(normalizeSchema);
  if (node && typeof node === 'object') {
    const result: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(node)) {
      if (key === 'type' && Array.isArray(value)) {
        const nonNull = value.filter((item) => item !== 'null');
        result[key] = nonNull.length === 1 ? nonNull[0] : nonNull;
      } else {
        result[key] = normalizeSchema(value);
      }
    }
    return result;
  }
  return node;
}

function declaration(
  name: string,
  description: string,
  parameters: Record<string, unknown>,
): AiFunctionDeclaration {
  return {
    type: 'function',
    name,
    description,
    parameters: normalizeSchema(parameters) as Record<string, unknown>,
  };
}

export const diagnosisTools: readonly AiFunctionDeclaration[] = [
  declaration(
    'search_error_codes',
    'Look up error-code candidates for the trusted appliance brand. Use when an error code is known or suspected. A brand + code match does not confirm the appliance: only candidates marked trusted are authoritative, and a code with several meanings for this brand is returned untrusted.',
    {
      type: 'object',
      properties: {
        codes: {
          type: 'array',
          description: 'Exact code-like tokens to look up. Omit to use clues already in the conversation.',
          items: { type: 'string', maxLength: 16 },
          maxItems: 8,
        },
      },
      additionalProperties: false,
    },
  ),
  declaration(
    'get_repair_steps',
    'Retrieve a complete approved, user-safe repair sequence. The backend resolves the error code to an approved record and rejects partial, unreviewed, unsafe or inapplicable sequences.',
    {
      type: 'object',
      properties: {
        errorCode: {
          type: 'string',
          minLength: 1,
          maxLength: 36,
          description:
            'The manufacturer error code from Backend knowledge candidates (errorCodes[].code), e.g. FE. This is NOT the appliance model number and NOT an internal database UUID; the backend resolves it to the approved record.',
        },
      },
      required: ['errorCode'],
      additionalProperties: false,
    },
  ),
  declaration(
    'find_replacement_parts',
    'Search for replacement parts using the backend-trusted appliance identity. Only a suspected component (and optional part number) may be supplied; the backend supplies the trusted brand and model. Use it when the user asks to find or buy a part, or when the evidence supports a failed component. Do not call it when the trusted model number is missing (ask for the model instead), during an immediate hazard, or for a restricted or safety-critical component (capacitors, thermal fuses and safety devices, gas hardware, sealed refrigeration parts, mains wiring, door switches and interlocks, microwave internal parts). Call it at most once per request; after a result, including a disabled, failed or empty one, submit the outcome. Listings do not confirm a fault, do not change the verdict, carry no confirmed price or stock, and are compatible only as far as the result marks them.',
    {
      type: 'object',
      properties: {
        component: {
          type: 'string',
          minLength: 1,
          maxLength: 120,
          description:
            'The part the user named; otherwise the suspected component best supported by the diagnosis so far.',
        },
        partNumber: {
          type: 'string',
          minLength: 1,
          maxLength: 64,
          description:
            'Only a part number supplied by a backend tool result or knowledge record. Omit when unknown; never guess one.',
        },
      },
      required: ['component'],
      additionalProperties: false,
    },
  ),
  declaration(
    'submit_diagnosis_outcome',
    'Finish the turn with the user-facing reply and proposed diagnostic state. Always use this tool instead of plain final text. reply and outcome are mandatory; omit optional fields that do not apply (or send null). Use READY_FOR_CONFIRMATION only after giving concrete safe troubleshootingSteps the user can try and then report back on; never use FIXED (only the user can confirm a fix). Use NEEDS_CLARIFICATION while information is missing; reserve TECHNICIAN_REQUIRED for immediate hazards or confirmed professional-only work. Never include dangerous repair instructions in reply, followUpQuestion or troubleshootingSteps.',
    // Only reply/outcome are truly required. Gemini must be able to omit the
    // nullable optional arguments; Zod remains the authority for every supplied
    // value, type and bound.
    {
      type: 'object',
      properties: {
        reply: {
          type: 'string',
          description: 'The complete user-facing answer for this turn. Required in every call.',
        },
        outcome: { type: 'string', enum: outcomeValues },
        followUpQuestion: {
          type: 'string',
          description:
            'One short diagnostic question, or null/omitted when none is needed. Omit for terminal outcomes such as TECHNICIAN_REQUIRED or UNRESOLVED.',
        },
        suspectedComponents: {
          type: 'array',
          items: { type: 'string' },
          description: 'Suspected component names, or null/omitted when there are none.',
        },
        diagnosticFacts: {
          type: 'array',
          items: { type: 'string' },
          description: 'Observed diagnostic facts, or null/omitted when there are none.',
        },
        component: {
          type: 'string',
          description: 'Component for parts discovery, or null/omitted when no part is needed.',
        },
        partNumber: {
          type: 'string',
          description:
            'Part number only when a backend tool result or knowledge record supplied it, or null/omitted when unknown. Never guess one.',
        },
        troubleshootingSteps: {
          type: 'array',
          items: { type: 'string' },
          description:
            'Up to 8 concrete, safe, non-invasive steps the user can do now (settings, cleaning accessible filters, checking the door is latched, resetting a tripped breaker), or null/omitted when none. Required for READY_FOR_CONFIRMATION unless approved repair steps were returned or the user reports the problem is solved. Never include opening panels, live electrical, gas, refrigerant or safety-device work.',
        },
      },
      required: ['reply', 'outcome'],
      additionalProperties: false,
    },
  ),
];

export const diagnosisToolNames = new Set(diagnosisTools.map((tool) => tool.name));
