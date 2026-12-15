import { formatSessionDate } from '@/lib/home-presentation';
import type { Appliance } from '@/types/home';

/**
 * Display-only icon choice. Appliances have no category field (and must not get
 * one), so the glyph is a best guess from the words the user typed. Anything
 * unrecognised falls back to the plug.
 */
export type ApplianceIconKind = 'washer' | 'dishwasher' | 'kettle' | 'fridge' | 'ac' | 'micro' | 'tv' | 'plug';

export function getApplianceIconKind(
  appliance: Pick<Appliance, 'brand' | 'modelNumber' | 'nickname'>,
): ApplianceIconKind {
  const text = [appliance.nickname, appliance.brand, appliance.modelNumber]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  // Dishwasher first: "dishwasher" must not be read as a washer.
  if (/dish\s*washer/.test(text)) return 'dishwasher';
  if (/\b(washer|washing|laundry)\b/.test(text)) return 'washer';
  if (/\bkettle\b/.test(text)) return 'kettle';
  if (/\b(fridge|refrigerator|freezer)\b/.test(text)) return 'fridge';
  if (/\b(ac|a\/c|air[\s-]*con(ditioner|ditioning)?|split\s*unit|hvac)\b/.test(text)) return 'ac';
  if (/\b(microwave|micro\s*wave)\b/.test(text)) return 'micro';
  if (/\b(tv|television|smart\s*tv|led\s*tv|oled|qled)\b/.test(text)) return 'tv';
  return 'plug';
}

export interface ApplianceCardText {
  /** Nickname, falling back to the brand. */
  title: string;
  /** Brand and model when a nickname is the title; otherwise the model line. */
  detail: string;
  /** "Added Nov 20"; empty when the date is unusable. */
  added: string;
}

/** Three-tier card copy; never invents a category, model or date. */
export function getApplianceCardText(appliance: Appliance): ApplianceCardText {
  const nickname = appliance.nickname?.trim();
  const model = appliance.modelNumber?.trim();
  const date = formatSessionDate(appliance.createdAt);

  return {
    title: nickname || appliance.brand,
    detail: nickname
      ? [appliance.brand, model].filter(Boolean).join(' · ')
      : model
        ? `Model ${model}`
        : 'Model not added',
    added: date ? `Added ${date}` : '',
  };
}
