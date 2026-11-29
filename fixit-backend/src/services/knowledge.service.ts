import { prisma } from '../config/prisma.js';
import { ReviewStatus, SafetyClass } from '../generated/prisma/client.js';
import type {
  CitationDto,
  KnowledgeDto,
  RepairStepKnowledgeDto,
} from '../validators/ai.validator.js';

// The knowledge base is the only source of authoritative repair guidance.
// This service retrieves rows and applies approval/scope/safety rules; prompts
// never grant those permissions to the model.

// Knowledge is scoped by brand (case-insensitive), error code and exact model
// scope. There is no appliance type: a brand + code match alone never
// establishes which appliance the user has.
export type KnowledgeApplianceContext = {
  brand: string;
  modelScope?: 'UNSPECIFIED' | 'TOP_LOAD' | 'FRONT_LOAD' | 'FRENCH_DOOR_BOTTOM_FREEZER';
};

export type ApprovedRepairSequence = {
  eligible: boolean;
  reason?: string;
  errorCodeId?: string;
  steps: RepairStepKnowledgeDto[];
  citation?: CitationDto;
};

function toCitation(source: {
  title: string;
  url: string | null;
  kind: string;
}): CitationDto {
  return {
    title: source.title,
    ...(source.url ? { url: source.url } : {}),
    sourceKind: source.kind as CitationDto['sourceKind'],
  };
}

// Extract bounded code-like tokens (FE, E1, NF1, dE, etc.). This is only used
// to decide what to look up; it never creates a diagnosis by itself.
export function extractCandidateCodes(texts: readonly string[]): string[] {
  const codes = new Set<string>();
  // Deliberately narrow: only code-shaped tokens (FE, dE, E1, NF1, F02, etc.).
  // Ordinary words are never promoted to error-code clues.
  const codePattern = /^(?:[A-Z]{1,4}\d{1,3}[A-Z]?|\d{1,3}[A-Z]{1,2}|[A-Z]{2,3})$/;
  const stopWords = new Set(['THE', 'AND', 'FOR', 'NOT', 'YES', 'DO', 'IS', 'IT', 'MY', 'OK', 'ON', 'IN', 'OF', 'TO']);
  for (const text of texts) {
    for (const match of text.toUpperCase().match(/\b[A-Z0-9]{2,6}\b/g) ?? []) {
      if (!stopWords.has(match) && codePattern.test(match)) codes.add(match);
      if (codes.size >= 8) break;
    }
    if (codes.size >= 8) break;
  }
  return [...codes];
}

export async function searchErrorCodes(
  context: KnowledgeApplianceContext,
  codes: readonly string[],
  includeUnreviewed: boolean,
): Promise<KnowledgeDto> {
  const uniqueCodes = [...new Set(codes.map((code) => code.trim().toUpperCase()).filter(Boolean))].slice(0, 8);
  if (uniqueCodes.length === 0) {
    return { unverified: false, errorCodes: [], repairSteps: [], note: 'No error-code clue was found.' };
  }

  const rows = await prisma.errorCode.findMany({
    where: {
      // Users type brands in any case ("Samsung"); seeded rows are stored
      // uppercase ("SAMSUNG"). Matching ignores case only, never spelling.
      brand: { equals: context.brand, mode: 'insensitive' },
      // Codes are normalized to uppercase above, while seeded codes such as
      // dC/UE may be stored mixed-case. Case-insensitive lookup keeps that
      // normalization consistent without changing approval or scope rules.
      code: { in: uniqueCodes, mode: 'insensitive' },
      reviewStatus: {
        in: includeUnreviewed ? [ReviewStatus.APPROVED, ReviewStatus.UNREVIEWED] : [ReviewStatus.APPROVED],
      },
    },
    include: { source: true },
    orderBy: [{ code: 'asc' }],
    take: 8,
  });

  const unverified = rows.some((row) => row.reviewStatus !== ReviewStatus.APPROVED);

  // The same brand + code can mean different things on different appliances
  // (e.g. a Samsung washer and a Samsung fridge). Base trust is unchanged:
  // APPROVED with an exact model-scope match. When a code has several
  // meanings, only an exact-scope match that leaves a single meaning can stay
  // trusted; every other candidate is explicitly untrusted and explained.
  const baseTrust = (row: (typeof rows)[number]): boolean =>
    row.reviewStatus === ReviewStatus.APPROVED &&
    Boolean(context.modelScope) &&
    row.modelScope === context.modelScope;
  const ambiguity = classifyAmbiguousCodes(rows, baseTrust);

  const errorCodes = rows.map((row) => {
    const exactScopeMatch = Boolean(context.modelScope) && row.modelScope === context.modelScope;
    const codeAmbiguity = ambiguity.get(normalizeCode(row.code));
    const trusted = baseTrust(row) && codeAmbiguity !== 'UNRESOLVED';
    let reason: string | undefined;
    if (row.modelScope === 'UNSPECIFIED') {
      reason = 'Applicability is unspecified; this code cannot be used as authoritative guidance.';
    } else if (!exactScopeMatch) {
      reason = 'The appliance configuration is not confirmed to match this code’s model scope.';
    } else if (!baseTrust(row)) {
      reason = 'This knowledge entry is unverified.';
    }
    if (codeAmbiguity && !trusted) {
      reason = reason ? `${AMBIGUOUS_CODE_REASON} ${reason}` : AMBIGUOUS_CODE_REASON;
    }

    return {
      id: row.id,
      code: row.code,
      meaning: row.meaning,
      modelScope: row.modelScope as KnowledgeDto['errorCodes'][number]['modelScope'],
      trusted,
      ...(reason ? { reason } : {}),
      source: toCitation(row.source),
    };
  });

  const notes = [
    ...(ambiguity.size > 0 ? [AMBIGUOUS_CODE_NOTE] : []),
    ...(unverified ? ['Development-only unverified knowledge is included and must not be treated as authoritative.'] : []),
  ];

  return {
    unverified,
    errorCodes,
    repairSteps: [],
    note: notes.length > 0 ? notes.join(' ') : undefined,
  };
}

const AMBIGUOUS_CODE_REASON =
  'This code means different things on different appliances from this brand; it is not confirmed to apply to this appliance.';
const AMBIGUOUS_CODE_NOTE =
  'Some codes mean different things on different appliances from this brand. Untrusted candidates are possibilities only: do not state their meaning or steps as fact; ask the user to confirm what kind of appliance it is or which meaning matches what they see.';

function normalizeCode(code: string): string {
  return code.trim().toUpperCase();
}

function normalizeMeaning(meaning: string): string {
  return meaning.trim().replace(/\s+/g, ' ').toLowerCase();
}

// Returns, for each code that has more than one distinct meaning:
// - 'RESOLVED' when exactly one meaning is backed by base-trusted rows (the
//   exact model scope singles out one appliance), so those rows stay trusted;
// - 'UNRESOLVED' when zero or several meanings are backed by trusted rows, so
//   every candidate for that code is untrusted.
function classifyAmbiguousCodes<T extends { code: string; meaning: string }>(
  rows: readonly T[],
  baseTrust: (row: T) => boolean,
): Map<string, 'RESOLVED' | 'UNRESOLVED'> {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const key = normalizeCode(row.code);
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  const result = new Map<string, 'RESOLVED' | 'UNRESOLVED'>();
  for (const [code, group] of groups) {
    const meanings = new Set(group.map((row) => normalizeMeaning(row.meaning)));
    if (meanings.size < 2) continue;
    const trustedMeanings = new Set(group.filter(baseTrust).map((row) => normalizeMeaning(row.meaning)));
    result.set(code, trustedMeanings.size === 1 ? 'RESOLVED' : 'UNRESOLVED');
  }
  return result;
}

export async function getApprovedRepairSequence(
  errorCodeId: string,
  context: KnowledgeApplianceContext,
  _includeUnreviewed: boolean,
): Promise<ApprovedRepairSequence> {
  const code = await prisma.errorCode.findUnique({
    where: { id: errorCodeId },
    include: {
      source: true,
      repairStepLinks: {
        orderBy: { position: 'asc' },
        include: { repairStep: { include: { source: true } } },
      },
    },
  });

  // Brand comparison ignores case only, matching searchErrorCodes. Callers
  // resolve errorCodeId through a single unambiguous trusted match first.
  if (!code || code.brand.trim().toUpperCase() !== context.brand.trim().toUpperCase()) {
    return { eligible: false, reason: 'The error code is not applicable to this appliance.', steps: [] };
  }

  if (code.reviewStatus !== ReviewStatus.APPROVED) {
    return { eligible: false, reason: 'The error code is not approved.', steps: [] };
  }

  if (!context.modelScope || context.modelScope === 'UNSPECIFIED' || code.modelScope !== context.modelScope) {
    return {
      eligible: false,
      reason: 'The exact appliance model scope must be confirmed before repair guidance can be used.',
      steps: [],
    };
  }

  if (code.repairStepLinks.length === 0) {
    return { eligible: false, reason: 'No approved repair sequence is available.', steps: [] };
  }

  if (code.repairStepLinks.some((link) => link.reviewStatus !== ReviewStatus.APPROVED)) {
    return { eligible: false, reason: 'At least one repair-step link is not approved.', steps: [] };
  }

  if (
    code.repairStepLinks.some(
      (link) =>
        link.repairStep.reviewStatus !== ReviewStatus.APPROVED ||
        link.repairStep.safetyClass !== SafetyClass.USER_SAFE,
    )
  ) {
    return {
      eligible: false,
      reason: 'At least one repair step is unreviewed or technician-only; no DIY sequence can be returned.',
      steps: [],
    };
  }

  const steps = code.repairStepLinks.map((link, index) => ({
    position: link.position || index + 1,
    instruction: link.repairStep.instruction,
    source: toCitation(link.repairStep.source),
  }));

  return { eligible: true, errorCodeId: code.id, steps, citation: toCitation(code.source) };
}

export function collectKnowledgeCitations(knowledge: KnowledgeDto): CitationDto[] {
  const citations: CitationDto[] = [];
  for (const code of knowledge.errorCodes) citations.push(code.source);
  for (const step of knowledge.repairSteps) citations.push(step.source);
  const seen = new Set<string>();
  return citations.filter((citation) => {
    const key = `${citation.title}|${citation.url ?? ''}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
