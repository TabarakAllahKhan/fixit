/*
 * "Start by common issue" chips on Home (approved Penpot Home 01). Each chip
 * opens the manual intake with a short symptom starter already typed in. The
 * starters apply to any electrical appliance, so no appliance type is involved
 * and nothing new is sent to the backend: the text is simply the user's own
 * (editable) symptom field. Links carry only the key, never free text.
 */
export const SYMPTOM_STARTERS = {
  'no-power': { label: 'Won’t turn on', text: 'It won’t turn on.' },
  'error-code': { label: 'Error code', text: 'It is showing an error code.' },
  noise: { label: 'Strange noise', text: 'It is making a strange noise.' },
  temperature: { label: 'Not heating / cooling', text: 'It isn’t heating or cooling properly.' },
} as const;

export type SymptomStarterKey = keyof typeof SYMPTOM_STARTERS;

export const SYMPTOM_STARTER_KEYS = Object.keys(SYMPTOM_STARTERS) as SymptomStarterKey[];

/** Starter text for a key from a link, or null when the key is missing or unknown. */
export function getSymptomStarterText(key: unknown): string | null {
  if (typeof key !== 'string' || !Object.prototype.hasOwnProperty.call(SYMPTOM_STARTERS, key)) return null;
  return SYMPTOM_STARTERS[key as SymptomStarterKey].text;
}
