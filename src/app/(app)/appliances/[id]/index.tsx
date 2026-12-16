import { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApplianceStatsCard } from '@/components/appliances/ApplianceStatsCard';
import { ApplianceUnavailable } from '@/components/appliances/ApplianceUnavailable';
import { DeleteApplianceModal } from '@/components/appliances/DeleteApplianceModal';
import { DetailsHeader, DetailsHero, StatusBarFade } from '@/components/appliances/DetailsHeader';
import { DetailsIcon } from '@/components/appliances/DetailsIcon';
import { DetailsSessionCard } from '@/components/appliances/DetailsSessionCard';
import { AppIconImage } from '@/components/auth/AppIconImage';
import { AuthIcon } from '@/components/auth/AuthIcon';
import { FocusedStatusBar } from '@/components/auth/FocusedStatusBar';
import { PressableScale } from '@/components/home/motion';
import { authColors, authShadows, detailsShadows, homeBlueShadows } from '@/constants/theme';
import { useApplianceDetails } from '@/hooks/useApplianceDetails';
import {
  formatDeleteWarning,
  formatDiagnosisCount,
  getSessionState,
  shouldShowViewAll,
} from '@/lib/appliance-diagnoses';
import { describeAppliance } from '@/lib/appliance-deletion';
import { formatActivityDate, getAppliancePictureKind } from '@/lib/appliance-summary';
import { formatSessionDate } from '@/lib/home-presentation';

/** The mockup's `.sec` heading. */
const HEADING = 'font-manrope-bold text-[16px] leading-[22px] text-auth-text';

function Block({ className }: { className: string }) {
  return <View className={`bg-auth-border ${className}`} />;
}

/** Loading placeholders in the shape of the stats card, CTA and diagnosis cards. */
function DetailsSkeleton() {
  return (
    <View accessibilityRole="progressbar" accessibilityLabel="Loading appliance">
      <View className="h-[112px] justify-center gap-[16px] rounded-[22px] bg-auth-surface px-[16px]" style={homeBlueShadows.card}>
        <View className="flex-row gap-[10px]">
          {[0, 1, 2].map((index) => (
            <View key={index} className="flex-1 gap-[8px]">
              <Block className="h-[10px] w-[48px] rounded-badge" />
              <Block className="h-[16px] w-[64px] rounded-badge" />
            </View>
          ))}
        </View>
        <Block className="h-[14px] w-[180px] rounded-badge" />
      </View>
      <Block className="mt-[16px] h-[56px] rounded-[18px]" />
      <Block className="mb-[12px] mt-[24px] h-[20px] w-[160px] rounded-badge" />
      {[0, 1, 2].map((index) => (
        <View key={index} className="mb-[10px] h-[76px] flex-row items-center gap-[12px] rounded-[20px] bg-auth-surface px-[12px]">
          <Block className="h-[40px] w-[40px] rounded-[13px]" />
          <View className="flex-1 gap-[8px]">
            <Block className="h-[14px] w-[96px] rounded-badge" />
            <Block className="h-[14px] w-[190px] rounded-badge" />
          </View>
        </View>
      ))}
    </View>
  );
}

/** Red "couldn't load" card with a retry (mockup `.ad-err`). */
function ErrorCard({
  title,
  message,
  retryLabel,
  onRetry,
}: {
  title: string;
  message: string;
  retryLabel: string;
  onRetry: () => void;
}) {
  return (
    <View className="items-center gap-[8px] rounded-[22px] border border-details-error-border bg-auth-error-soft p-[22px]">
      <View className="h-[48px] w-[48px] items-center justify-center rounded-full bg-auth-surface">
        <AuthIcon name="alert" color={authColors.error} size={24} />
      </View>
      <Text className="text-center font-manrope-bold text-[16px] leading-[22px] text-auth-error">{title}</Text>
      <Text className="text-center font-manrope-medium text-[13.5px] leading-[20px] text-auth-text">{message}</Text>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={retryLabel}
        onPress={onRetry}
        className="mt-[6px] min-h-[44px] flex-row items-center justify-center gap-[8px] rounded-full border-[1.5px] border-auth-error bg-auth-surface px-[20px]"
      >
        <DetailsIcon name="refresh" color={authColors.error} size={18} />
        <Text className="font-manrope-bold text-[14px] leading-[19px] text-auth-error">Try again</Text>
      </PressableScale>
    </View>
  );
}

/**
 * Appliance Details (approved mockup `appliance-details.html`): the appliance
 * hero, saved/total/last activity, Start new diagnosis, the five most recent
 * sessions (newest activity first), View all history and Delete. Sessions are
 * grouped by this appliance's database id only.
 */
export default function ApplianceDetails() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const applianceId = Array.isArray(id) ? id[0] : id;
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { state, reload, remove, deleting } = useApplianceDetails(applianceId);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const goToAppliances = () => router.replace('/appliances');
  const openSession = (sessionId: string) => router.push(`/diagnose/${encodeURIComponent(sessionId)}` as Href);
  const startDiagnosis = () =>
    router.push({ pathname: '/diagnose/new', params: { applianceId: applianceId ?? '' } } as Href);
  const openHistory = () => router.push(`/appliances/${encodeURIComponent(applianceId ?? '')}/history` as Href);

  async function confirmDelete(): Promise<void> {
    setDeleteError(null);
    const outcome = await remove();
    if (outcome.status === 'deleted') {
      setConfirmOpen(false);
      goToAppliances();
    } else if (outcome.status === 'failed') {
      setDeleteError(outcome.message);
    }
  }

  let hero;
  let body;
  if (state.status === 'loading') {
    body = <DetailsSkeleton />;
  } else if (state.status === 'unavailable') {
    body = <ApplianceUnavailable onBack={goToAppliances} />;
  } else if (state.status === 'error') {
    body = (
      <ErrorCard
        title="Couldn’t load this appliance"
        message={state.message}
        retryLabel="Try loading the appliance again"
        onRetry={reload}
      />
    );
  } else {
    const { appliance, sessions, total, sessionsError } = state;
    const states = sessions.map(getSessionState);
    // Without the list there is no count or last activity to show: "—", never 0.
    const saved = formatSessionDate(appliance.createdAt) || '—';
    const last = formatActivityDate(sessions[0]?.updatedAt);
    const viewAll = shouldShowViewAll(total, sessions.length);

    hero = (
      <DetailsHero
        kind={getAppliancePictureKind(
          appliance,
          sessions.map((session) => session.symptom),
        )}
        brand={appliance.brand}
        modelNumber={appliance.modelNumber}
        status={sessionsError ? undefined : (states[0] ?? 'none')}
      />
    );

    body = (
      <>
        {sessionsError ? (
          <View
            accessible
            accessibilityLabel={`${describeAppliance(appliance)}. Saved ${saved}. Diagnoses could not be loaded.`}
            className="-mt-[4px] flex-row gap-[10px] rounded-[22px] bg-auth-surface px-[16px] py-[14px]"
            style={homeBlueShadows.card}
          >
            {[
              ['SAVED', saved],
              ['DIAGNOSES', '—'],
              ['LAST ACTIVITY', '—'],
            ].map(([label, value]) => (
              <View key={label} className="min-w-0 flex-1">
                <Text numberOfLines={1} className="font-manrope-bold text-[10.5px] leading-[14px] tracking-[0.63px] text-auth-text-muted">
                  {label}
                </Text>
                <Text numberOfLines={1} className="mt-[3px] font-manrope-bold text-[17px] leading-[23px] text-auth-text">
                  {value}
                </Text>
              </View>
            ))}
          </View>
        ) : (
          <View className="-mt-[4px]">
            <ApplianceStatsCard
              saved={saved}
              total={total}
              last={last}
              recent={states}
              accessibilityLabel={`${describeAppliance(appliance)}. Saved ${saved}. ${formatDiagnosisCount(total)}. Last activity ${last}.`}
            />
          </View>
        )}

        <PressableScale
          accessibilityRole="button"
          accessibilityLabel="Start new diagnosis"
          accessibilityHint="Opens the diagnosis form for this appliance"
          onPress={startDiagnosis}
          className="mt-[16px] h-[56px] flex-row items-center justify-center gap-[8px] rounded-[18px] bg-auth-brand"
          style={authShadows.cta}
        >
          <DetailsIcon name="plus" color={authColors.onBrand} size={20} />
          <Text className="font-manrope-bold text-[16px] leading-[22px] text-on-brand">Start new diagnosis</Text>
        </PressableScale>

        <View className="mb-[12px] mt-[24px] flex-row items-center justify-between gap-[8px]">
          <Text accessibilityRole="header" className={HEADING}>
            Recent diagnoses
          </Text>
          {viewAll ? (
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel={`View all history, ${total} diagnoses`}
              onPress={openHistory}
              hitSlop={8}
              className="min-h-[44px] justify-center"
            >
              <Text className="font-manrope-bold text-[13px] leading-[18px] text-auth-brand">View all history ({total})</Text>
            </PressableScale>
          ) : null}
        </View>

        {sessionsError ? (
          <ErrorCard
            title="Couldn’t load diagnoses"
            message="Check your connection and try again. Your appliance details are still available."
            retryLabel="Try loading diagnoses again"
            onRetry={reload}
          />
        ) : sessions.length === 0 ? (
          <View className="items-center gap-[8px] rounded-[22px] bg-auth-surface px-[22px] py-[26px]" style={homeBlueShadows.card}>
            <View className="h-[56px] w-[56px] rounded-[14px]" style={detailsShadows.appIcon}>
              <AppIconImage size={56} radius={14} />
            </View>
            <Text className="mt-[6px] font-manrope-bold text-[17px] leading-[23px] text-auth-text">No diagnoses yet</Text>
            <Text className="text-center font-manrope-medium text-[13.5px] leading-[20px] text-auth-text-secondary">
              Start a diagnosis for this appliance and it will show up here.
            </Text>
          </View>
        ) : (
          <View className="gap-[10px]">
            {sessions.map((session) => (
              <DetailsSessionCard key={session.id} session={session} onPress={openSession} />
            ))}
          </View>
        )}

        {viewAll && !sessionsError ? (
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel={`View all history, ${total} diagnoses`}
            onPress={openHistory}
            className="mt-[14px] h-[48px] items-center justify-center rounded-full border-[1.5px] border-auth-brand bg-auth-surface"
          >
            <Text className="font-manrope-bold text-[15px] leading-[20px] text-auth-brand">View all history ({total})</Text>
          </PressableScale>
        ) : null}

        {/* Hidden until the diagnoses load, so the cascade count is never wrong. */}
        {sessionsError ? null : (
          <>
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel="Delete appliance"
              accessibilityHint="Asks you to confirm before deleting"
              onPress={() => {
                setDeleteError(null);
                setConfirmOpen(true);
              }}
              className="mt-[28px] h-[52px] flex-row items-center justify-center gap-[8px] rounded-full border-[1.5px] border-auth-error"
            >
              <DetailsIcon name="trash" color={authColors.error} size={18} />
              <Text className="font-manrope-bold text-[15px] leading-[20px] text-auth-error">Delete appliance</Text>
            </PressableScale>
            <Text className="mt-[8px] text-center font-manrope-semibold text-[12.5px] leading-[17px] text-auth-text-secondary">
              {formatDeleteWarning(total)}
            </Text>
          </>
        )}

        <DeleteApplianceModal
          visible={confirmOpen}
          applianceName={describeAppliance(appliance)}
          diagnosisCount={total}
          deleting={deleting}
          error={deleteError}
          onConfirm={() => void confirmDelete()}
          onCancel={() => setConfirmOpen(false)}
        />
      </>
    );
  }

  return (
    <View className="flex-1 bg-auth-background">
      <Stack.Screen options={{ headerShown: false }} />
      <FocusedStatusBar />
      <ScrollView
        bounces={false}
        overScrollMode="never"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 40 + insets.bottom }}
      >
        <DetailsHeader>{hero}</DetailsHeader>
        <View className="-mt-[28px] rounded-t-[28px] bg-auth-background px-[24px] pt-[20px]">{body}</View>
      </ScrollView>
      <StatusBarFade />
    </View>
  );
}
