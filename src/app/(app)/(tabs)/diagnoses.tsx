import { useCallback, useMemo, useState } from 'react';
import { RefreshControl, SectionList, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { StatusBarFade } from '@/components/appliances/DetailsHeader';
import { DetailsIcon } from '@/components/appliances/DetailsIcon';
import { FocusedStatusBar } from '@/components/auth/FocusedStatusBar';
import { DeleteDiagnosisDialog } from '@/components/diagnoses/DeleteDiagnosisDialog';
import { DiagnosesHeader, SpotlightAppliance } from '@/components/diagnoses/DiagnosesHeader';
import { DiagnosesEmpty, DiagnosesError, DiagnosesLoading } from '@/components/diagnoses/DiagnosesStates';
import { TimelineCard } from '@/components/diagnoses/TimelineCard';
import { authColors, fontFamily } from '@/constants/theme';
import { useDeleteDiagnosis } from '@/hooks/useDeleteDiagnosis';
import { useDeletedDiagnosisIds } from '@/hooks/useDeletedDiagnosisIds';
import { useDiagnosisHistory } from '@/hooks/useDiagnosisHistory';
import { useTabDockSpace } from '@/hooks/useTabDockSpace';
import { removeDeletedDiagnoses } from '@/lib/diagnosis-deletion';
import { buildDiagnosisOverview, searchDiagnoses } from '@/lib/diagnosis-overview';

/**
 * Diagnoses tab: the most recently active appliance, then every in-progress
 * diagnosis with all past ones beneath. Search filters both on this screen.
 */
export default function Diagnoses() {
  const router = useRouter();
  const { history, refresh } = useDiagnosisHistory();
  const dockSpace = useTabDockSpace();
  const openDiagnosis = useCallback((id: string) => router.push(`/diagnose/${id}`), [router]);
  const deletion = useDeleteDiagnosis();
  const deletedIds = useDeletedDiagnosisIds();
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');
  const items = useMemo(() => removeDeletedDiagnoses(history.items, deletedIds), [history.items, deletedIds]);
  const { spotlight, inProgress, past } = useMemo(
    () => buildDiagnosisOverview(items, history.appliances),
    [items, history.appliances],
  );
  const sections = useMemo(
    () =>
      [
        { title: 'In progress', data: searchDiagnoses(inProgress, query) },
        { title: 'Past', data: searchDiagnoses(past, query) },
      ].filter((section) => section.data.length > 0),
    [inProgress, past, query],
  );
  const toggleSearch = () => {
    setSearching((open) => !open);
    setQuery('');
  };
  // Pull-to-refresh only while a list is already on screen; the first load shows the spinner.
  const refreshing = history.loading && items.length > 0;

  return (
    <View className="flex-1 bg-auth-background">
      <FocusedStatusBar />
      <SectionList
        sections={sections}
        keyExtractor={(entry) => entry.session.id}
        stickySectionHeadersEnabled={false}
        // Every card picture loops, so keep fewer off-screen cards mounted than the default.
        windowSize={7}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 32 + dockSpace }}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={authColors.brand} colors={[authColors.brand]} />
        }
        ListHeaderComponent={
          <>
            <DiagnosesHeader title="Diagnoses" onSearch={toggleSearch}>
              {spotlight ? <SpotlightAppliance spotlight={spotlight} /> : null}
            </DiagnosesHeader>
            <View className="-mt-[28px] min-h-[28px] rounded-t-[28px] bg-auth-background px-[24px] pt-[20px]">
              {searching ? (
                <View className="mb-[12px] h-[48px] flex-row items-center gap-[8px] rounded-[16px] border-[1.5px] border-auth-border bg-auth-surface px-[14px]">
                  <DetailsIcon name="search" color={authColors.textMuted} size={20} />
                  <TextInput
                    accessibilityLabel="Search problems, appliances, codes"
                    placeholder="Search problems, appliances, codes"
                    placeholderTextColor={authColors.textMuted}
                    value={query}
                    onChangeText={setQuery}
                    autoFocus
                    returnKeyType="search"
                    style={{ flex: 1, minWidth: 0, height: 44, padding: 0, fontFamily: fontFamily.medium, fontSize: 14, color: authColors.textPrimary }}
                  />
                </View>
              ) : null}
            </View>
          </>
        }
        renderSectionHeader={({ section }) => (
          <View className="min-h-[44px] flex-row items-center gap-[8px] px-[24px]">
            <Text accessibilityRole="header" className="font-manrope-bold text-[16px] leading-[22px] text-auth-text">
              {section.title}
            </Text>
            <Text className="font-manrope-semibold text-[12px] leading-[16px] text-auth-text-muted">{section.data.length}</Text>
          </View>
        )}
        renderItem={({ item }) => (
          <View className="px-[24px] pb-[10px]">
            <TimelineCard entry={item} onPress={openDiagnosis} onDelete={deletion.openConfirm} />
          </View>
        )}
        ListEmptyComponent={
          <View className="px-[24px]">
            {spotlight ? (
              <Text accessibilityLiveRegion="polite" className="text-center font-manrope-medium text-[13.5px] leading-[20px] text-auth-text-secondary">
                No diagnoses match your search.
              </Text>
            ) : history.loading ? (
              <DiagnosesLoading />
            ) : history.error ? (
              <DiagnosesError message={history.error} onRetry={refresh} />
            ) : (
              <DiagnosesEmpty />
            )}
          </View>
        }
      />
      <StatusBarFade />
      <DeleteDiagnosisDialog controller={deletion} />
    </View>
  );
}
