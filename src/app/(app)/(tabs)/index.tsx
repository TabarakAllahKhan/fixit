import { useCallback, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useFocusEffect, useRouter, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SafeAreaView } from '@/components/auth/AnimatedView';
import { DiagnosisDeletion } from '@/components/diagnosis/DiagnosisDeletion';
import { ActiveDiagnosisCard } from '@/components/home/ActiveDiagnosisCard';
import { HeaderTint } from '@/components/home/HeaderTint';
import { HomeHeader } from '@/components/home/HomeHeader';
import { PastDiagnosisSection } from '@/components/home/PastDiagnosisSection';
import { QuickActions } from '@/components/home/QuickActions';
import { ScanHero } from '@/components/home/ScanHero';
import { StartByIssue } from '@/components/home/StartByIssue';
import { Entrance } from '@/components/home/motion';
import { homeMotion } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { useDeleteDiagnosis } from '@/hooks/useDeleteDiagnosis';
import { useDeletedDiagnosisIds } from '@/hooks/useDeletedDiagnosisIds';
import { useHomeData } from '@/hooks/useHomeData';
import { useLoopingValue } from '@/hooks/useLoopingValue';
import { removeDeletedDiagnoses } from '@/lib/diagnosis-deletion';
import { getGreeting } from '@/lib/home-presentation';
import { selectPastDiagnoses } from '@/lib/past-diagnoses';
import type { SymptomStarterKey } from '@/lib/symptom-starters';

export default function Home() {
  const router = useRouter();
  const { user } = useAuth();
  const { diagnoses, refresh } = useHomeData();
  const [greeting, setGreeting] = useState(() => getGreeting());
  const insets = useSafeAreaInsets();
  // One breathing loop drives the IN PROGRESS dots on the screen.
  const breath = useLoopingValue({ half: homeMotion.dot.half, rest: 0 });

  useFocusEffect(
    useCallback(() => {
      setGreeting(getGreeting());
    }, []),
  );

  const openScan = useCallback(() => router.push('/scan'), [router]);
  const openManualIntake = useCallback(() => router.push('/diagnose/new'), [router]);
  // Symptom starter: only a known key travels in the link; the form owns the text.
  const openStarter = useCallback(
    (starter: SymptomStarterKey) => router.push({ pathname: '/diagnose/new', params: { starter } }),
    [router],
  );
  const openDiagnosis = useCallback((id: string) => router.push(`/diagnose/${id}`), [router]);
  // The Diagnoses tab is a placeholder route until its page is designed.
  const openDiagnoses = useCallback(() => router.navigate('/diagnoses' as Href), [router]);
  const openProfile = useCallback(() => router.navigate('/profile'), [router]);

  const deletion = useDeleteDiagnosis();
  const menuId = deletion.stage.step === 'menu' ? deletion.stage.id : null;
  const sessions = removeDeletedDiagnoses(diagnoses.items, useDeletedDiagnosisIds());

  const activeDiagnosis = sessions.find((session) => session.status === 'OPEN') ?? null;
  const pastDiagnoses = selectPastDiagnoses(sessions, activeDiagnosis?.id ?? null);

  return (
    <View className="flex-1 bg-background">
      <HeaderTint height={insets.top + 112} />
      {/* The floating tab dock sits below this screen and owns the bottom inset. */}
      <SafeAreaView className="flex-1" edges={['top', 'left', 'right']}>
        <ScrollView contentContainerClassName="gap-6 px-6 pb-8 pt-2" showsVerticalScrollIndicator={false}>
          <View className="gap-4">
            <Entrance spec={homeMotion.entrance.header}>
              <HomeHeader user={user} greeting={greeting} onOpenProfile={openProfile} />
            </Entrance>
            <Entrance spec={homeMotion.entrance.hero}>
              <ScanHero onScan={openScan} />
            </Entrance>
            <QuickActions onScan={openScan} onEnterDetails={openManualIntake} />
          </View>
          <Entrance spec={homeMotion.entrance.active}>
            <ActiveDiagnosisCard
              session={activeDiagnosis}
              loading={diagnoses.loading}
              error={diagnoses.error}
              breath={breath}
              onResume={openDiagnosis}
              onRetry={refresh}
              onMore={deletion.openMenu}
              menuOpen={menuId !== null && menuId === activeDiagnosis?.id}
            />
          </Entrance>
          <Entrance spec={homeMotion.entrance.past}>
            <PastDiagnosisSection
              section={diagnoses}
              items={pastDiagnoses}
              onSelect={openDiagnosis}
              onSeeAll={openDiagnoses}
              onRetry={refresh}
              onMore={deletion.openMenu}
              menuId={menuId}
            />
          </Entrance>
          <Entrance spec={homeMotion.entrance.issues}>
            <StartByIssue onSelect={openStarter} />
          </Entrance>
        </ScrollView>
      </SafeAreaView>
      <DiagnosisDeletion controller={deletion} />
    </View>
  );
}
