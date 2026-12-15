import { useCallback, useState } from 'react';
import { useFocusEffect, useRouter } from 'expo-router';
import { HomeView } from '@/components/home/HomeView';
import { homeBlueMotion } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { useDeletedDiagnosisIds } from '@/hooks/useDeletedDiagnosisIds';
import { useHomeData } from '@/hooks/useHomeData';
import { useLoopingValue } from '@/hooks/useLoopingValue';
import { useNotifications } from '@/hooks/useNotifications';
import { getApplianceIconKind } from '@/lib/appliance-card';
import { removeDeletedDiagnoses } from '@/lib/diagnosis-deletion';
import { getGreetingLine, getHomeStats } from '@/lib/home-stats';

export default function Home() {
  const router = useRouter();
  const { user } = useAuth();
  const { appliances, diagnoses, diagnosisTotal, refresh } = useHomeData();
  const [now, setNow] = useState(() => new Date());
  // One breathing loop drives the LIVE dot and the current timeline step.
  const breath = useLoopingValue({ half: homeBlueMotion.halo.half, rest: 0 });

  useFocusEffect(
    useCallback(() => {
      setNow(new Date());
    }, []),
  );

  // The dial opens the scanner, which also offers manual entry.
  const openScan = useCallback(() => router.push('/scan'), [router]);
  const openDiagnosis = useCallback((id: string) => router.push(`/diagnose/${id}`), [router]);
  const openNotifications = useCallback(() => router.push('/notifications'), [router]);

  const sessions = removeDeletedDiagnoses(diagnoses.items, useDeletedDiagnosisIds());
  // The bell's number: unread notifications, counted once the saved read state is loaded.
  const notifications = useNotifications(diagnoses.error ? [] : sessions, appliances.items);
  const unreadCount = notifications.ready && !diagnoses.loading ? notifications.unreadCount : 0;
  const activeDiagnosis = sessions.find((session) => session.status === 'OPEN') ?? null;
  const activeAppliance = appliances.items.find((appliance) => appliance.id === activeDiagnosis?.applianceId);
  const stats =
    !diagnoses.loading && !diagnoses.error && diagnosisTotal !== null ? getHomeStats(sessions, diagnosisTotal) : null;

  return (
    <HomeView
      greeting={getGreetingLine(now, user?.username)}
      stats={stats}
      session={activeDiagnosis}
      artKind={activeAppliance ? getApplianceIconKind(activeAppliance) : 'plug'}
      loading={diagnoses.loading}
      error={diagnoses.error}
      breath={breath}
      unreadCount={unreadCount}
      onDiagnose={openScan}
      onOpenNotifications={openNotifications}
      onResume={openDiagnosis}
      onRetry={refresh}
    />
  );
}
