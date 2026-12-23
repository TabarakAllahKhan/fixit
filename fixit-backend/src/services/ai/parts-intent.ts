/*
Deterministic parts-request detection. Pure functions over the USER's own
words: whether a lookup runs must not depend on the model choosing the tool.
Detection only starts a lookup; every safety gate, the restricted-component
block and the trusted-model rule still apply to it.
*/

// Written by parts.service when the provider is switched off. The orchestrator
// compares against it so "disabled" is never reported as a completed search.
export const PARTS_DISABLED_NOTE = 'Parts search is disabled by configuration.';

// Written by parts.service on a listing whose evidence never names the requested
// part, such as a model's parts catalogue. The orchestrator compares against it
// so that such a listing is never announced as the part.
export const PARTS_COMPONENT_UNVERIFIED_REASON =
  'Related parts page. It was not verified that it lists the requested part.';

export type PartsRequest =
  | { kind: 'NONE' }
  | { kind: 'CANCEL' }
  // `clause` is the part of the message that asked. `component` is the name
  // the user gave, when they named one.
  | { kind: 'REQUEST'; clause: string; component?: string };

const NOUN = String.raw`(?:heaters?|motors?|fans?|pumps?|valves?|sensors?|thermistors?|thermostats?|fuses?|boards?|elements?|gaskets?|seals?|filters?|belts?|switch(?:es)?|compressors?|magnetrons?|capacitors?|ignit(?:er|or)s?|thermocouples?|timers?|relays?|hoses?|bearings?|latch(?:es)?|locks?|interlocks?|transformers?|diodes?|cut-?offs?|bimetals?|solenoids?|actuators?|dampers?|trays?|shel(?:f|ves)|knobs?|handles?|hinges?|bulbs?|lamps?|rollers?|pulleys?|impellers?|dispensers?)`;
const PARTS = String.raw`(?:parts?(?!\s+of\b)|spares?)`;
const ARTICLE = String.raw`(?:a|an|the|some|another|any)`;
const FRESH = String.raw`(?:replacement|spare|new)`;
// "a replacement defrost heater", "new parts", "parts".
const WANTED = String.raw`(?:${FRESH}\s+(?:[\w-]+\s+){0,3}?(?:${NOUN}|${PARTS})|${PARTS})`;
// Words between the verb and the object. "show me how to clean the filter" is
// not a request for a part.
const GAP = String.raw`(?:\s+(?!(?:how|why|where|whether|if|what|when|out)\b)[\w'/-]+){0,5}?`;
const ASK = String.raw`(?:^|\b(?:please|kindly|can you|could you|will you|would you|help me|i (?:want|need|would like)(?: you)? to|i'd like(?: you)? to|let's|just|and|then|now|actually)\s+)`;
const ASK_TO_BUY = String.raw`(?:${ASK}|\b(?:where (?:can|do|could|should) i|how (?:can|do) i|can i|should i|looking to)\s+)`;

const REQUEST_PATTERNS: readonly RegExp[] = [
  new RegExp(String.raw`${ASK}(?:find|search(?: for| online for)?|look(?: up| for)|show|list|get|send)(?: me)?${GAP}\s+${WANTED}\b`, 'i'),
  new RegExp(String.raw`${ASK}(?:(?:find|get|source) me|search(?: online)? for)\s+${ARTICLE}(?:\s+[\w-]+){0,3}?\s+${NOUN}\b`, 'i'),
  new RegExp(String.raw`${ASK_TO_BUY}(?:buy|order|purchase|source)${GAP}\s+(?:${PARTS}|${NOUN})\b`, 'i'),
  new RegExp(String.raw`\bwhere (?:can|do|could|should) i (?:get|find)${GAP}\s+${WANTED}\b`, 'i'),
  // Reported speech and doubt ("I was told I need part 279838") are not requests.
  new RegExp(String.raw`(?<!\b(?:do|will|would|might|if|told|said|says|think|thought)\s)(?:\bi (?:need|want)|\bi'd like|\bi would like|\blooking for|\bi'm after|^need)(?:\s+${ARTICLE})?\s+${WANTED}\b`, 'i'),
  new RegExp(String.raw`^(?:any\s+|some\s+)?(?:${FRESH}\s+)?parts?\s+please$`, 'i'),
  new RegExp(String.raw`\b(?:which|what)\s+(?:${FRESH}\s+)?parts?\s+(?:do|should|would|will|must)\s+i\s+(?:need|buy|order|get|replace)\b`, 'i'),
  // The retry a failed search invites.
  /^(?:please\s+|can you\s+)?(?:search again|(?:retry|try) (?:the )?(?:parts? )?search(?: again)?)(?:\s+please)?$/i,
];

const CANCEL_PATTERNS: readonly RegExp[] = [
  new RegExp(String.raw`\b(?:never ?mind|forget(?: about)?|cancel|skip|drop|stop (?:looking|searching)(?: for)?)\b.{0,30}?\b(?:${PARTS}|parts search|order)\b`, 'i'),
  new RegExp(
    String.raw`\b(?:don't|do not|no longer|not going to|won't)\s+(?:(?:want|need|wish)(?:\s+to)?\s+)?(?:(?:find|search(?: for)?|look(?: for| up)?|order|buy|purchase|get|show)\s+)?(?:me\s+)?(?:(?:a|an|the|any|those|these|that|${FRESH})\s+){0,3}(?:${PARTS}|${NOUN})\b`,
    'i',
  ),
  new RegExp(String.raw`\bno need (?:for|to (?:find|order|buy))\b.{0,30}?\b(?:${PARTS}|${NOUN})\b`, 'i'),
  /^(?:never ?mind|cancel that|forget it)$/i,
];

// The user's own name for the part, e.g. "defrost thermal fuse".
const NAMED_COMPONENT = new RegExp(
  String.raw`\b(?:${ARTICLE}|${FRESH}|me|buy|order|purchase|source|for)\s+((?:(?!(?:${ARTICLE}|${FRESH}|me|for|my|your|this|that)\b)[\w-]+\s+){0,3}?${NOUN})\b(?!\s+${NOUN}\b)`,
  'i',
);

// A whole message that only names a part ("the evaporator fan motor"), as the
// answer to "which part?". A remark about a part is not one.
const NOT_MODIFIER = String.raw`(?:the|a|an|my|your|this|that|is|it|and|or|not|no|clean(?:ed)?|check(?:ed)?|replaced?|fixed|changed|tried|removed?|found|same)`;
const PART_REPLY = new RegExp(
  String.raw`^(?:(?:it's|it is|i think|maybe|probably|just|please|the|a|an|${FRESH})\s+)*((?:(?!${NOT_MODIFIER}\b)[\w-]+\s+){0,3}?${NOUN})(?:\s+please)?[.!]*$`,
  'i',
);

export function namedPartReply(userContent: string): string | undefined {
  const text = userContent.replace(/[‘’ʼ]/g, "'").replace(/\s+/g, ' ').trim();
  return PART_REPLY.exec(text)?.[1]?.slice(0, 120);
}

// Wording that asks about doing work, not only about getting a part.
const WORK_WORDING =
  /\bhow\s+(?:do|to)\b|\b(?:yourself|myself|diy|put|hook(?:ed|ing)? up|replac(?:e|es|ed|ing)|install(?:s|ed|ing)?|fit(?:s|ted|ting)?|wir(?:e|es|ed)|test(?:s|ed|ing)?|bypass(?:es|ed|ing)?|open(?:s|ed|ing)?|remov(?:e|es|ed|ing)|disconnect\w*|connect(?:s|ed|ing)?|jump(?:s|ed|ing)?|jumper\w*|recharg\w*|charg(?:e|es|ed|ing)|refill\w*|check(?:s|ed|ing)?|swap(?:s|ped|ping)?|chang(?:e|es|ed|ing)|solder\w*|splic\w*|cut(?:s|ting)?|short(?:s|ed|ing)?|bridg\w*|discharg\w*|unscrew\w*|unhook\w*|unplug\w*|detach\w*|attach\w*|loosen\w*|tighten\w*|disassembl\w*|dismantl\w*|repair(?:s|ed|ing)?|fix(?:es|ed|ing)?|measur\w*)\b/i;

export function mentionsRepairWork(userContent: string): boolean {
  return WORK_WORDING.test(userContent);
}

// Commas and "but" separate "find parts" from unrelated remarks such as
// "the compressor runs fine", which must not be read as the requested part.
export function partsClauses(text: string): string[] {
  return text
    .replace(/[‘’ʼ]/g, "'")
    .split(/[.!?;,\n]+|\bbut\b|\bbecause\b/i)
    .map((clause) => clause.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

// The last clause that either asks or cancels decides.
export function detectPartsRequest(userContent: string): PartsRequest {
  let result: PartsRequest = { kind: 'NONE' };
  for (const clause of partsClauses(userContent)) {
    if (CANCEL_PATTERNS.some((pattern) => pattern.test(clause))) {
      result = { kind: 'CANCEL' };
      continue;
    }
    if (!REQUEST_PATTERNS.some((pattern) => pattern.test(clause))) continue;
    const component = NAMED_COMPONENT.exec(clause)?.[1];
    // A later generic clause ("find parts") keeps an earlier named component.
    const named: string | undefined = component ?? (result.kind === 'REQUEST' ? result.component : undefined);
    result = {
      kind: 'REQUEST',
      clause: result.kind === 'REQUEST' ? `${result.clause}; ${clause}` : clause,
      ...(named ? { component: named.slice(0, 120) } : {}),
    };
  }
  return result;
}

// ---- Claims in model wording -----------------------------------------------

const PART_WORDS = /\b(?:parts?|spares?|listings?|sellers?|suppliers?|retailers?|replacements?)\b/i;
const SEARCH_CLAIMS: readonly RegExp[] = [
  /\b(?:i|we)(?:'ve|'m|'ll| have| am| was| will| just)?(?:\s+(?:already|also|now|just|be))?\s+(?:searched|searching|search|looked|looking|look|browsed|browsing|checked|checking)\b[^.!?]{0,60}\b(?:for|online|listings?|sellers?|suppliers?|retailers?|catalog(?:ue)?s?)\b/i,
  /\blet me (?:search|look)\b[^.!?]{0,40}\b(?:for|online)\b/i,
  /\bsearch(?:es)? (?:results?|returned|found|shows?|showed)\b/i,
];
const RESULT_CLAIMS: readonly RegExp[] = [
  /\b(?:i|we)(?:'ve| have)?(?:\s+(?:also|now|just))?\s+(?:found|located|pulled up|attached|listed|included)\b[^.!?]{0,60}\b(?:parts?|listings?|options?|sellers?|results?)\b/i,
  /\bhere (?:are|is)\b[^.!?]{0,60}\b(?:parts?|listings?|links?)\b/i,
  /\b(?:parts?|listings?|links?|options?)\s+(?:are\s+)?(?:listed\s+|shown\s+)?below\b/i,
];

export function claimsPartsSearch(sentence: string): boolean {
  const text = sentence.replace(/[‘’ʼ]/g, "'");
  return PART_WORDS.test(text) && SEARCH_CLAIMS.some((pattern) => pattern.test(text));
}

export function claimsPartsResults(sentence: string): boolean {
  const text = sentence.replace(/[‘’ʼ]/g, "'");
  return RESULT_CLAIMS.some((pattern) => pattern.test(text));
}

// "I found the fan motor": a find claim that names the part without using any of
// the listing words above.
export function claimsFoundComponent(sentence: string, component: string): boolean {
  const noun = component.trim().split(/\s+/).pop()?.replace(/[^A-Za-z0-9]/g, '');
  if (!noun) return false;
  const text = sentence.replace(/[‘’ʼ]/g, "'");
  return (
    /\b(?:i|we)(?:'ve| have)?(?:\s+(?:also|now|just))?\s+(?:found|located)\b/i.test(text) &&
    new RegExp(String.raw`\b${noun}s?\b`, 'i').test(text)
  );
}

// What an empty web search cannot show: that a database was consulted, or that
// the part does not exist, is not sold or does not fit. Advice and hedged
// sentences ("do not order a part until ...", "this does not mean ...") stay.
const ABSENCE_HEDGE =
  /\b(?:if|whether|unless|until|before|should|must|may|might|(?:does(?:n't| not)|do(?:n't| not))(?: necessarily)? (?:mean|prove|show))\b/i;

export function claimsPartsAbsence(sentence: string, component: string): boolean {
  const noun = component.trim().split(/\s+/).pop()?.replace(/[^A-Za-z0-9]/g, '');
  const item = String.raw`(?:parts?(?!\s+numbers?)|spares?|listings?|replacements?|sellers?|suppliers?${noun ? `|${noun}s?` : ''})`;
  // Words between, without crossing into another clause or a "that is" clause.
  const gap = String.raw`(?:(?!\b(?:that|which)\b)[^.!?,;]){0,60}?`;
  const negated = String.raw`(?:\b(?:is|are|was|were)(?:n't|\s+not|\s+no\s+longer)|'(?:s|re)\s+(?:not|no\s+longer))`;
  // "not made of metal" describes the part; it says nothing about supply.
  const supplied = String.raw`(?:available|compatible|sold|stocked|(?:made|manufactured)(?!\s+(?:of|from|to)\b))`;
  const missing = String.raw`(?:${negated}\s+(?:[\w-]+\s+){0,2}?${supplied}|(?:(?:does|do)(?:n't|\s+not)|no\s+longer)\s+exists?)`;
  const gone = String.raw`(?:unavailable|incompatible|discontinued)`;
  const patterns = [
    String.raw`\bdatabase\b`,
    String.raw`\bno\s+(?:[\w-]+\s+){0,4}?${item}\b${gap}\b(?:found|available|exists?|located|listed|returned|compatible)\b`,
    String.raw`\bthere\s+(?:is|are|was|were)\s+no\s+(?:[\w-]+\s+){0,4}?${item}\b`,
    String.raw`(?:\b(?:not|unable to|failed to)|n't)\s+(?:been able to\s+)?(?:find|locate)\b${gap}\b${item}\b`,
    String.raw`\b${item}\b${gap}(?:${missing}|\b${gone})\b`,
    // Adjacent, so that "the cause of the motor noise was not found" stays.
    String.raw`\b${item}\s+(?:(?:was|were)(?:n't|\s+not)|(?:could(?:n't|\s+not)|can(?:not|'t))\s+be)\s+(?:found|located)\b`,
    // "it" or "that one" standing for the part.
    String.raw`\b(?:it|they|(?:this|that) one)\s*(?:${missing}|(?:\b(?:is|are|was|were|has been|have been)|'(?:s|re))\s+(?:[\w-]+\s+)?${gone})\b`,
  ].map((pattern) => new RegExp(pattern, 'i'));
  // Hedges count per clause, so "none were found, so you should ..." is still a claim.
  // A clause that opens with "when" or "once" states a condition, not a finding.
  return sentence
    .replace(/[‘’ʼ]/g, "'")
    .split(CLAUSE_BREAK)
    .some(
      (clause) =>
        !ABSENCE_HEDGE.test(clause) &&
        !/^\s*(?:when|once|in case)\b/i.test(clause) &&
        patterns.some((pattern) => pattern.test(clause)),
    );
}

// Where a claim can be cut away from advice that shares its sentence. "and"
// splits only before an instruction or a new subject with a modal, so that
// "parts and accessories" stays whole.
const CLAUSE_BREAK =
  /([,;]|\s[-–—]\s|—|\bbut\b|\bbecause\b|\bsince\b|\bso\b(?!\s+far)|\band\b(?=\s+(?:(?:please\s+)?(?:unplug|disconnect|switch|turn|stop|keep|do not|don't)\b|(?:you|it|(?:a|an|the|your)(?:\s+[\w-]+){1,3}?)\s+(?:should|must|may|might|needs?|will need)\b)))/i;
// Safety wording, or a referral. Merely mentioning a technician is neither.
const SAFETY_ADVICE =
  /\b(?:unplug\w*|disconnect\w*|(?:switch|turn|power)\w*\b[^,.;]{0,30}?\boff|(?:keep|leave)\s+(?:it|the|your)|avoid|stop|do not|don't|never|(?:ask|call|contact|consult|have|get|book|arrange)\b[^,.;]{0,30}?\b(?:technician|professional|electrician)|(?:technician|professional|electrician)\b[^,.;]{0,30}?\b(?:should|must|needs?|can|will))\b/i;
// A lead-in that conditions or softens the advice after it.
const ADVICE_LEAD_IN =
  /\b(?:if|when|unless|until|before|after|once|while|should|may|might|could|can|maybe|perhaps|possibly|consider|precaution|safety)\b/i;

// Removes an absence claim from one sentence. What follows is kept from the
// first safety or referral advice on, with any condition or hedge before it.
// Without such advice the whole sentence goes. Advice that cannot be cut apart
// from the claim keeps the sentence as written: losing it would be worse.
export function withoutPartsAbsence(sentence: string, component: string): string {
  if (!claimsPartsAbsence(sentence, component)) return sentence;
  // Clauses sit at even indexes, the breaks that follow them at odd ones.
  const pieces = sentence.split(CLAUSE_BREAK);
  let rest = '';
  let advised = false;
  for (let index = 0; index < pieces.length; index += 2) {
    const clause = pieces[index]!;
    const safety = SAFETY_ADVICE.test(clause.replace(/[‘’ʼ]/g, "'"));
    if (claimsPartsAbsence(clause, component)) {
      if (safety) return sentence;
      continue;
    }
    advised ||= safety;
    if (advised || ADVICE_LEAD_IN.test(clause)) rest += clause + (pieces[index + 1] ?? '');
  }
  if (!advised) return '';
  const advice = rest
    .replace(/^(?:[\s,;.!?–—-]|\b(?:so|and|but|because|since|however|therefore|unfortunately)\b)+/i, '')
    .replace(/(?:[\s,;.!?–—-]|\b(?:so|and|but|because|since)\b)+$/i, '');
  // A question stays a question.
  return `${advice.charAt(0).toUpperCase()}${advice.slice(1)}${/\?\s*$/.test(sentence) ? '?' : '.'}`;
}

// Parts results carry no price, so any amount in model wording is unsourced.
export function claimsPrice(sentence: string): boolean {
  return /[$£€]\s?\d|\b\d+(?:\.\d+)?\s?(?:usd|dollars|pounds|euros)\b/i.test(sentence);
}

export function claimsCompatibility(sentence: string): boolean {
  return /\b(?:(?:is|are)\s+(?:fully\s+|directly\s+)?compatible|will (?:definitely )?fit|fits (?:your|this) (?:exact )?(?:model|fridge|appliance|refrigerator|washer|dryer|dishwasher|oven|unit|machine))\b/i.test(
    sentence,
  );
}
