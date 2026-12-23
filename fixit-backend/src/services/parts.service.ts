import { env } from '../config/env.js';
import { PARTS_DISABLED_NOTE } from './ai/parts-intent.js';
import { createChatCompletion } from './groq.service.js';
import {
  compatibilitySchema,
  type PartCandidateDto,
  type PartsDto,
} from '../validators/ai.validator.js';
import { logPartsSearch } from '../utils/aiDiagnostics.js';
import { inspectBrowserResults } from '../utils/groqBrowserResponse.js';
import { containsExactToken } from '../utils/textMatching.js';
import {
  canonicalUrlKey,
  matchAllowedDomain,
  parseAllowedDomains,
  parseHttpsUrl,
} from '../utils/trustedSource.js';

// The model reads this note, so it says what an empty result can and cannot show.
export const PARTS_NO_SOURCES_NOTE =
  'This was a web search, not a parts database. No result passed validation. That does not show that the part is unavailable or incompatible; compatibility remains unknown.';

export type PartsQuery = {
  brand: string;
  modelNumber: string;
  // Only the identity resolver may set this. Its presence proves the model is
  // backed by a fresh registered appliance or versioned USER_MESSAGE evidence.
  modelSource: 'APPLIANCE' | 'USER_MESSAGE';
  component: string;
  partNumber?: string;
};

// Sources whose fit statements may be labelled VERIFIED. It never decides
// whether a listing is searched for or shown.
function verifiedDomainList(): string[] {
  return parseAllowedDomains(env.PARTS_ALLOWED_DOMAINS);
}

export function isValidPartsUrl(value: string): boolean {
  return parseHttpsUrl(value) !== null;
}

function componentTokens(component: string): string[] {
  return component
    .split(/[^A-Za-z0-9]+/)
    .filter((token) => token.length >= 3);
}

// Statements only: the imperative "replace" and "fit" of maintenance advice
// ("Replace if torn") say nothing about which model a part belongs to.
const COMPATIBILITY_CUE =
  /\b(fits|fit for|will fit|(?:guaranteed|designed|made) to fit|compatible with|for model|designed for|replaces|used (?:in|on)|applies to|suitable for)\b/i;
// A question or an instruction to go and check is not a statement of fit.
const NOT_A_STATEMENT = /\?\s*$|\b(?:check|verify|confirm|ensure|make sure|see if|find out|if|whether)\b/i;
const NEGATED_COMPATIBILITY =
  /\b(not|does not|doesn't|will not|won't|never)\b[\s\S]{0,60}\b(fit|fits|compatible|compatibility|suitable)\b/i;

export function buildPartsQuery(query: PartsQuery): string {
  return [
    query.brand,
    query.modelNumber,
    query.component,
    'replacement part',
    query.partNumber ? `part ${query.partNumber}` : undefined,
  ]
    .filter(Boolean)
    .join(' ')
    .slice(0, 500);
}

// Evidence counts together only inside one line or sentence. A page can name the
// model, the part and "fits" in places that have nothing to do with each other.
function statements(text: string): string[] {
  return text.split(/\r?\n|(?<=[.!?;])\s+/);
}

// The few words sellers commonly swap in appliance part names.
const EQUIVALENT_WORDS = [
  ['fan', 'blower'],
  ['indoor', 'evaporator', 'idu'],
  ['outdoor', 'condenser', 'odu'],
];
// Words in a requested name that do not change which part it is.
const FILLER_WORDS = new Set(['assembly', 'genuine', 'oem', 'original', 'new', 'spare', 'replacement', 'part', 'parts']);

// For deciding what to show: also accepts a plural or a common alternative word.
function mentionsWord(text: string, word: string): boolean {
  const lower = word.toLowerCase();
  const alternatives = EQUIVALENT_WORDS.find((group) => group.includes(lower)) ?? [lower];
  return alternatives.some((item) =>
    [item, `${item}s`, `${item}es`].some((form) => containsExactToken(text, form)),
  );
}

// The exact part number, or every word of the part's name. Matching only some of
// the words ("outdoor fan motor" for "indoor fan motor") is a different part.
function namesPart(text: string, query: PartsQuery): boolean {
  if (query.partNumber && containsExactToken(text, query.partNumber)) return true;
  const tokens = componentTokens(query.component);
  return tokens.length > 0 && tokens.every((token) => containsExactToken(text, token));
}

// The looser test for what to show: alternative words and plurals count, filler
// words are not required, and the words must share one line or sentence.
function listsPart(text: string, query: PartsQuery): boolean {
  if (query.partNumber && containsExactToken(text, query.partNumber)) return true;
  const words = componentTokens(query.component).filter((word) => !FILLER_WORDS.has(word.toLowerCase()));
  return words.length > 0 && statements(text).some((line) => words.every((word) => mentionsWord(line, word)));
}

// A title for the other unit's part ("Outdoor fan motor" for an indoor one),
// whatever the rest of the page mentions.
function titledForOtherUnit(title: string, component: string): boolean {
  return [
    ['indoor', 'outdoor'],
    ['outdoor', 'indoor'],
  ].some(
    ([wanted, other]) =>
      mentionsWord(component, wanted!) && !mentionsWord(title, wanted!) && mentionsWord(title, other!),
  );
}

export function classifyCompatibility(input: {
  query: PartsQuery;
  sourceText: string;
  trustedSource: boolean;
}): PartCandidateDto['compatibility'] {
  const exactModel = containsExactToken(input.sourceText, input.query.modelNumber);
  const partEvidence = listsPart(input.sourceText, input.query);

  // An explicit statement of non-compatibility must never become a match.
  if (NEGATED_COMPATIBILITY.test(input.sourceText)) return 'UNKNOWN';

  const statesFit = statements(input.sourceText).some(
    (statement) =>
      containsExactToken(statement, input.query.modelNumber) &&
      namesPart(statement, input.query) &&
      COMPATIBILITY_CUE.test(statement) &&
      !NOT_A_STATEMENT.test(statement),
  );
  if (input.query.modelSource && input.trustedSource && statesFit) return 'VERIFIED';
  if (exactModel || partEvidence) return 'POSSIBLE_MATCH';
  return 'UNKNOWN';
}

function compatibilityReason(compatibility: PartCandidateDto['compatibility']): string {
  if (compatibility === 'VERIFIED') {
    return 'Allowlisted source explicitly confirms the exact model and relevant replacement part.';
  }
  if (compatibility === 'POSSIBLE_MATCH') {
    return 'Appears relevant, but it is not confirmed to fit your model. Ask a technician or the parts seller to verify it against the exact model number.';
  }
  return 'Compatibility is unknown. Ask a technician or the parts seller to verify it against the exact model number.';
}

function sourceNameFromUrl(url: string): string {
  return new URL(url).hostname.replace(/^www\./, '').slice(0, 200);
}

function truncate(value: string, max: number): string {
  return value.length <= max ? value : `${value.slice(0, max - 3)}...`;
}

export async function searchReplacementParts(query: PartsQuery): Promise<PartsDto> {
  if (env.PARTS_PROVIDER !== 'groq_browser') {
    return { note: PARTS_DISABLED_NOTE, candidates: [] };
  }

  if (!query.brand || !query.modelNumber || !query.component) {
    return {
      note: 'Exact brand, model number and component are required before parts discovery.',
      candidates: [],
    };
  }

  // A model without trusted provenance must never reach a model-specific
  // provider call or become the basis of a VERIFIED compatibility claim.
  if (query.modelSource !== 'APPLIANCE' && query.modelSource !== 'USER_MESSAGE') {
    return {
      note: 'A trusted appliance model is required before model-specific parts discovery.',
      candidates: [],
    };
  }

  const timeoutMs = env.PARTS_TIMEOUT_MS;
  const startedAt = performance.now();
  const completion = await createChatCompletion({
    model: env.GROQ_MODEL,
    messages: [
      {
        role: 'system',
        content:
          'Use browser search only. Return factual replacement-part sources; do not invent products, prices, availability, part numbers, URLs or compatibility.',
      },
      { role: 'user', content: buildPartsQuery(query) },
    ],
    tools: [{ type: 'browser_search' }],
    tool_choice: 'required',
    temperature: 0.2,
    max_completion_tokens: 900,
    reasoning_effort: 'low',
  }, undefined, {
    // One attempt, so the lookup cannot outlast its timeout. This gives up the
    // retry of a transient 5xx.
    timeoutMs,
    maxRetries: 0,
    // Provider error bodies can quote the query: brand, model and part.
    omitProviderText: true,
  });
  const elapsedMs = Math.round(performance.now() - startedAt);

  // One entry per URL. A page often arrives as a search result with no text and
  // again as an opened page with it, so the richer text is kept. The search
  // result's title is kept because an opened page's title only names the viewer.
  const pages = new Map<
    string,
    { url: string; hostname: string; title: string; fromSearch: boolean; content: string }
  >();
  const { results: rawResults, toolsExecuted, parseFailures } = inspectBrowserResults(completion);
  const urlRejected: string[] = [];
  for (const raw of rawResults) {
    const validated = parseHttpsUrl(raw.url);
    if (!validated) {
      urlRejected.push(raw.url);
      continue;
    }
    const key = canonicalUrlKey(validated.url);
    const fromSearch = raw.kind === 'SEARCH_RESULT';
    const content = raw.content ?? '';
    const page = pages.get(key);
    if (!page) {
      pages.set(key, { url: validated.url, hostname: validated.hostname, title: raw.title, fromSearch, content });
      continue;
    }
    if (content.length > page.content.length) page.content = content;
    if (fromSearch && !page.fromSearch) Object.assign(page, { title: raw.title, fromSearch });
  }

  const verifiedDomains = verifiedDomainList();
  const candidates: PartCandidateDto[] = [];
  const relevanceRejectedHosts: string[] = [];
  let capped = false;
  for (const page of pages.values()) {
    if (candidates.length >= env.PARTS_MAX_RESULTS) {
      capped = true;
      break;
    }

    const title = truncate(page.title, 200);
    const { content } = page;
    const sourceText = `${title}\n${content}`;
    const exactPartNumber = Boolean(
      query.partNumber && containsExactToken(sourceText, query.partNumber),
    );
    // Only a page that names the part is shown. The appliance model alone does
    // not make an unrelated part relevant. An exact part number always counts.
    if (!listsPart(sourceText, query) || (!exactPartNumber && titledForOtherUnit(title, query.component))) {
      relevanceRejectedHosts.push(page.hostname);
      continue;
    }

    const compatibility = compatibilitySchema.parse(
      classifyCompatibility({
        query,
        sourceText,
        trustedSource: matchAllowedDomain(page.hostname, verifiedDomains) !== null,
      }),
    );
    candidates.push({
      partName: title,
      sourceName: sourceNameFromUrl(page.url),
      url: page.url,
      compatibility,
      reason: compatibilityReason(compatibility),
      ...(exactPartNumber && query.partNumber ? { partNumber: query.partNumber } : {}),
    });
  }

  logPartsSearch({
    elapsedMs,
    timeoutMs,
    // A search that timed out throws above and is logged by groq.service.
    timedOut: false,
    toolsExecuted,
    parseFailures,
    rawResults: rawResults.length,
    urlSurvivors: pages.size,
    relevanceSurvivors: candidates.length,
    capped,
    urlRejectedUrls: urlRejected,
    relevanceRejectedHosts,
  });

  return {
    note:
      candidates.length === 0
        ? PARTS_NO_SOURCES_NOTE
        : 'Compatibility was classified from source evidence by the backend; verify with the seller before purchase.',
    modelNumberUsed: query.modelNumber,
    candidates,
  };
}
