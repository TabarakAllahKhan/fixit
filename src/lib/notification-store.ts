import { File, Paths } from 'expo-file-system';
import {
  EMPTY_NOTIFICATION_STATE,
  addToState,
  notificationFileName,
  parseNotificationState,
  type NotificationState,
} from '@/lib/notifications';

/*
 * Which notifications this phone has read or cleared. One small JSON file per
 * account in the app's document folder (never tokens, never secure store).
 * Where the file cannot be used (web) it silently keeps the state in memory.
 */

export interface StoredNotifications {
  userId: string | null;
  ready: boolean;
  state: NotificationState;
}

let current: StoredNotifications = { userId: null, ready: false, state: EMPTY_NOTIFICATION_STATE };
const listeners = new Set<() => void>();

function emit(next: StoredNotifications): void {
  current = next;
  listeners.forEach((listener) => listener());
}

export function getStoredNotifications(): StoredNotifications {
  return current;
}

export function subscribeStoredNotifications(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function fileFor(userId: string | null): File | null {
  const name = notificationFileName(userId);
  if (!name) return null;
  try {
    return new File(Paths.document, name);
  } catch {
    return null;
  }
}

/** Loads the saved state for an account (or an empty one when signed out). */
export async function loadStoredNotifications(userId: string | null): Promise<void> {
  if (current.userId === userId && current.ready) return;
  emit({ userId, ready: false, state: EMPTY_NOTIFICATION_STATE });

  let state = EMPTY_NOTIFICATION_STATE;
  try {
    const file = fileFor(userId);
    if (file?.exists) state = parseNotificationState(await file.text());
  } catch {
    state = EMPTY_NOTIFICATION_STATE;
  }
  // The account may have changed while the file was being read.
  if (current.userId === userId) emit({ userId, ready: true, state });
}

function persist(userId: string | null, state: NotificationState): void {
  try {
    fileFor(userId)?.write(JSON.stringify(state));
  } catch {
    // Not saved: the state still holds for this app run.
  }
}

function update(field: 'read' | 'dismissed', keys: readonly string[]): void {
  if (keys.length === 0 || !current.ready) return;
  const state = addToState(current.state, field, keys);
  emit({ ...current, state });
  persist(current.userId, state);
}

export function markNotificationsRead(keys: readonly string[]): void {
  update('read', keys);
}

/** "Mark all read": the notifications are removed from the list. */
export function dismissNotifications(keys: readonly string[]): void {
  update('dismissed', keys);
}
