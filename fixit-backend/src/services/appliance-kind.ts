/*
Display-only guess of what kind of machine an appliance is, read from its chats.

It only chooses the picture in the app. It is computed on request, never stored,
and must never feed appliance identity, diagnosis, safety or parts decisions.
*/

export type ApplianceKind =
  | 'washer'
  | 'dishwasher'
  | 'dryer'
  | 'fridge'
  | 'ac'
  | 'microwave'
  | 'oven'
  | 'kettle'
  | 'tv';

export type KindSession = {
  symptom: string | null;
  messages: ReadonlyArray<{ role: 'USER' | 'ASSISTANT'; content: string }>;
};

// Only words that name the machine. Words such as "drum", "fan" or "AC power"
// appear in chats about many appliances.
const NAMES: ReadonlyArray<[ApplianceKind, RegExp]> = [
  ['dishwasher', /\bdish[\s-]?washer\b/i],
  ['washer', /\bwashing[\s-]?machine\b|\bwasher\b/i],
  ['dryer', /\b(?:tumble|clothes)[\s-]?dryer\b/i],
  ['fridge', /\bfridge\b|\brefrigerator\b|\bfreezer\b/i],
  ['ac', /\bair[\s-]?con(?:ditioner|ditioning)?\b|\bsplit[\s-]?unit\b|\b(?:my|the) ac\b(?![\s-]?(?:power|supply|adapter|cord|voltage|current))/i],
  ['microwave', /\bmicrowave\b/i],
  ['oven', /\boven\b|\bstove\b|\bcooker\b|\bcooktop\b/i],
  ['kettle', /\bkettle\b/i],
  ['tv', /\btv\b|\btelevision\b/i],
];

/** The machine named first in one piece of text. */
function firstNamed(text: string): ApplianceKind | null {
  let best: { kind: ApplianceKind; index: number } | null = null;
  for (const [kind, pattern] of NAMES) {
    const index = text.search(pattern);
    if (index >= 0 && (!best || index < best.index)) best = { kind, index };
  }
  return best?.kind ?? null;
}

function firstAcross(texts: ReadonlyArray<string | null>): ApplianceKind | null {
  for (const text of texts) {
    const kind = text ? firstNamed(text) : null;
    if (kind) return kind;
  }
  return null;
}

/**
 * Sessions are given newest first and messages oldest first. What the user wrote
 * wins over what the assistant wrote.
 */
export function inferApplianceKind(sessions: ReadonlyArray<KindSession>): ApplianceKind | null {
  const textsBy = (role: 'USER' | 'ASSISTANT') =>
    sessions.flatMap((session) => [
      ...(role === 'USER' ? [session.symptom] : []),
      ...session.messages.filter((message) => message.role === role).map((message) => message.content),
    ]);

  return firstAcross(textsBy('USER')) ?? firstAcross(textsBy('ASSISTANT'));
}
