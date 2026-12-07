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
  String.raw`\b(?:${ARTICLE}|${FRESH}|me|buy|order|purchase|source|for)\s+((?:(?!(?:${ARTICLE}|${FRESH}|me|for|my|your|this|that)\b)[\w-]+\s+){0,3}?${NOUN})\b`,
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

// Parts results carry no price, so any amount in model wording is unsourced.
export function claimsPrice(sentence: string): boolean {
  return /[$£€]\s?\d|\b\d+(?:\.\d+)?\s?(?:usd|dollars|pounds|euros)\b/i.test(sentence);
}

export function claimsCompatibility(sentence: string): boolean {
  return /\b(?:(?:is|are)\s+(?:fully\s+|directly\s+)?compatible|will (?:definitely )?fit|fits (?:your|this) (?:exact )?(?:model|fridge|appliance|refrigerator|washer|dryer|dishwasher|oven|unit|machine))\b/i.test(
    sentence,
  );
}
