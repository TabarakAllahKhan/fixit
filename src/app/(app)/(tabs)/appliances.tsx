import { useCallback, useEffect } from 'react';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { ApplianceListView } from '@/components/appliances/ApplianceListView';
import { useApplianceActivity } from '@/hooks/useApplianceActivity';
import { useApplianceKinds } from '@/hooks/useApplianceKinds';
import { useAppliances } from '@/hooks/useAppliances';

export default function Appliances() {
  const router = useRouter();
  const params = useLocalSearchParams<{ created?: string }>();
  const createdId = Array.isArray(params.created) ? params.created[0] : params.created;
  const { items, initialLoading, refreshing, error, refresh } = useAppliances();
  const { sessions, failed: sessionsFailed, reload: reloadSessions } = useApplianceActivity();
  // The list response has no picture guess; read it as Appliance details does.
  const pictured = useApplianceKinds(items, sessions);

  // Phase 3 registers `appliances/[id]`; rows already point at that route.
  const openDetail = useCallback((id: string) => router.push(`/appliances/${id}` as Href), [router]);
  const startDiagnosis = useCallback(
    (id: string) => router.push({ pathname: '/diagnose/new', params: { applianceId: id } } as Href),
    [router],
  );
  const refreshAll = useCallback(() => {
    refresh();
    reloadSessions();
  }, [refresh, reloadSessions]);

  // A successful create navigates here with the new record's id. Reuse the
  // refresh from useAppliances so the list is guaranteed to show it.
  useEffect(() => {
    if (createdId) void refresh();
  }, [createdId, refresh]);

  return (
    <ApplianceListView
      items={pictured}
      sessions={sessions}
      sessionsFailed={sessionsFailed}
      initialLoading={initialLoading}
      refreshing={refreshing}
      error={error}
      onRefresh={refreshAll}
      onRetry={refreshAll}
      onSelect={openDetail}
      onStartDiagnosis={startDiagnosis}
    />
  );
}
