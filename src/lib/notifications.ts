import { getApplianceIconKind, type ApplianceIconKind } from '@/lib/appliance-card';
import { formatSessionDate } from '@/lib/home-presentation';
import type { Appliance, DiagnosisSummary } from '@/types/home';

/*
 * Notifications are derived from the owner's own diagnosis list (the same
 * `GET /diagnosis` data Home loads); the backend has no notification endpoint.
 * The verdict is the backend's: the app only reads TECHNICIAN_REQUIRED.
 */

/** A chat left open with no verdict becomes an "unfinished diagnosis" after this long. */
export const UNFINISHED_AFTER_MS = 3 * 60 * 1000;
/** Closed technician alerts kept in "Earlier". */
export const EARLIER_LIMIT = 3;
const SYMPTOM_LIMIT = 80;
const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;

export type NotificationKind = 'tech' | 'live';
export type NotificationSection = 'attention' | 'unfinished' | 'earlier';

export interface NotificationItem {
  /** Stable per session, kind and last activity: a new turn makes a new notification. */
  key: string;
  sessionId: string;
  kind: NotificationKind;
  section: NotificationSection;
  /** Not yet read; only open diagnoses can be unread. */
  unread: boolean;
  title: string;
  body: string;
  /** "Today", "2 days ago", "Oct 2". */
  when: string;
  artKind: ApplianceIconKind;
  /** The diagnosis is closed (only the "Earlier" safety alerts). */
  closed: boolean;
}

export interface NotificationState {
  /** Keys tapped or opened. */
  read: readonly string[];
  /** Keys cleared with "Mark all read"; they are removed from the list. */
  dismissed: readonly string[];
}

export const EMPTY_NOTIFICATION_STATE: NotificationState = { read: [], dismissed: [] };

export interface NotificationList {
  items: NotificationItem[];
  attention: NotificationItem[];
  unfinished: NotificationItem[];
  earlier: NotificationItem[];
  /** Unread open items: the number on the bell. */
  unreadCount: number;
  /** Earliest time a quiet open chat turns into a notification, or null. */
  nextDueAt: number | null;
}

/**
 * Live (unfinished) notifications are per last activity: a new turn is a new
 * notification. A technician alert is per diagnosis: opening the chat updates the
 * session's `updatedAt`, and that must not bring a cleared alert back.
 */
export function notificationKey(session: Pick<DiagnosisSummary, 'id' | 'updatedAt'>, kind: NotificationKind): string {
  return kind === 'tech' ? `${session.id}:tech` : `${session.id}:${kind}:${session.updatedAt}`;
}

/** Technician alerts cleared by an older build were saved as `id:tech:<updatedAt>`. */
function isDismissed(dismissed: ReadonlySet<string>, session: Pick<DiagnosisSummary, 'id'>, key: string): boolean {
  if (dismissed.has(key)) return true;
  const legacy = `${session.id}:tech:`;
  return key.endsWith(':tech') && [...dismissed].some((entry) => entry.startsWith(legacy));
}

function applianceNoun(kind: ApplianceIconKind): string {
  switch (kind) {
    case 'plug':
      return 'appliance';
    case 'ac':
      return 'AC';
    case 'micro':
      return 'microwave';
    case 'tv':
      return 'TV';
    default:
      return kind;
  }
}

function shortSymptom(session: DiagnosisSummary): string | null {
  const text = session.symptom?.replace(/\s+/g, ' ').trim().replace(/[.!?…]+$/, '');
  if (!text) return null;
  return text.length > SYMPTOM_LIMIT ? `${text.slice(0, SYMPTOM_LIMIT - 1).trimEnd()}…` : text;
}

/** "Samsung washer · Drum won’t spin (4C)": only what the user entered. */
function describe(session: DiagnosisSummary, noun: string): string {
  const name = session.applianceName?.trim();
  const subject = name ? (name.toLowerCase().includes(noun.toLowerCase()) ? name : `${name} ${noun}`) : `Your ${noun}`;
  const symptom = shortSymptom(session);
  const code = session.errorCode?.trim();
  const detail = symptom ? `${symptom}${code ? ` (${code})` : ''}` : code ? `Error ${code}` : null;
  return detail ? `${subject} · ${detail}` : subject;
}

/** "Just now", "12 min ago", "Today", "Yesterday", "3 days ago", then "Oct 2". */
export function formatNotificationTime(iso: string, now: number): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return '';
  const diff = Math.max(0, now - at.getTime());
  if (diff < MINUTE) return 'Just now';
  if (diff < 60 * MINUTE) return `${Math.floor(diff / MINUTE)} min ago`;

  const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const days = Math.round((startOfDay(new Date(now)) - startOfDay(at)) / DAY);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days} days ago`;
  return formatSessionDate(iso);
}

/**
 * Builds the list shown on the Notifications screen and the bell count.
 * - Technician required: an OPEN diagnosis whose verdict is TECHNICIAN_REQUIRED.
 * - Unfinished: an OPEN diagnosis with no verdict, quiet for 3 minutes.
 * - Earlier: closed technician alerts (read, newest few).
 */
export function buildNotifications(
  sessions: readonly DiagnosisSummary[],
  appliances: readonly Pick<Appliance, 'id' | 'brand' | 'modelNumber' | 'nickname'>[],
  now: number,
  state: NotificationState,
): NotificationList {
  const read = new Set(state.read);
  const dismissed = new Set(state.dismissed);
  const applianceById = new Map(appliances.map((appliance) => [appliance.id, appliance]));
  const items: NotificationItem[] = [];
  let nextDueAt: number | null = null;

  const newestFirst = [...sessions].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));

  for (const session of newestFirst) {
    const updatedAt = Date.parse(session.updatedAt);
    if (Number.isNaN(updatedAt)) continue;

    const appliance = session.applianceId ? applianceById.get(session.applianceId) : undefined;
    // Prefer the saved appliance record; fall back to the diagnosis name so the
    // icon matches what the user reported even when no appliance is linked.
    const artSource =
      appliance ?? (session.applianceName ? { brand: session.applianceName, modelNumber: null, nickname: null } : null);
    let artKind = artSource ? getApplianceIconKind(artSource) : 'plug';
    // Brand-only appliances ("Samsung") carry no type word; what the user described
    // ("my fridge is warm") still tells which appliance it is.
    if (artKind === 'plug' && session.symptom) {
      artKind = getApplianceIconKind({ brand: session.symptom, modelNumber: null, nickname: null });
    }
    const noun = applianceNoun(artKind);
    const open = session.status === 'OPEN';

    let kind: NotificationKind | null = null;
    let section: NotificationSection | null = null;
    if (session.verdict === 'TECHNICIAN_REQUIRED') {
      kind = 'tech';
      section = open ? 'attention' : 'earlier';
    } else if (open && session.verdict === null) {
      const dueAt = updatedAt + UNFINISHED_AFTER_MS;
      if (dueAt <= now) {
        kind = 'live';
        section = 'unfinished';
      } else if (nextDueAt === null || dueAt < nextDueAt) {
        nextDueAt = dueAt;
      }
    }
    if (!kind || !section) continue;

    const key = notificationKey(session, kind);
    if (isDismissed(dismissed, session, key)) continue;

    items.push({
      key,
      sessionId: session.id,
      kind,
      section,
      unread: section !== 'earlier' && !read.has(key),
      title:
        kind === 'tech'
          ? `A technician ${open ? 'is' : 'was'} needed for your ${noun}`
          : `Finish your ${noun} diagnosis`,
      body:
        kind === 'tech'
          ? `${describe(session, noun)}${open ? '' : '. Diagnosis closed.'}`
          : `${describe(session, noun)}. Tap to pick up where you left off.`,
      when: formatNotificationTime(session.updatedAt, now),
      artKind,
      closed: !open,
    });
  }

  const attention = items.filter((item) => item.section === 'attention');
  const unfinished = items.filter((item) => item.section === 'unfinished');
  const earlier = items.filter((item) => item.section === 'earlier').slice(0, EARLIER_LIMIT);
  const visible = [...attention, ...unfinished, ...earlier];

  return {
    items: visible,
    attention,
    unfinished,
    earlier,
    unreadCount: visible.filter((item) => item.unread).length,
    nextDueAt,
  };
}

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** Hero copy of the screen: "2 new" over "1 safety alert · 2 unfinished chats". */
export function getNotificationHero(list: Pick<NotificationList, 'attention' | 'unfinished' | 'unreadCount'>): {
  title: string;
  subtitle: string;
} {
  const parts = [
    list.attention.length > 0 ? plural(list.attention.length, 'safety alert', 'safety alerts') : null,
    list.unfinished.length > 0 ? plural(list.unfinished.length, 'unfinished chat', 'unfinished chats') : null,
  ].filter(Boolean);

  if (list.unreadCount === 0) {
    return {
      title: 'Nothing new',
      subtitle: parts.length > 0 ? parts.join(' · ') : 'We’ll let you know if anything needs you',
    };
  }
  return { title: `${list.unreadCount} new`, subtitle: parts.join(' · ') };
}

/** The bell's number: capped so it always fits the badge. */
export function formatBadgeCount(count: number): string {
  return count > 9 ? '9+' : String(count);
}

const MAX_KEPT = 200;

/** Reads the saved state; anything unreadable is treated as empty. */
export function parseNotificationState(raw: string | null | undefined): NotificationState {
  if (!raw) return EMPTY_NOTIFICATION_STATE;
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== 'object') return EMPTY_NOTIFICATION_STATE;
    const { read, dismissed } = value as Record<string, unknown>;
    const clean = (list: unknown): string[] =>
      Array.isArray(list) ? list.filter((entry): entry is string => typeof entry === 'string').slice(-MAX_KEPT) : [];
    return { read: clean(read), dismissed: clean(dismissed) };
  } catch {
    return EMPTY_NOTIFICATION_STATE;
  }
}

export function addToState(state: NotificationState, field: keyof NotificationState, keys: readonly string[]): NotificationState {
  const merged = [...new Set([...state[field], ...keys])].slice(-MAX_KEPT);
  return { ...state, [field]: merged };
}

/** One file per account, so switching users on a phone never mixes their notifications. */
export function notificationFileName(userId: string | null | undefined): string | null {
  const id = userId?.trim();
  if (!id || !/^[A-Za-z0-9_-]+$/.test(id)) return null;
  return `notifications-${id}.json`;
}
