/*
 * "Common issues" tiles of the intake form (mockup `intake-issues.html`). Each
 * tile types a short symptom starter into the description. The
 * starters apply to any electrical appliance, so no appliance type is involved
 * and nothing new is sent to the backend: the text is simply the user's own
 * (editable) symptom field. Links carry only the key, never free text.
 */
export const SYMPTOM_STARTERS = {
  'no-power': { label: 'Won’t turn on', text: 'It won’t turn on.' },
  'error-code': { label: 'Error code', text: 'It is showing an error code.' },
  noise: { label: 'Strange noise', text: 'It is making a strange noise.' },
  temperature: { label: 'Not heating', text: 'It isn’t heating or cooling properly.' },
} as const;

export type SymptomStarterKey = keyof typeof SYMPTOM_STARTERS;

export const SYMPTOM_STARTER_KEYS = Object.keys(SYMPTOM_STARTERS) as SymptomStarterKey[];

/** The issue whose starter opens the description, or null. */
export function getSelectedStarter(description: string): SymptomStarterKey | null {
  return SYMPTOM_STARTER_KEYS.find((key) => description.startsWith(SYMPTOM_STARTERS[key].text)) ?? null;
}

/**
 * The description after a tile tap. The tapped starter goes in front of the
 * user's words and replaces a previously selected starter; tapping the selected
 * tile removes its starter. A starter the user has edited is their own text and
 * is kept. Nothing changes if the result would exceed `maxLength`.
 */
export function toggleStarter(description: string, key: SymptomStarterKey, maxLength: number): string {
  const selected = getSelectedStarter(description);
  const rest = selected ? description.slice(SYMPTOM_STARTERS[selected].text.length).trimStart() : description;
  if (selected === key) return rest;

  const { text } = SYMPTOM_STARTERS[key];
  const next = rest ? `${text} ${rest}` : text;
  return next.length <= maxLength ? next : description;
}

/** Starter text for a key from a link, or null when the key is missing or unknown. */
export function getSymptomStarterText(key: unknown): string | null {
  if (typeof key !== 'string' || !Object.prototype.hasOwnProperty.call(SYMPTOM_STARTERS, key)) return null;
  return SYMPTOM_STARTERS[key as SymptomStarterKey].text;
}
