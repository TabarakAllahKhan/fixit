import { ActivityIndicator, FlatList, RefreshControl, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Stack, useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { ApplianceSessionCard } from '@/components/appliances/ApplianceSessionCard';
import { ApplianceUnavailable } from '@/components/appliances/ApplianceUnavailable';
import { ScreenHeader } from '@/components/appliances/ScreenHeader';
import { DiagnosisDeletion } from '@/components/diagnosis/DiagnosisDeletion';
import { PressableScale } from '@/components/home/motion';
import { colors } from '@/constants/theme';
import { useApplianceHistory } from '@/hooks/useApplianceHistory';
import { useDeleteDiagnosis } from '@/hooks/useDeleteDiagnosis';
import { useDeletedDiagnosisIds } from '@/hooks/useDeletedDiagnosisIds';
import { formatDiagnosisCount } from '@/lib/appliance-diagnoses';
import { removeDeletedDiagnoses } from '@/lib/diagnosis-deletion';
import type { DiagnosisSession } from '@/types/home';

function Block({ className }: { className: string }) {
  return <View className={`bg-border ${className}`} />;
}

function HistorySkeleton() {
  return (
    <View accessibilityRole="progressbar" accessibilityLabel="Loading diagnosis history" className="gap-3 px-6 pt-2">
      {[0, 1, 2, 3].map((index) => (
        <View key={index} className="gap-2.5 rounded-card border border-border bg-surface p-4">
          <Block className="h-[22px] w-24 rounded-pill" />
          <Block className="h-3.5 w-60 rounded-badge" />
          <Block className="h-3.5 w-40 rounded-badge" />
        </View>
      ))}
    </View>
  );
}

/**
 * Every session of one appliance, 20 per page, most recent activity first.
 * Rows are summaries; the chat loads its own messages when opened.
 */
export default function ApplianceHistory() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const applianceId = Array.isArray(id) ? id[0] : id;
  const router = useRouter();
  const { state, appliance, loadMore, refresh, retry } = useApplianceHistory(applianceId);

  // A delete shifts the paging and the total, so the first page is read again.
  const deletion = useDeleteDiagnosis({ onDeleted: refresh });
  const menuId = deletion.stage.step === 'menu' ? deletion.stage.id : null;
  const items = removeDeletedDiagnoses(state.items, useDeletedDiagnosisIds());

  const openSession = (sessionId: string) => router.push(`/diagnose/${encodeURIComponent(sessionId)}` as Href);
  const startDiagnosis = () =>
    router.push({ pathname: '/diagnose/new', params: { applianceId: applianceId ?? '' } } as Href);

  let body;
  if (state.unavailable) {
    body = <ApplianceUnavailable onBack={() => router.replace('/appliances')} />;
  } else if (state.loading) {
    body = <HistorySkeleton />;
  } else if (state.error && state.items.length === 0) {
    body = (
      <View className="flex-1 items-center justify-center gap-3 px-8 pb-24">
        <Ionicons name="warning-outline" size={32} color={colors.errorStrong} />
        <Text className="text-center font-manrope-bold text-section-title text-error-strong">
          Couldn’t load diagnoses
        </Text>
        <Text className="text-center font-manrope-medium text-body text-secondary">{state.error}</Text>
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel="Try loading the history again"
          onPress={retry}
          className="h-11 flex-row items-center justify-center gap-2 rounded-pill border border-error-strong bg-surface px-6"
        >
          <Ionicons name="refresh" size={16} color={colors.errorStrong} />
          <Text className="font-manrope-bold text-body text-error-strong">Try again</Text>
        </PressableScale>
      </View>
    );
  } else {
    const summary = appliance
      ? [appliance.brand, appliance.modelNumber].filter(Boolean).join(' · ')
      : 'This appliance';
    body = (
      <FlatList<DiagnosisSession>
        data={items}
        extraData={menuId}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <ApplianceSessionCard
            session={item}
            onPress={openSession}
            onMore={deletion.openMenu}
            menuOpen={menuId === item.id}
          />
        )}
        contentContainerClassName="gap-3 px-6 pb-8 pt-2"
        showsVerticalScrollIndicator={false}
        onEndReachedThreshold={0.4}
        onEndReached={() => void loadMore()}
        refreshControl={
          <RefreshControl
            refreshing={state.refreshing}
            onRefresh={refresh}
            colors={[colors.brand]}
            progressBackgroundColor={colors.surface}
            tintColor={colors.brand}
          />
        }
        ListHeaderComponent={
          <View className="mb-1 min-h-11 flex-row items-center gap-3">
            <View className="h-10 w-10 items-center justify-center rounded-badge bg-brand-soft">
              <Ionicons name="cube-outline" size={20} color={colors.brand} />
            </View>
            <View className="min-w-0 flex-1">
              <Text numberOfLines={1} className="font-manrope-bold text-card-title text-primary">
                {summary}
              </Text>
              <Text className="font-manrope-medium text-caption text-secondary">
                Newest activity first · {formatDiagnosisCount(state.total)}
              </Text>
            </View>
          </View>
        }
        ListEmptyComponent={
          <View className="items-center gap-2 rounded-card border border-border bg-surface px-6 py-7">
            <Text className="font-manrope-bold text-section-title text-primary">No diagnoses yet</Text>
            <Text className="text-center font-manrope-medium text-body-sm text-secondary">
              Start a diagnosis for this appliance and it will show up here.
            </Text>
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel="Start new diagnosis"
              onPress={startDiagnosis}
              className="mt-2 h-11 items-center justify-center rounded-pill bg-brand px-6"
            >
              <Text className="font-manrope-bold text-body text-on-brand">Start new diagnosis</Text>
            </PressableScale>
          </View>
        }
        ListFooterComponent={
          <View className="min-h-16 items-center justify-center">
            {state.loadingMore ? (
              <View accessibilityLiveRegion="polite" className="flex-row items-center gap-2.5">
                <ActivityIndicator size="small" color={colors.brand} />
                <Text className="font-manrope-semibold text-body-sm text-secondary">Loading more…</Text>
              </View>
            ) : state.moreError ? (
              <PressableScale
                accessibilityRole="button"
                accessibilityLabel="Retry loading more diagnoses"
                onPress={() => void loadMore()}
                className="h-11 flex-row items-center justify-center gap-2 rounded-pill border border-brand px-5"
              >
                <Ionicons name="refresh" size={16} color={colors.brand} />
                <Text className="font-manrope-bold text-body-sm text-brand">Retry loading more</Text>
              </PressableScale>
            ) : null}
          </View>
        }
      />
    );
  }

  return (
    <View className="flex-1 bg-background">
      <Stack.Screen options={{ headerShown: false }} />
      <ScreenHeader title="Diagnosis history" fallbackHref={`/appliances/${encodeURIComponent(applianceId ?? '')}` as Href} />
      {body}
      <DiagnosisDeletion controller={deletion} />
    </View>
  );
}
