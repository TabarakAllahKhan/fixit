import { useCallback } from 'react';
import { useRouter } from 'expo-router';
import { NotificationsView } from '@/components/notifications/NotificationsView';
import { useDeletedDiagnosisIds } from '@/hooks/useDeletedDiagnosisIds';
import { useHomeData } from '@/hooks/useHomeData';
import { useNotifications } from '@/hooks/useNotifications';
import { removeDeletedDiagnoses } from '@/lib/diagnosis-deletion';
import type { NotificationItem } from '@/lib/notifications';

export default function Notifications() {
  const router = useRouter();
  const { appliances, diagnoses, refresh } = useHomeData();
  const deleted = useDeletedDiagnosisIds();
  const sessions = removeDeletedDiagnoses(diagnoses.items, deleted);
  const notifications = useNotifications(sessions, appliances.items);
  const { dismiss, markAllRead } = notifications;

  const goBack = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }, [router]);

  // Opening a notification picks it up, so its card leaves the list (it fades out
  // while the diagnosis opens).
  const open = useCallback(
    (item: NotificationItem) => {
      dismiss(item.key);
      router.push(`/diagnose/${item.sessionId}`);
    },
    [dismiss, router],
  );

  return (
    <NotificationsView
      list={notifications}
      loading={diagnoses.loading || !notifications.ready}
      error={diagnoses.error}
      onBack={goBack}
      onMarkAllRead={markAllRead}
      onOpen={open}
      onRetry={refresh}
    />
  );
}
