/** Display-only values of the Appliances tab; nothing here is stored or sent. */
import type { ApplianceArtKind } from '@/components/auth/ApplianceArt';
import { getSessionState, SESSION_STATE_LABEL, type SessionStateKey } from '@/lib/appliance-diagnoses';
import { getAppliancePictureKind } from '@/lib/appliance-summary';
import type { Appliance, DiagnosisSession } from '@/types/home';

/** Same number of sessions Appliance details reads to guess a picture. */
const PICTURE_SESSIONS = 5;

export type ApplianceStatus = SessionStateKey | 'none';

export interface ApplianceOverview {
  appliance: Appliance;
  /** State of the most recently active diagnosis; "none" without diagnoses. */
  status: ApplianceStatus;
  total: number;
  /** `updatedAt` of the most recently active diagnosis. */
  lastActivity: string | undefined;
  kind: ApplianceArtKind;
}

export const APPLIANCE_FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'progress', label: 'In Progress' },
  { key: 'fixed', label: 'Fixed' },
  { key: 'technician', label: 'Technician Required' },
] as const;

export type ApplianceFilter = (typeof APPLIANCE_FILTERS)[number]['key'];

function time(value: string | undefined): number {
  const parsed = value ? Date.parse(value) : Number.NaN;
  return Number.isNaN(parsed) ? 0 : parsed;
}

/** A backend FIXED verdict reads "Fixed", also once the session is completed. */
function toStatus(session: DiagnosisSession | undefined): ApplianceStatus {
  if (!session) return 'none';
  if (session.verdict === 'FIXED' && session.status !== 'ABANDONED') return 'fixed';
  return getSessionState(session);
}

export function getApplianceStatusLabel(status: ApplianceStatus): string {
  return status === 'none' ? 'No diagnoses' : SESSION_STATE_LABEL[status];
}

/**
 * One entry per saved appliance, most recently active first (saved date when it
 * has no diagnoses). Sessions are grouped by the appliance's database id only.
 * With `sessions` null (not loaded) the status and counts are unknown, and the
 * caller must not show them.
 */
export function buildApplianceOverviews(
  appliances: readonly Appliance[],
  sessions: readonly DiagnosisSession[] | null,
): ApplianceOverview[] {
  const byAppliance = new Map<string, DiagnosisSession[]>();
  for (const session of sessions ?? []) {
    if (!session.applianceId) continue;
    const list = byAppliance.get(session.applianceId);
    if (list) list.push(session);
    else byAppliance.set(session.applianceId, [session]);
  }

  return appliances
    .map((appliance) => {
      const own = (byAppliance.get(appliance.id) ?? []).sort((a, b) => time(b.updatedAt) - time(a.updatedAt));
      return {
        appliance,
        status: toStatus(own[0]),
        total: own.length,
        lastActivity: own[0]?.updatedAt,
        kind: getAppliancePictureKind(
          appliance,
          own.slice(0, PICTURE_SESSIONS).map((session) => session.symptom),
        ),
      };
    })
    .sort(
      (a, b) =>
        time(b.lastActivity ?? b.appliance.createdAt) - time(a.lastActivity ?? a.appliance.createdAt),
    );
}

export function filterApplianceOverviews(
  items: readonly ApplianceOverview[],
  filter: ApplianceFilter,
): ApplianceOverview[] {
  return filter === 'all' ? [...items] : items.filter((item) => item.status === filter);
}
