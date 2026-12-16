import { useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApplianceEmptyState } from '@/components/appliances/ApplianceEmptyState';
import { ApplianceGridCard } from '@/components/appliances/ApplianceGridCard';
import { ApplianceSpotlight } from '@/components/appliances/ApplianceSpotlight';
import { Entrance } from '@/components/home/motion';
import { appliancesMotion, authColors, homeBlueShadows } from '@/constants/theme';
import {
  APPLIANCE_FILTERS,
  buildApplianceOverviews,
  filterApplianceOverviews,
  type ApplianceFilter,
} from '@/lib/appliance-overview';
import { useTabDockSpace } from '@/hooks/useTabDockSpace';
import type { Appliance, DiagnosisSession } from '@/types/home';

interface Props {
  items: Appliance[];
  /** Null until the diagnoses load; statuses and filters stay hidden until then. */
  sessions: DiagnosisSession[] | null;
  sessionsFailed: boolean;
  initialLoading: boolean;
  refreshing: boolean;
  error: string | null;
  onRefresh: () => void;
  onRetry: () => void;
  onSelect: (id: string) => void;
  onStartDiagnosis: (id: string) => void;
}

/** Screen side padding and grid gap (mockup `.screen`, `.dev-grid`). */
const SIDE = 24;
const GAP = 12;
const SPOTLIGHT_LIMIT = 5;
const SKELETON_CARDS = [0, 1, 2, 3];

function LoadingState() {
  return (
    <View accessibilityRole="progressbar" accessibilityLabel="Loading your appliances">
      <View className="mt-[24px] h-[380px] rounded-[32px] bg-auth-border" />
      <View className="mt-[24px] flex-row flex-wrap justify-between gap-y-[12px]">
        {SKELETON_CARDS.map((index) => (
          <View key={index} className="h-[200px] w-[48%] rounded-[24px] bg-auth-surface" style={homeBlueShadows.card} />
        ))}
      </View>
    </View>
  );
}

function ErrorState({ title, message, retryLabel, onRetry }: {
  title: string;
  message: string;
  retryLabel: string;
  onRetry: () => void;
}) {
  return (
    <View className="mt-[20px] gap-[4px] rounded-[22px] border border-details-error-border bg-auth-error-soft p-[16px]">
      <Text className="font-manrope-bold text-[15px] leading-[20px] text-auth-error">{title}</Text>
      <Text className="font-manrope-medium text-[13px] leading-[18px] text-auth-text">{message}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={retryLabel}
        onPress={onRetry}
        className="min-h-[44px] justify-center self-start"
      >
        <Text className="font-manrope-bold text-[14px] leading-[19px] text-auth-error">Retry</Text>
      </Pressable>
    </View>
  );
}

/**
 * The Appliances tab (approved mockup `appliances-combined.html`): title,
 * spotlight carousel, status filters and the illustrated grid, with skeleton,
 * empty and error states. There is no add button: appliances are saved by a
 * sticker scan or manual intake.
 */
export function ApplianceListView({
  items,
  sessions,
  sessionsFailed,
  initialLoading,
  refreshing,
  error,
  onRefresh,
  onRetry,
  onSelect,
  onStartDiagnosis,
}: Props) {
  const insets = useSafeAreaInsets();
  const dockSpace = useTabDockSpace();
  const { width } = useWindowDimensions();
  const [filter, setFilter] = useState<ApplianceFilter>('all');
  const known = sessions !== null;

  const overviews = useMemo(() => buildApplianceOverviews(items, sessions), [items, sessions]);
  const shown = known ? filterApplianceOverviews(overviews, filter) : overviews;
  const cardWidth = Math.floor((width - SIDE * 2 - GAP) / 2);

  const title = (
    <Entrance spec={appliancesMotion.entrance.header}>
      <View className="pt-[16px]">
        <Text accessibilityRole="header" className="font-manrope-bold text-[26px] leading-[32px] tracking-[-0.52px] text-auth-text">
          Appliances
        </Text>
        <Text className="mt-[4px] font-manrope-medium text-[13px] leading-[18px] text-auth-text-muted">
          Added automatically when you scan a sticker or enter details.
        </Text>
      </View>
    </Entrance>
  );

  const header = (
    <>
      {title}
      {error ? (
        <ErrorState title="Couldn’t load appliances" message={error} retryLabel="Retry loading appliances" onRetry={onRetry} />
      ) : null}
      {sessionsFailed && items.length > 0 ? (
        <ErrorState
          title="Couldn’t load diagnoses"
          message={known ? 'Statuses may be out of date.' : 'Statuses are unavailable. Your appliances are still here.'}
          retryLabel="Retry loading diagnoses"
          onRetry={onRetry}
        />
      ) : null}

      {/* Waits for the diagnoses: they decide which appliance leads. */}
      {overviews.length > 0 && !known && !sessionsFailed ? (
        <View className="mb-[12px] mt-[24px] h-[380px] rounded-[32px] bg-auth-border" />
      ) : overviews.length > 0 ? (
        <>
          <Entrance spec={appliancesMotion.entrance.spotlight}>
            <View className="mt-[12px]">
              <ApplianceSpotlight
                // A new order starts again from the first card.
                key={overviews.slice(0, SPOTLIGHT_LIMIT).map((item) => item.appliance.id).join()}
                items={overviews.slice(0, SPOTLIGHT_LIMIT)}
                known={known}
                onSelect={onSelect}
                onStartDiagnosis={onStartDiagnosis}
              />
            </View>
          </Entrance>

          {known ? (
            <Entrance spec={appliancesMotion.entrance.filters}>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={{ marginHorizontal: -SIDE }}
                contentContainerStyle={{ paddingHorizontal: SIDE, paddingTop: 16, paddingBottom: 20, gap: 8 }}
              >
                {APPLIANCE_FILTERS.map((option) => {
                  const selected = option.key === filter;
                  return (
                    <Pressable
                      key={option.key}
                      accessibilityRole="button"
                      accessibilityLabel={`Show ${option.label}`}
                      accessibilityState={{ selected }}
                      onPress={() => setFilter(option.key)}
                      className={`min-h-[44px] justify-center rounded-[14px] px-[16px] ${selected ? 'bg-auth-brand' : 'bg-auth-surface'}`}
                      style={homeBlueShadows.card}
                    >
                      <Text className={`font-manrope-bold text-[13px] leading-[18px] ${selected ? 'text-on-brand' : 'text-auth-text-secondary'}`}>
                        {option.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </Entrance>
          ) : null}
        </>
      ) : null}
    </>
  );

  return (
    <View className="flex-1 bg-auth-background" style={{ paddingTop: insets.top }}>
      {initialLoading ? (
        <View className="px-[24px]">
          {title}
          <LoadingState />
        </View>
      ) : error && items.length === 0 ? (
        <View className="px-[24px]">
          {title}
          <ErrorState title="Couldn’t load appliances" message={error} retryLabel="Retry loading appliances" onRetry={onRetry} />
        </View>
      ) : (
        <FlatList
          data={shown}
          numColumns={2}
          keyExtractor={(item) => item.appliance.id}
          renderItem={({ item }) => (
            <View style={{ width: cardWidth }}>
              <ApplianceGridCard item={item} known={known} onPress={() => onSelect(item.appliance.id)} />
            </View>
          )}
          columnWrapperStyle={{ gap: GAP }}
          contentContainerStyle={{ flexGrow: 1, paddingHorizontal: SIDE, paddingBottom: 32 + dockSpace, gap: GAP }}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              colors={[authColors.brand]}
              progressBackgroundColor={authColors.surface}
              tintColor={authColors.brand}
            />
          }
          ListHeaderComponent={header}
          ListEmptyComponent={
            items.length === 0 ? (
              <ApplianceEmptyState />
            ) : (
              <Text className="py-[24px] text-center font-manrope-medium text-[13.5px] leading-[20px] text-auth-text-muted">
                No appliances with this status.
              </Text>
            )
          }
        />
      )}
    </View>
  );
}
