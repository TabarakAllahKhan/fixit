/** Display-only values of the Diagnoses tab; nothing here is stored or sent. */
import type { ApplianceArtKind } from '@/components/auth/ApplianceArt';
import { getSessionState, type SessionStateKey } from '@/lib/appliance-diagnoses';
import { getAppliancePictureKind } from '@/lib/appliance-summary';
import { formatSessionDate } from '@/lib/home-presentation';
import type { Appliance, DiagnosisSummary } from '@/types/home';

/** A backend FIXED verdict reads "Fixed", also once the session is completed. */
export function getOutcome(session: Pick<DiagnosisSummary, 'status' | 'verdict'>): SessionStateKey {
  if (session.verdict === 'FIXED' && session.status !== 'ABANDONED') return 'fixed';
  return getSessionState(session);
}

/** The mockup's short pill wording. */
export const OUTCOME_LABEL: Record<SessionStateKey, string> = {
  progress: 'In Progress',
  fixed: 'Fixed',
  technician: 'Technician',
  part: 'Part needed',
  unresolved: 'Unresolved',
  abandoned: 'Abandoned',
  completed: 'Completed',
};

const KIND_WORD: Record<ApplianceArtKind, string> = {
  washer: 'washer',
  dishwasher: 'dishwasher',
  fridge: 'fridge',
  kettle: 'kettle',
  ac: 'air conditioner',
  micro: 'microwave',
  tv: 'TV',
  oven: 'oven',
  dryer: 'dryer',
  plug: 'appliance',
};

export interface DiagnosisEntry {
  session: DiagnosisSummary;
  kind: ApplianceArtKind;
  /** "Samsung washer", the appliance's nickname, or "Appliance" when it did not load. */
  appliance: string;
  outcome: SessionStateKey;
  /** The problem, else the error code, else "Diagnosis"; never invented. */
  title: string;
  code: string;
}

export interface DiagnosisSpotlight {
  title: string;
  /** Null when the appliance has no saved model number. */
  modelNumber: string | null;
  kind: ApplianceArtKind;
  total: number;
  fixed: number;
}

export interface DiagnosisOverview {
  /** The most recently active appliance; null without diagnoses. */
  spotlight: DiagnosisSpotlight | null;
  /** Every appliance's diagnoses, most recently active first. */
  inProgress: DiagnosisEntry[];
  past: DiagnosisEntry[];
}

function time(value: string): number {
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? 0 : parsed;
}

function applianceTitle(appliance: Appliance | undefined, kind: ApplianceArtKind): string {
  if (!appliance) return 'Appliance';
  return appliance.nickname?.trim() || `${appliance.brand.trim()} ${KIND_WORD[kind]}`.trim();
}

/** Most recently active first; sessions are grouped by the appliance's database id only. */
export function buildDiagnosisOverview(
  sessions: readonly DiagnosisSummary[],
  appliances: readonly Appliance[],
): DiagnosisOverview {
  const sorted = [...sessions].sort((a, b) => time(b.updatedAt) - time(a.updatedAt));
  const byId = new Map(appliances.map((appliance) => [appliance.id, appliance]));
  const symptoms = new Map<string | null, (string | null)[]>();
  for (const session of sorted) {
    const list = symptoms.get(session.applianceId) ?? [];
    if (list.length < 5) symptoms.set(session.applianceId, [...list, session.symptom]);
  }

  const entries = sorted.map((session): DiagnosisEntry => {
    const appliance = session.applianceId ? byId.get(session.applianceId) : undefined;
    const kind = appliance ? getAppliancePictureKind(appliance, symptoms.get(session.applianceId) ?? []) : 'plug';
    const symptom = session.symptom?.replace(/\s+/g, ' ').trim();
    const code = session.errorCode?.trim() ?? '';
    return {
      session,
      kind,
      appliance: applianceTitle(appliance, kind),
      outcome: getOutcome(session),
      title: symptom || (code ? `Error ${code}` : 'Diagnosis'),
      code,
    };
  });

  const latest = entries[0];
  if (!latest) return { spotlight: null, inProgress: [], past: [] };

  const own = entries.filter((entry) => entry.session.applianceId === latest.session.applianceId);
  const appliance = latest.session.applianceId ? byId.get(latest.session.applianceId) : undefined;

  return {
    spotlight: {
      title: latest.appliance,
      modelNumber: appliance?.modelNumber ?? null,
      kind: latest.kind,
      total: own.length,
      fixed: own.filter((entry) => entry.outcome === 'fixed').length,
    },
    inProgress: entries.filter((entry) => entry.outcome === 'progress'),
    past: entries.filter((entry) => entry.outcome !== 'progress'),
  };
}

/** Filters the loaded list by problem, appliance, error code or outcome; every word must match. */
export function searchDiagnoses(entries: readonly DiagnosisEntry[], query: string): DiagnosisEntry[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...entries];
  return entries.filter((entry) => {
    const text = `${entry.title} ${entry.appliance} ${entry.code} ${OUTCOME_LABEL[entry.outcome]}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });
}

/** "Today · 10:02" for the current local day, otherwise "Nov 14". */
export function formatCardDate(value: string, now: Date = new Date()): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  if (date.toDateString() !== now.toDateString()) return formatSessionDate(value);
  const two = (part: number) => String(part).padStart(2, '0');
  return `Today · ${two(date.getHours())}:${two(date.getMinutes())}`;
}
