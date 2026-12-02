import type { ComponentProps } from 'react';
import type MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';

export type ApplianceIconName = ComponentProps<typeof MaterialCommunityIcons>['name'];

/** Ordered: the first matching rule wins, so specific words precede generic ones. */
const RULES: { icon: ApplianceIconName; pattern: RegExp }[] = [
  { icon: 'tumble-dryer', pattern: /\b(tumble\s*)?dryer\b/ },
  { icon: 'dishwasher', pattern: /\bdish\s*washer\b|\bdishwasher\b/ },
  { icon: 'washing-machine', pattern: /\bwash(ing)?\s*(machine|er)\b|\bwasher\b|\blaundry\b|\bspin\b|\bdrum\b/ },
  { icon: 'fridge-outline', pattern: /\bfridge\b|\brefrigerator\b|\bfreezer\b|\bfrost\b/ },
  { icon: 'air-conditioner', pattern: /\bair\s*con(ditioner|ditioning)?\b|\ba\/c\b|\bac\b|\bsplit\s*unit\b|\bheat\s*pump\b/ },
  { icon: 'microwave', pattern: /\bmicrowave\b/ },
  { icon: 'stove', pattern: /\boven\b|\bstove\b|\bcooktop\b|\bhob\b|\bcooker\b/ },
  { icon: 'kettle-outline', pattern: /\bkettle\b/ },
  { icon: 'coffee-maker-outline', pattern: /\bcoffee\b|\bespresso\b/ },
  { icon: 'toaster-oven', pattern: /\btoaster\b/ },
  { icon: 'blender-outline', pattern: /\bblender\b|\bmixer\b/ },
  { icon: 'vacuum-outline', pattern: /\bvacuum\b|\bhoover\b/ },
  { icon: 'iron-outline', pattern: /\biron\b/ },
  { icon: 'fan', pattern: /\bfan\b/ },
  { icon: 'television', pattern: /\btv\b|\btelevision\b/ },
];

export const FALLBACK_APPLIANCE_ICON: ApplianceIconName = 'power-plug-outline';

/**
 * Picks an outline icon from free text (brand, model, nickname and recent issue
 * descriptions). Frontend-only: nothing is stored and no category is invented;
 * unmatched text falls back to the neutral plug.
 */
export function getApplianceIcon(...texts: (string | null | undefined)[]): ApplianceIconName {
  const haystack = texts
    .filter((value): value is string => typeof value === 'string' && value.trim().length > 0)
    .join(' ')
    .toLowerCase();
  if (!haystack) return FALLBACK_APPLIANCE_ICON;
  return RULES.find((rule) => rule.pattern.test(haystack))?.icon ?? FALLBACK_APPLIANCE_ICON;
}
