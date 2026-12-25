// The canonical diagnosis tools: each is defined once, for every AI provider.
// Nothing here knows a provider's format or SDK.
import { applianceSearchWords } from '../../appliance-kind.js';
import {
  findReplacementPartsArgsSchema,
  getRepairStepsArgsSchema,
  searchErrorCodeArgsSchema,
  submitDiagnosisOutcomeSchema,
  type PartsDto,
} from '../../../validators/ai.validator.js';
import {
  extractCandidateCodes,
  getApprovedRepairSequence,
  searchErrorCodes,
  type ApprovedRepairSequence,
  type KnowledgeApplianceContext,
} from '../../knowledge.service.js';
import { hasTrustedModel } from '../appliance-identity.js';
import type { OrchestratorInput } from '../orchestrator.js';
import { PARTS_DISABLED_NOTE } from '../parts-intent.js';
import { requestedCountry } from '../parts-location.js';
import { allConversationText, isRestrictedForPurchase, userTexts } from '../turn-context.js';
import { defineTool, type ToolDefinition, type ToolState } from './types.js';

type ErrorCodeResolution =
  | { status: 'matched'; id: string }
  | { status: 'ineligible'; reason: string };

// errorCodeId is an internal database identifier and is never accepted from the
// model. The model supplies a manufacturer code; the backend performs a fresh
// knowledge search with the appliance's own brand and model scope, so
// a code returned by search_error_codes is resolvable even when it was not
// present in the precomputed prompt knowledge. `trusted` means approved with
// an exact scope match. Only a single unambiguous trusted match may be used.
async function resolveErrorCodeId(
  input: OrchestratorInput,
  errorCode: string,
): Promise<ErrorCodeResolution> {
  const normalized = errorCode.trim().toUpperCase();
  const knowledge = await searchErrorCodes(
    {
      brand: input.identity.brand,
      modelScope: input.identity.modelScope ?? undefined,
    },
    [normalized],
    input.includeUnreviewed,
  );
  const matches = knowledge.errorCodes.filter(
    (candidate) => candidate.code.trim().toUpperCase() === normalized && candidate.trusted,
  );

  if (matches.length === 0) {
    return {
      status: 'ineligible',
      reason: 'The error code is unknown, not approved, or not applicable to this appliance.',
    };
  }
  if (matches.length > 1) {
    return {
      status: 'ineligible',
      reason: 'The error code matches more than one approved record; no repair sequence can be selected.',
    };
  }
  return { status: 'matched', id: matches[0]!.id };
}

// "fan motor" becomes "evaporator fan motor" when that is the only suspected
// component ending in the requested name. With none, or several, it stays broad.
function moreSpecificComponent(component: string, input: OrchestratorInput): string {
  // A restricted name is left as asked, so the turn is handled as restricted.
  if (isRestrictedForPurchase(input, component)) return component;
  const suffix = ` ${component.trim().toLowerCase()}`;
  const specific = new Set(
    input.context.suspectedComponents
      .map((item) => item.trim().toLowerCase())
      .filter((item) => item.endsWith(suffix) && !isRestrictedForPurchase(input, item)),
  );
  return specific.size === 1 ? [...specific][0]! : component;
}

export async function lookupParts(
  request: { component: string; partNumber?: string | null },
  input: OrchestratorInput,
  state: ToolState,
): Promise<PartsDto> {
  const trustedIdentity = input.identity;
  const requested = state.repeatComponent ?? request.component;
  const partNumber = state.repeatComponent ? undefined : request.partNumber?.trim();
  const component = moreSpecificComponent(requested, input);
  state.partsComponent = component;
  const done = (status: NonNullable<ToolState['partsStatus']>, parts: PartsDto): PartsDto => {
    state.partsStatus = status;
    state.parts = parts;
    return parts;
  };
  // A restricted component (or the subject of a refused request still in
  // the history window) is never looked up for user purchase. No provider
  // call is made; decideOutcome() turns the turn into a professional-repair
  // response.
  if (isRestrictedForPurchase(input, requested)) {
    return done('RESTRICTED', {
      note: 'This component is not safe for a user to replace. A qualified technician must diagnose and replace it.',
      candidates: [],
    });
  }
  // No model argument exists in the tool schema. The provider is called only
  // with the resolved, provenance-bearing identity from this turn's fresh
  // appliance row (or a valid versioned USER_MESSAGE model).
  if (!hasTrustedModel(trustedIdentity)) {
    return done('NO_MODEL', {
      note: input.identity.modelConflict
        ? 'Conflicting model numbers were reported. Confirm the exact model from the sticker before parts discovery.'
        : 'Ask the user for the exact appliance model number before parts discovery.',
      candidates: [],
    });
  }
  // Parts discovery is optional. A provider failure must degrade to zero
  // candidates instead of failing an otherwise valid diagnosis turn.
  try {
    const country = requestedCountry(input);
    // Only the wording of a country search uses the appliance type.
    const applianceType =
      country &&
      applianceSearchWords([input.sessionSymptom, ...(input.restrictionUserHistory ?? []), ...userTexts(input)]);
    const parts = await input.partsSearch({
      brand: trustedIdentity.brand,
      modelNumber: trustedIdentity.modelNumber,
      modelSource: trustedIdentity.modelSource,
      component,
      ...(country ? { country } : {}),
      ...(applianceType ? { applianceType } : {}),
      ...(partNumber ? { partNumber } : {}),
    });
    return done(parts.note === PARTS_DISABLED_NOTE ? 'DISABLED' : 'RAN', parts);
  } catch {
    return done('FAILED', {
      note: 'Parts search is currently unavailable. No part listings could be verified.',
      candidates: [],
    });
  }
}

export const searchErrorCodesTool = defineTool({
  name: 'search_error_codes',
  description:
    'Look up error-code candidates for the trusted appliance brand. Use when an error code is known or suspected. A brand + code match does not confirm the appliance: only candidates marked trusted are authoritative, and a code with several meanings for this brand is returned untrusted.',
  input: searchErrorCodeArgsSchema,
  async execute(parsed, { input }) {
    const codes = parsed.codes?.length ? parsed.codes : extractCandidateCodes(allConversationText(input));
    const knowledge = await searchErrorCodes(
      {
        brand: input.identity.brand,
        modelScope: input.identity.modelScope ?? undefined,
      },
      codes,
      input.includeUnreviewed,
    );
    return knowledge;
  },
});

export const getRepairStepsTool = defineTool({
  name: 'get_repair_steps',
  description:
    'Retrieve a complete approved, user-safe repair sequence. The backend resolves the error code to an approved record and rejects partial, unreviewed, unsafe or inapplicable sequences.',
  input: getRepairStepsArgsSchema,
  async execute(parsed, { input, state }) {
    const resolved = await resolveErrorCodeId(input, parsed.errorCode);
    let sequence: ApprovedRepairSequence;
    if (resolved.status === 'ineligible') {
      // An unknown, untrusted or ambiguous code is a normal ineligible result,
      // never a provider rejection and never a model-supplied database ID.
      sequence = { eligible: false, reason: resolved.reason, steps: [] };
    } else {
      sequence = await getApprovedRepairSequence(
        resolved.id,
        {
          brand: input.identity.brand,
          modelScope: input.identity.modelScope ?? undefined,
        } satisfies KnowledgeApplianceContext,
        input.includeUnreviewed,
      );
    }
    state.repairSequence = sequence;
    return {
      eligible: sequence.eligible,
      reason: sequence.reason,
      stepCount: sequence.steps.length,
      steps: sequence.steps,
    };
  },
});

export const findReplacementPartsTool = defineTool({
  name: 'find_replacement_parts',
  description:
    'Search the web for replacement parts using the backend-trusted appliance identity. This is a web search, not a parts database: an empty result means no page passed the source checks, and never that the part is unavailable or incompatible. Only a suspected component (and optional part number) may be supplied; the backend supplies the trusted brand and model. Use it when the user asks to find or buy a part, or when the evidence supports a failed component. Do not call it when the trusted model number is missing (ask for the model instead), during an immediate hazard, or for a restricted or safety-critical component (capacitors, thermal fuses and safety devices, gas hardware, sealed refrigeration parts, mains wiring, door switches and interlocks, microwave internal parts). Call it at most once per request; after a result, including a disabled, failed or empty one, submit the outcome. Listings do not confirm a fault, do not change the verdict, carry no confirmed price or stock, and are compatible only as far as the result marks them.',
  input: findReplacementPartsArgsSchema,
  execute: (parsed, { input, state }) => lookupParts(parsed, input, state),
});

export const submitDiagnosisOutcomeTool = defineTool({
  name: 'submit_diagnosis_outcome',
  description:
    'Finish the turn with the user-facing reply and proposed diagnostic state. Always use this tool instead of plain final text. reply and outcome are mandatory; omit optional fields that do not apply (or send null). Use READY_FOR_CONFIRMATION only after giving concrete safe troubleshootingSteps the user can try and then report back on; never use FIXED (only the user can confirm a fix). Use NEEDS_CLARIFICATION while information is missing; reserve TECHNICIAN_REQUIRED for immediate hazards or confirmed professional-only work. Never include dangerous repair instructions in reply, followUpQuestion or troubleshootingSteps.',
  input: submitDiagnosisOutcomeSchema,
  async execute(parsed, { state }) {
    state.final = parsed;
    return { accepted: true };
  },
});

// The order is the order the model sees.
export const diagnosisToolRegistry: readonly ToolDefinition[] = [
  searchErrorCodesTool,
  getRepairStepsTool,
  findReplacementPartsTool,
  submitDiagnosisOutcomeTool,
];
