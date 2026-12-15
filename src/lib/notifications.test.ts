import { describe, expect, it } from 'vitest';
import {
  EMPTY_NOTIFICATION_STATE,
  UNFINISHED_AFTER_MS,
  addToState,
  buildNotifications,
  formatBadgeCount,
  formatNotificationTime,
  getNotificationHero,
  notificationFileName,
  parseNotificationState,
} from '@/lib/notifications';
import type { Appliance, DiagnosisSummary } from '@/types/home';

const NOW = new Date(2026, 11, 15, 18, 0, 0).getTime();
const minutesAgo = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString();

function session(id: string, overrides: Partial<DiagnosisSummary> = {}): DiagnosisSummary {
  return {
    id,
    applianceId: null,
    applianceName: null,
    symptom: null,
    errorCode: null,
    status: 'OPEN',
    verdict: null,
    createdAt: minutesAgo(600),
    updatedAt: minutesAgo(10),
    ...overrides,
  };
}

const washer: Appliance = {
  id: 'a1',
  brand: 'Samsung',
  modelNumber: null,
  nickname: 'Samsung washer',
  createdAt: minutesAgo(9000),
  updatedAt: minutesAgo(9000),
};

describe('buildNotifications: unfinished diagnoses', () => {
  it('waits 3 minutes after the last activity', () => {
    const justLeft = session('s1', { updatedAt: minutesAgo(2.9) });
    const list = buildNotifications([justLeft], [], NOW, EMPTY_NOTIFICATION_STATE);
    expect(list.items).toHaveLength(0);
    expect(list.unreadCount).toBe(0);
    expect(list.nextDueAt).toBe(Date.parse(justLeft.updatedAt) + UNFINISHED_AFTER_MS);
  });

  it('shows one unread notification once 3 minutes have passed', () => {
    const list = buildNotifications([session('s1', { updatedAt: minutesAgo(3) })], [], NOW, EMPTY_NOTIFICATION_STATE);
    expect(list.unfinished).toHaveLength(1);
    expect(list.unreadCount).toBe(1);
    expect(list.items[0]).toMatchObject({ kind: 'live', section: 'unfinished', unread: true, sessionId: 's1' });
  });

  it('counts each unfinished diagnosis', () => {
    const list = buildNotifications(
      [session('s1'), session('s2', { updatedAt: minutesAgo(40) })],
      [],
      NOW,
      EMPTY_NOTIFICATION_STATE,
    );
    expect(list.unreadCount).toBe(2);
  });

  it('ignores closed chats and chats that already have a verdict', () => {
    const list = buildNotifications(
      [
        session('done', { status: 'COMPLETED', verdict: 'FIXED' }),
        session('gone', { status: 'ABANDONED' }),
        session('part', { verdict: 'NEEDS_PART' }),
      ],
      [],
      NOW,
      EMPTY_NOTIFICATION_STATE,
    );
    expect(list.items).toHaveLength(0);
  });

  it('describes the appliance from what the user saved and typed', () => {
    const list = buildNotifications(
      [session('s1', { applianceId: 'a1', applianceName: 'Samsung washer', symptom: 'Drum won’t spin.', errorCode: '4C' })],
      [washer],
      NOW,
      EMPTY_NOTIFICATION_STATE,
    );
    expect(list.items[0].title).toBe('Finish your washer diagnosis');
    expect(list.items[0].body).toBe('Samsung washer · Drum won’t spin (4C). Tap to pick up where you left off.');
    expect(list.items[0].artKind).toBe('washer');
  });

  it('falls back to the plug and never invents details', () => {
    const list = buildNotifications([session('s1')], [], NOW, EMPTY_NOTIFICATION_STATE);
    expect(list.items[0].title).toBe('Finish your appliance diagnosis');
    expect(list.items[0].body).toBe('Your appliance. Tap to pick up where you left off.');
    expect(list.items[0].artKind).toBe('plug');
  });
});

describe('buildNotifications: technician required', () => {
  it('shows an open technician verdict at once, in Needs attention', () => {
    const fresh = session('t1', { verdict: 'TECHNICIAN_REQUIRED', updatedAt: minutesAgo(0.1) });
    const list = buildNotifications([fresh], [], NOW, EMPTY_NOTIFICATION_STATE);
    expect(list.attention).toHaveLength(1);
    expect(list.items[0]).toMatchObject({ kind: 'tech', unread: true, closed: false });
    expect(list.unreadCount).toBe(1);
  });

  it('puts closed technician alerts in Earlier, read, and keeps only the newest few', () => {
    const closed = [1, 2, 3, 4].map((n) =>
      session(`c${n}`, { status: 'COMPLETED', verdict: 'TECHNICIAN_REQUIRED', updatedAt: minutesAgo(n * 1000) }),
    );
    const list = buildNotifications(closed, [], NOW, EMPTY_NOTIFICATION_STATE);
    expect(list.earlier.map((item) => item.sessionId)).toEqual(['c1', 'c2', 'c3']);
    expect(list.earlier.every((item) => !item.unread && item.closed)).toBe(true);
    expect(list.unreadCount).toBe(0);
  });

  it('lists safety alerts before unfinished chats', () => {
    const list = buildNotifications(
      [session('live'), session('tech', { verdict: 'TECHNICIAN_REQUIRED' })],
      [],
      NOW,
      EMPTY_NOTIFICATION_STATE,
    );
    expect(list.items.map((item) => item.sessionId)).toEqual(['tech', 'live']);
  });
});

describe('read and dismissed state', () => {
  const sessions = [session('s1'), session('s2', { verdict: 'TECHNICIAN_REQUIRED' })];

  it('opening one notification only marks that one read', () => {
    const first = buildNotifications(sessions, [], NOW, EMPTY_NOTIFICATION_STATE);
    const key = first.items.find((item) => item.sessionId === 's1')!.key;
    const next = buildNotifications(sessions, [], NOW, addToState(EMPTY_NOTIFICATION_STATE, 'read', [key]));
    expect(next.unreadCount).toBe(1);
    expect(next.items).toHaveLength(2);
  });

  it('mark all read removes every notification', () => {
    const first = buildNotifications(sessions, [], NOW, EMPTY_NOTIFICATION_STATE);
    const next = buildNotifications(
      sessions,
      [],
      NOW,
      addToState(
        EMPTY_NOTIFICATION_STATE,
        'dismissed',
        first.items.map((item) => item.key),
      ),
    );
    expect(next.items).toHaveLength(0);
    expect(next.unreadCount).toBe(0);
  });

  it('a cleared chat notifies again after new activity', () => {
    const first = buildNotifications([session('s1')], [], NOW, EMPTY_NOTIFICATION_STATE);
    const cleared = addToState(EMPTY_NOTIFICATION_STATE, 'dismissed', [first.items[0].key]);
    const later = [session('s1', { updatedAt: minutesAgo(5) })];
    expect(buildNotifications(later, [], NOW, cleared).unreadCount).toBe(1);
  });
});

describe('technician alerts stay cleared', () => {
  it('a cleared technician alert does not return after the chat updates the session', () => {
    const open = session('t1', { verdict: 'TECHNICIAN_REQUIRED', updatedAt: minutesAgo(20) });
    const first = buildNotifications([open], [], NOW, EMPTY_NOTIFICATION_STATE);
    const cleared = addToState(EMPTY_NOTIFICATION_STATE, 'dismissed', [first.items[0].key]);
    const touched = session('t1', { verdict: 'TECHNICIAN_REQUIRED', updatedAt: minutesAgo(1) });
    expect(buildNotifications([touched], [], NOW, cleared).items).toHaveLength(0);
  });

  it('honours technician alerts cleared by the older key format', () => {
    const open = session('t1', { verdict: 'TECHNICIAN_REQUIRED', updatedAt: minutesAgo(1) });
    const legacy = addToState(EMPTY_NOTIFICATION_STATE, 'dismissed', [`t1:tech:${minutesAgo(30)}`]);
    expect(buildNotifications([open], [], NOW, legacy).items).toHaveLength(0);
  });
});

describe('appliance picture', () => {
  it('uses what the user described when the brand names no appliance', () => {
    const list = buildNotifications(
      [session('s1', { applianceName: 'Samsung', symptom: 'My fridge is not cooling' })],
      [],
      NOW,
      EMPTY_NOTIFICATION_STATE,
    );
    expect(list.items[0].artKind).toBe('fridge');
  });
});

describe('copy and storage helpers', () => {
  it('writes the hero like the mockup', () => {
    const list = buildNotifications(
      [session('live'), session('tech', { verdict: 'TECHNICIAN_REQUIRED' })],
      [],
      NOW,
      EMPTY_NOTIFICATION_STATE,
    );
    expect(getNotificationHero(list)).toEqual({ title: '2 new', subtitle: '1 safety alert · 1 unfinished chat' });
    expect(getNotificationHero(buildNotifications([], [], NOW, EMPTY_NOTIFICATION_STATE))).toEqual({
      title: 'Nothing new',
      subtitle: 'We’ll let you know if anything needs you',
    });
  });

  it('caps the bell number', () => {
    expect(formatBadgeCount(2)).toBe('2');
    expect(formatBadgeCount(12)).toBe('9+');
  });

  it('formats relative times', () => {
    expect(formatNotificationTime(minutesAgo(0.2), NOW)).toBe('Just now');
    expect(formatNotificationTime(minutesAgo(12), NOW)).toBe('12 min ago');
    expect(formatNotificationTime(minutesAgo(200), NOW)).toBe('Today');
    expect(formatNotificationTime(minutesAgo(24 * 60 + 5), NOW)).toBe('Yesterday');
    expect(formatNotificationTime(minutesAgo(3 * 24 * 60), NOW)).toBe('3 days ago');
    expect(formatNotificationTime('not a date', NOW)).toBe('');
  });

  it('parses saved state defensively', () => {
    expect(parseNotificationState(null)).toEqual(EMPTY_NOTIFICATION_STATE);
    expect(parseNotificationState('{oops')).toEqual(EMPTY_NOTIFICATION_STATE);
    expect(parseNotificationState('{"read":["a",1],"dismissed":"x"}')).toEqual({ read: ['a'], dismissed: [] });
  });

  it('keeps one file per safe account id', () => {
    expect(notificationFileName('abc-123')).toBe('notifications-abc-123.json');
    expect(notificationFileName('../etc')).toBeNull();
    expect(notificationFileName(undefined)).toBeNull();
  });
});
