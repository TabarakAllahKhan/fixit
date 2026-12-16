/** Display-only values of Appliance details; nothing here is stored or sent. */
import type { ApplianceArtKind } from '@/components/auth/ApplianceArt';
import { getApplianceIcon, type ApplianceIconName } from '@/lib/appliance-icon';
import { formatSessionDate } from '@/lib/home-presentation';
import type { Appliance } from '@/types/home';

/** Today's icon choice, mapped to the pictures the app can draw; the rest is a plug. */
const PICTURES: Partial<Record<ApplianceIconName, ApplianceArtKind>> = {
  'washing-machine': 'washer',
  dishwasher: 'dishwasher',
  'kettle-outline': 'kettle',
  'fridge-outline': 'fridge',
  'air-conditioner': 'ac',
  microwave: 'micro',
  television: 'tv',
  stove: 'oven',
  'tumble-dryer': 'dryer',
};

/** The picture for each of the backend's guesses. */
const CHAT_PICTURES: Partial<Record<string, ApplianceArtKind>> = {
  washer: 'washer',
  dishwasher: 'dishwasher',
  kettle: 'kettle',
  fridge: 'fridge',
  ac: 'ac',
  microwave: 'micro',
  tv: 'tv',
  oven: 'oven',
  dryer: 'dryer',
};

/**
 * Picture for the header: what the backend read in the chats, otherwise a guess
 * from the appliance's words and the recent issue text. Nothing is stored.
 */
export function getAppliancePictureKind(
  appliance: Pick<Appliance, 'brand' | 'modelNumber' | 'nickname' | 'applianceKind'>,
  issueTexts: readonly (string | null)[],
): ApplianceArtKind {
  if (appliance.applianceKind) return CHAT_PICTURES[appliance.applianceKind] ?? 'plug';
  const icon = getApplianceIcon(appliance.nickname, appliance.brand, appliance.modelNumber, ...issueTexts);
  return PICTURES[icon] ?? 'plug';
}

/** "Today" for the current local day, otherwise "Nov 14"; "—" when unusable. */
export function formatActivityDate(value: string | undefined, now: Date = new Date()): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toDateString() === now.toDateString() ? 'Today' : formatSessionDate(value);
}
