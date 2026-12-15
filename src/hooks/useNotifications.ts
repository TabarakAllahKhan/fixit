import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useFocusEffect } from 'expo-router';
import { useAuth } from '@/context/AuthContext';
import {
  dismissNotifications,
  getStoredNotifications,
  loadStoredNotifications,
  markNotificationsRead,
  subscribeStoredNotifications,
} from '@/lib/notification-store';
import { buildNotifications, type NotificationList } from '@/lib/notifications';
import type { Appliance, DiagnosisSummary } from '@/types/home';

/** Waits a little past the threshold so the quiet chat is surely over it. */
const TICK_SLACK_MS = 250;

export interface UseNotifications extends NotificationList {
  /** Saved read state is loaded; the bell shows no number before this. */
  ready: boolean;
  markRead: (key: string) => void;
  /** Removes one notification from the list (the user has picked it up). */
  dismiss: (key: string) => void;
  /** Clears every notification from the list. */
  markAllRead: () => void;
}

/**
 * Notifications for the signed-in user, derived from the diagnoses the caller
 * already loaded. A quiet open chat turns into a notification 3 minutes after its
 * last activity: the hook sleeps until that moment instead of polling.
 */
export function useNotifications(
  sessions: readonly DiagnosisSummary[],
  appliances: readonly Appliance[],
): UseNotifications {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const stored = useSyncExternalStore(subscribeStoredNotifications, getStoredNotifications, getStoredNotifications);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    void loadStoredNotifications(userId);
  }, [userId]);

  // A fresh clock whenever the screen comes back into view.
  useFocusEffect(
    useCallback(() => {
      setNow(Date.now());
    }, []),
  );

  const list = useMemo(
    () => buildNotifications(sessions, appliances, now, stored.state),
    [sessions, appliances, now, stored.state],
  );

  const { nextDueAt } = list;
  useEffect(() => {
    if (nextDueAt === null) return undefined;
    const timer = setTimeout(() => setNow(Date.now()), Math.max(nextDueAt - Date.now(), 0) + TICK_SLACK_MS);
    return () => clearTimeout(timer);
  }, [nextDueAt]);

  const markRead = useCallback((key: string) => markNotificationsRead([key]), []);
  const dismiss = useCallback((key: string) => dismissNotifications([key]), []);
  const markAllRead = useCallback(
    () => dismissNotifications(list.items.map((item) => item.key)),
    [list.items],
  );

  return { ...list, ready: stored.ready && stored.userId === userId, markRead, dismiss, markAllRead };
}
