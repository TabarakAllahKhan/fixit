import { useCallback, useState } from 'react';
import { Alert, ScrollView, StyleSheet } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ActiveDiagnosisCard } from '@/components/home/ActiveDiagnosisCard';
import { ApplianceSection } from '@/components/home/ApplianceSection';
import { HomeHeader } from '@/components/home/HomeHeader';
import { RecentDiagnosisSection } from '@/components/home/RecentDiagnosisSection';
import { ScanHero } from '@/components/home/ScanHero';
import { colors, spacing } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { useHomeData } from '@/hooks/useHomeData';
import { startApplianceDeletion, type DeleteConfirmation } from '@/lib/appliance-deletion';
import { getGreeting } from '@/lib/home-presentation';
import type { Appliance } from '@/types/home';

/** Resolves true only on an explicit confirm tap; dismissing counts as cancel. */
function confirmDeletion({ title, message, confirmLabel }: DeleteConfirmation): Promise<boolean> {
  return new Promise((resolve) => {
    Alert.alert(
      title,
      message,
      [
        { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
        { text: confirmLabel, style: 'destructive', onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}

function showDeletionFailure(message: string, retry: () => void): void {
  Alert.alert('Couldn’t delete appliance', message, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Try again', onPress: retry },
  ]);
}

export default function Home() {
  const router = useRouter();
  const { user } = useAuth();
  const { appliances, diagnoses, refresh, deleteAppliance, deletingIds } = useHomeData();
  const [greeting, setGreeting] = useState(() => getGreeting());

  useFocusEffect(
    useCallback(() => {
      setGreeting(getGreeting());
    }, []),
  );

  const openScan = useCallback(() => router.push('/scan'), [router]);
  const openAddAppliance = useCallback(() => router.push('/appliances/new'), [router]);
  const openManualIntake = useCallback(() => router.push('/diagnose/new'), [router]);
  const openAppliances = useCallback(() => router.push('/appliances'), [router]);
  const openDiagnosis = useCallback((id: string) => router.push(`/diagnose/${id}`), [router]);
  const openProfile = useCallback(() => router.push('/profile'), [router]);
  const requestDelete = useCallback(
    (appliance: Appliance) => {
      if (deletingIds.has(appliance.id)) return;
      void startApplianceDeletion(appliance, {
        confirm: confirmDeletion,
        remove: deleteAppliance,
        onFailure: showDeletionFailure,
      });
    },
    [deleteAppliance, deletingIds],
  );

  const activeDiagnosis = diagnoses.items.find((session) => session.status === 'OPEN') ?? null;

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right', 'bottom']}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <HomeHeader user={user} greeting={greeting} onOpenProfile={openProfile} />
        <ScanHero onScan={openScan} onEnterDetails={openManualIntake} />
        <ActiveDiagnosisCard
          session={activeDiagnosis}
          loading={diagnoses.loading}
          error={diagnoses.error}
          onResume={openDiagnosis}
          onRetry={refresh}
        />
        <ApplianceSection
          section={appliances}
          deletingIds={deletingIds}
          onAdd={openAddAppliance}
          onSeeAll={openAppliances}
          onRetry={refresh}
          onDelete={requestDelete}
        />
        <RecentDiagnosisSection section={diagnoses} onSelect={openDiagnosis} onRetry={refresh} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  content: {
    paddingHorizontal: spacing.screen,
    paddingTop: spacing.md,
    paddingBottom: spacing.xxl,
  },
});
