import { useCallback } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, View } from 'react-native';
import { useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { DiagnosisDeletion } from '@/components/diagnosis/DiagnosisDeletion';
import { DiagnosisHistoryCard } from '@/components/home/DiagnosisHistoryCard';
import { HomeMessageCard } from '@/components/home/HomeMessageCard';
import { colors } from '@/constants/theme';
import { useDeleteDiagnosis } from '@/hooks/useDeleteDiagnosis';
import { useDeletedDiagnosisIds } from '@/hooks/useDeletedDiagnosisIds';
import { useDiagnosisHistory } from '@/hooks/useDiagnosisHistory';
import { useTabDockSpace } from '@/hooks/useTabDockSpace';
import { removeDeletedDiagnoses } from '@/lib/diagnosis-deletion';

/**
 * Diagnosis history for the signed-in user (newest first), using the same
 * `GET /diagnosis` list as Home. Row styling is Home's card, pending a dedicated design.
 */
export default function Diagnoses() {
  const router = useRouter();
  const { history, refresh } = useDiagnosisHistory();
  const dockSpace = useTabDockSpace();
  const openDiagnosis = useCallback((id: string) => router.push(`/diagnose/${id}`), [router]);
  const deletion = useDeleteDiagnosis();
  const menuId = deletion.stage.step === 'menu' ? deletion.stage.id : null;
  const items = removeDeletedDiagnoses(history.items, useDeletedDiagnosisIds());
  // Pull-to-refresh only while a list is already on screen; the first load shows the spinner.
  const refreshing = history.loading && items.length > 0;

  return (
    <View className="flex-1 bg-background">
      {history.loading && items.length === 0 ? (
        <View
          accessibilityRole="progressbar"
          accessibilityLabel="Loading your diagnoses"
          className="flex-1 items-center justify-center"
        >
          <ActivityIndicator color={colors.brand} />
        </View>
      ) : (
        <FlatList
          data={items}
          extraData={menuId}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => (
            <DiagnosisHistoryCard
              item={item}
              onPress={openDiagnosis}
              onMore={deletion.openMenu}
              menuOpen={menuId === item.id}
            />
          )}
          ItemSeparatorComponent={() => <View className="h-3" />}
          contentContainerClassName="px-6 pt-4"
          contentContainerStyle={{ paddingBottom: 32 + dockSpace }}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.brand} colors={[colors.brand]} />
          }
          ListEmptyComponent={
            history.error ? (
              <HomeMessageCard
                title="Couldn’t load your diagnoses"
                body={history.error}
                clampBody
                action={{
                  label: 'Retry',
                  accessibilityLabel: 'Retry loading diagnoses',
                  onPress: refresh,
                  variant: 'link',
                }}
              />
            ) : (
              <HomeMessageCard
                title="No diagnoses yet"
                body="Start a scan or enter details and your diagnoses will be listed here."
                icon={<Ionicons name="clipboard-outline" size={20} color={colors.brand} />}
              />
            )
          }
        />
      )}
      <DiagnosisDeletion controller={deletion} />
    </View>
  );
}
