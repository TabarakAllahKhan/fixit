/*
Where the user asked for parts to be sold. Pure functions. A country only
steers the search query and the order of listings: it never hides a listing,
and nothing here confirms where a seller is or whether they deliver.
*/

type Country = { code: string; name: string; names: string; currency?: string };

// `names` holds the spellings and demonyms, as regex alternatives.
const COUNTRIES: readonly Country[] = [
  { code: 'PK', name: 'Pakistan', names: 'pakistani|pakistan', currency: 'PKR' },
  { code: 'IN', name: 'India', names: 'indian|india', currency: 'INR' },
  { code: 'BD', name: 'Bangladesh', names: 'bangladeshi|bangladesh', currency: 'BDT' },
  { code: 'LK', name: 'Sri Lanka', names: 'sri lankan|sri lanka', currency: 'LKR' },
  { code: 'NP', name: 'Nepal', names: 'nepali|nepalese|nepal', currency: 'NPR' },
  { code: 'AE', name: 'the United Arab Emirates', names: 'united arab emirates|emirati|uae|dubai', currency: 'AED' },
  { code: 'SA', name: 'Saudi Arabia', names: 'saudi arabian|saudi arabia|saudi|ksa', currency: 'SAR' },
  { code: 'QA', name: 'Qatar', names: 'qatari|qatar', currency: 'QAR' },
  { code: 'TR', name: 'Turkey', names: 'turkish|turkey|türkiye' },
  { code: 'GB', name: 'the United Kingdom', names: 'united kingdom|british|britain|england|uk', currency: 'GBP' },
  { code: 'US', name: 'the United States', names: 'united states|american|america|usa' },
  { code: 'CA', name: 'Canada', names: 'canadian|canada', currency: 'CAD' },
  { code: 'AU', name: 'Australia', names: 'australian|australia', currency: 'AUD' },
  { code: 'NZ', name: 'New Zealand', names: 'new zealand', currency: 'NZD' },
  { code: 'DE', name: 'Germany', names: 'german|germany' },
  { code: 'FR', name: 'France', names: 'french|france' },
  { code: 'MY', name: 'Malaysia', names: 'malaysian|malaysia', currency: 'MYR' },
  { code: 'SG', name: 'Singapore', names: 'singaporean|singapore', currency: 'SGD' },
  { code: 'ZA', name: 'South Africa', names: 'south african|south africa', currency: 'ZAR' },
  { code: 'NG', name: 'Nigeria', names: 'nigerian|nigeria', currency: 'NGN' },
  { code: 'KE', name: 'Kenya', names: 'kenyan|kenya', currency: 'KES' },
  { code: 'EG', name: 'Egypt', names: 'egyptian|egypt', currency: 'EGP' },
  { code: 'CN', name: 'China', names: 'chinese|china' },
];

const SELLER = String.raw`(?:web\s?sites?|sites?|sellers?|suppliers?|shops?|stores?|retailers?|dealers?|vendors?|markets?|listings?)`;
// Where something was made or once bought says nothing about where to search now.
const NOT_ORIGIN = String.raw`(?<!\b(?:made|manufactured|assembled|bought|purchased|imported|not|except|outside)\b[^,.;!?]{0,25})`;

// Words that may sit between the country and what is asked for.
const QUALIFIER = String.raw`(?:(?:based|local|online|e-?commerce|shopping|spare|replacement)\s+){0,2}`;
const WANTED = String.raw`(?:${SELLER}|parts?|results?|prices?)`;

function countryPatterns(names: string): RegExp[] {
  return [
    new RegExp(String.raw`${NOT_ORIGIN}\b(?:${names})(?:'s)?\s+${QUALIFIER}${WANTED}\b`, 'i'),
    new RegExp(String.raw`${NOT_ORIGIN}\b${WANTED}\s+(?:of|for)\s+(?:the\s+)?(?:${names})\b`, 'i'),
    new RegExp(String.raw`${NOT_ORIGIN}\b(?:in|from|within|inside)\s+(?:the\s+)?(?:${names})\b`, 'i'),
    new RegExp(String.raw`\b(?:deliver\w*|ship\w*)\s+(?:to|in|within)\s+(?:the\s+)?(?:${names})\b`, 'i'),
  ];
}

const ANY_COUNTRY =
  /\b(?:any country|worldwide|anywhere|search internationally|international (?:web ?sites?|sites?|sellers?|listings?|results?|stores?) (?:are )?(?:fine|ok(?:ay)?|too|as well))\b/i;

const normalize = (text: string): string => text.replace(/[‘’ʼ]/g, "'").replace(/\s+/g, ' ');

// A country code, 'ANY' when the user lifts the preference, or nothing said.
export function detectRequestedCountry(text: string): string | undefined {
  const clean = normalize(text);
  const found = COUNTRIES.find((country) => countryPatterns(country.names).some((pattern) => pattern.test(clean)));
  if (found) return found.code;
  return ANY_COUNTRY.test(clean) ? 'ANY' : undefined;
}

export function countryName(code: string | undefined): string | undefined {
  return COUNTRIES.find((country) => country.code === code)?.name;
}

const SEARCH_ASK =
  /(?:^|\b(?:please|kindly|can you|could you|will you|would you|just|and|then|now|actually|instead)\s+)(?:search|find|look|show|check|try|get|list|use)\b|\bi (?:asked|want(?:ed)?|need(?:ed)?|said|meant)\b|\bonly\b/i;
const NOT_A_SEARCH =
  /\b(?:don't|do not|no need|stop|technician|electrician|repair|service|manual|instructions?|guide|video|warranty|error|code)\b/i;
const LOCAL_SELLER = new RegExp(String.raw`\blocal(?:ly)?\s+(?:online\s+)?${SELLER}\b`, 'i');

// "search Pakistani websites": asks for another search without naming a part.
// The caller decides whether there is an earlier part to search for.
export function asksToSearchLocally(clauses: readonly string[]): boolean {
  return clauses.some(
    (clause) =>
      !NOT_A_SEARCH.test(clause) &&
      SEARCH_ASK.test(clause) &&
      (LOCAL_SELLER.test(clause) || ![undefined, 'ANY'].includes(detectRequestedCountry(clause))),
  );
}

const LOCATION_IN_PART = new RegExp(
  String.raw`\b(?:(?:from|in|on|within|for)\s+)?(?:the\s+)?(?:${COUNTRIES.map((country) => country.names).join('|')})(?:'s)?\b` +
    String.raw`(?:\s+${QUALIFIER}${SELLER}\b)?`,
  'gi',
);

// "drain pump from Pakistani websites" names a drain pump. Left in the part's
// name, the location words would be required of every page.
export function withoutLocation(component: string): string {
  return component.replace(LOCATION_IN_PART, ' ').replace(/\(\s*\)/g, ' ').replace(/\s+/g, ' ').trim();
}

export type SellerSignal = 'ADDRESS' | 'PAGE_TEXT' | 'NONE';

// A hint that a seller may be in the country, used only to order listings.
export function sellerSignal(url: string, text: string, code: string): SellerSignal {
  const country = COUNTRIES.find((item) => item.code === code);
  if (!country) return 'NONE';
  const domain = code === 'GB' ? 'uk' : code.toLowerCase();
  const { hostname, pathname } = new URL(url);
  if (hostname.endsWith(`.${domain}`) || new RegExp(String.raw`^/(?:[a-z]{2}[-_])?${domain}(?:/|$)`, 'i').test(pathname)) {
    return 'ADDRESS';
  }
  const mention = [country.name.replace(/^the /, ''), country.currency].filter(Boolean).join('|');
  return new RegExp(String.raw`\b(?:${mention})\b`, 'i').test(text) ? 'PAGE_TEXT' : 'NONE';
}

const PLACES = COUNTRIES.map((country) => country.names).join('|');
const NO_ACCESS = new RegExp(
  String.raw`\b(?:i|we|my (?:search )?tools?|the (?:parts )?search(?: tool)?)\b[^.!?]{0,30}?` +
    String.raw`(?:\b(?:do(?:es)?(?:n't| not)|can(?:'t|not| not)|(?:am |'m |is )?(?:not able|unable) to)\s+(?:directly\s+)?(?:have\s+)?(?:(?:direct|real-time|live)\s+)?(?:access|search|browse|check|view|visit|reach)|\b(?:have|has) no (?:direct )?access)` +
    String.raw`\b[^.!?]{0,80}?\b(?:web ?sites?|sites?|stores?|shops?|sellers?|retailers?|suppliers?|listings?|internet|web|${PLACES})\b`,
  'i',
);

// The parts search is a general web search, so "I have no access to Pakistani
// websites" is not something the assistant knows.
export function claimsNoSiteAccess(sentence: string): boolean {
  return NO_ACCESS.test(normalize(sentence));
}

// The country in force this turn: the one named now, else the session's.
export function requestedCountry(input: {
  userContent: string;
  context: { partsCountry?: string };
}): string | undefined {
  const named = detectRequestedCountry(input.userContent);
  if (named === 'ANY') return undefined;
  return named ?? input.context.partsCountry;
}
