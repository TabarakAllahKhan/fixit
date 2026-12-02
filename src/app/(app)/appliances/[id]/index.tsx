import { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Stack, useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { AuthLogoAnimation } from '@/components/auth/AuthLogoAnimation';
import { ApplianceSessionCard } from '@/components/appliances/ApplianceSessionCard';
import { ApplianceUnavailable } from '@/components/appliances/ApplianceUnavailable';
import { DeleteApplianceModal } from '@/components/appliances/DeleteApplianceModal';
import { ScreenHeader } from '@/components/appliances/ScreenHeader';
import { PressableScale } from '@/components/home/motion';
import { colors, shadows } from '@/constants/theme';
import { useApplianceDetails } from '@/hooks/useApplianceDetails';
import { formatDeleteWarning, formatDiagnosisCount, shouldShowViewAll } from '@/lib/appliance-diagnoses';
import { getApplianceIcon } from '@/lib/appliance-icon';
import { describeAppliance } from '@/lib/appliance-deletion';
import type { Appliance } from '@/types/home';

function formatDate(value: string | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function Block({ className }: { className: string }) {
  return <View className={`bg-border ${className}`} />;
}

/** Penpot "04 Loading": skeleton info card, CTA and three session cards. */
function DetailsSkeleton() {
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel="Loading appliance"
      className="gap-6 px-6 pt-2"
    >
      <View className="gap-4 rounded-hero border border-border bg-surface p-5">
        <View className="flex-row items-center gap-4">
          <Block className="h-14 w-14 rounded-card" />
          <View className="flex-1 gap-2">
            <Block className="h-[22px] w-36 rounded-badge" />
            <Block className="h-3.5 w-24 rounded-badge" />
          </View>
        </View>
        <View className="flex-row gap-4">
          {[0, 1, 2].map((index) => (
            <View key={index} className="flex-1 gap-1.5">
              <Block className="h-2.5 w-12 rounded-badge" />
              <Block className="h-4 w-16 rounded-badge" />
            </View>
          ))}
        </View>
      </View>
      <Block className="h-14 rounded-pill" />
      <View className="gap-3">
        <Block className="h-5 w-40 rounded-badge" />
        {[0, 1, 2].map((index) => (
          <View key={index} className="gap-2.5 rounded-card border border-border bg-surface p-4">
            <Block className="h-[22px] w-24 rounded-pill" />
            <Block className="h-3.5 w-60 rounded-badge" />
            <Block className="h-3.5 w-40 rounded-badge" />
          </View>
        ))}
      </View>
    </View>
  );
}

function InfoCard({
  appliance,
  total,
  lastActivity,
  issueTexts,
}: {
  appliance: Appliance;
  total: number;
  lastActivity?: string;
  issueTexts: (string | null)[];
}) {
  // Frontend-only: derived from brand/model and recent issue text, never stored.
  const icon = getApplianceIcon(appliance.nickname, appliance.brand, appliance.modelNumber, ...issueTexts);
  const stats: [string, string][] = [
    ['SAVED', formatDate(appliance.createdAt)],
    ['DIAGNOSES', String(total)],
    ['LAST ACTIVITY', formatDate(lastActivity)],
  ];
  return (
    <View
      accessible
      accessibilityLabel={`${describeAppliance(appliance)}. Saved ${stats[0][1]}. ${formatDiagnosisCount(total)}. Last activity ${stats[2][1]}.`}
      className="gap-4 rounded-hero border border-border bg-surface p-5"
      style={shadows.card}
    >
      <View className="flex-row items-center gap-4">
        <MaterialCommunityIcons name={icon} size={32} color={colors.brand} />
        <View className="min-w-0 flex-1 gap-0.5">
          <Text numberOfLines={1} className="font-manrope-bold text-hero-title text-primary">
            {appliance.brand}
          </Text>
          {appliance.modelNumber ? (
            <Text numberOfLines={1} className="font-manrope-medium text-card-title text-secondary">
              {appliance.modelNumber}
            </Text>
          ) : null}
        </View>
      </View>
      <View className="h-px bg-border" />
      <View className="flex-row gap-4">
        {stats.map(([label, value]) => (
          <View key={label} className="flex-1 gap-1">
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.8}
              className="font-manrope-bold text-eyebrow text-secondary"
            >
              {label}
            </Text>
            <Text numberOfLines={1} className="font-manrope-bold text-card-title text-primary">
              {value}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/**
 * Appliance Details: saved appliance info, Start new diagnosis, the five most
 * recent sessions (newest activity first), View all history and Delete.
 * Sessions are grouped by this appliance's database id only.
 */
export default function ApplianceDetails() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const applianceId = Array.isArray(id) ? id[0] : id;
  const router = useRouter();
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

  let body;
  if (state.status === 'loading') {
    body = <DetailsSkeleton />;
  } else if (state.status === 'unavailable') {
    body = <ApplianceUnavailable onBack={goToAppliances} />;
  } else if (state.status === 'error') {
    body = (
      <View className="flex-1 items-center justify-center gap-3 px-8 pb-24">
        <Ionicons name="warning-outline" size={32} color={colors.errorStrong} />
        <Text className="text-center font-manrope-bold text-section-title text-error-strong">
          Couldn’t load this appliance
        </Text>
        <Text className="text-center font-manrope-medium text-body text-secondary">{state.message}</Text>
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel="Try loading the appliance again"
          onPress={reload}
          className="h-11 flex-row items-center justify-center gap-2 rounded-pill border border-error-strong bg-surface px-6"
        >
          <Ionicons name="refresh" size={16} color={colors.errorStrong} />
          <Text className="font-manrope-bold text-body text-error-strong">Try again</Text>
        </PressableScale>
      </View>
    );
  } else {
    const { appliance, sessions, total, sessionsError } = state;
    body = (
      <>
        <ScrollView
          className="flex-1"
          contentContainerClassName="gap-6 px-6 pb-8 pt-2"
          showsVerticalScrollIndicator={false}
        >
          <InfoCard
            appliance={appliance}
            total={total}
            lastActivity={sessions[0]?.updatedAt}
            issueTexts={sessions.map((session) => session.symptom)}
          />

          <PressableScale
            accessibilityRole="button"
            accessibilityLabel="Start new diagnosis"
            accessibilityHint="Opens the diagnosis form for this appliance"
            onPress={startDiagnosis}
            className="h-14 flex-row items-center justify-center gap-2.5 rounded-pill bg-brand"
            style={shadows.cta}
          >
            <Ionicons name="add" size={22} color={colors.white} />
            <Text className="font-manrope-bold text-body-lg text-on-brand">Start new diagnosis</Text>
          </PressableScale>

          <View className="gap-3">
            <View className="min-h-11 flex-row items-center justify-between">
              <Text accessibilityRole="header" className="font-manrope-bold text-section-title text-primary">
                Recent diagnoses
              </Text>
              {shouldShowViewAll(total, sessions.length) ? (
                <PressableScale
                  accessibilityRole="button"
                  accessibilityLabel={`View all history, ${total} diagnoses`}
                  onPress={openHistory}
                  hitSlop={8}
                  className="min-h-11 justify-center"
                >
                  <Text className="font-manrope-bold text-body-sm text-brand">View all history ({total})</Text>
                </PressableScale>
              ) : null}
            </View>

            {sessionsError ? (
              <View className="items-center gap-3 rounded-card border border-error bg-error-soft p-5">
                <Ionicons name="warning-outline" size={28} color={colors.errorStrong} />
                <Text className="font-manrope-bold text-card-title text-error-strong">Couldn’t load diagnoses</Text>
                <Text className="text-center font-manrope-medium text-body-sm text-primary">
                  Check your connection and try again. Your appliance details are still available.
                </Text>
                <PressableScale
                  accessibilityRole="button"
                  accessibilityLabel="Try loading diagnoses again"
                  onPress={reload}
                  className="h-11 flex-row items-center justify-center gap-2 rounded-pill border border-error-strong bg-surface px-6"
                >
                  <Ionicons name="refresh" size={16} color={colors.errorStrong} />
                  <Text className="font-manrope-bold text-body text-error-strong">Try again</Text>
                </PressableScale>
              </View>
            ) : sessions.length === 0 ? (
              <View className="items-center gap-2 rounded-card border border-border bg-surface px-6 py-7">
                <AuthLogoAnimation size={52} />
                <Text className="font-manrope-bold text-section-title text-primary">No diagnoses yet</Text>
                <Text className="text-center font-manrope-medium text-body-sm text-secondary">
                  Start a diagnosis for this appliance and it will show up here.
                </Text>
              </View>
            ) : (
              <View className="gap-3">
                {sessions.map((session) => (
                  <ApplianceSessionCard key={session.id} session={session} onPress={openSession} />
                ))}
                {shouldShowViewAll(total, sessions.length) ? (
                  <PressableScale
                    accessibilityRole="button"
                    accessibilityLabel={`View all history, ${total} diagnoses`}
                    onPress={openHistory}
                    className="h-12 items-center justify-center rounded-pill border border-brand"
                  >
                    <Text className="font-manrope-bold text-card-title text-brand">View all history ({total})</Text>
                  </PressableScale>
                ) : null}
              </View>
            )}
          </View>

          <View className="items-center gap-2">
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel="Delete appliance"
              accessibilityHint="Asks you to confirm before deleting"
              onPress={() => {
                setDeleteError(null);
                setConfirmOpen(true);
              }}
              className="h-[52px] w-full flex-row items-center justify-center gap-2 rounded-pill border border-error-strong"
              containerStyle={{ alignSelf: 'stretch' }}
            >
              <Ionicons name="trash-outline" size={18} color={colors.errorStrong} />
              <Text className="font-manrope-bold text-card-title text-error-strong">Delete appliance</Text>
            </PressableScale>
            <Text className="text-center font-manrope-medium text-caption text-secondary">
              {formatDeleteWarning(total)}
            </Text>
          </View>
        </ScrollView>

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
    <View className="flex-1 bg-background">
      <Stack.Screen options={{ headerShown: false }} />
      <ScreenHeader title="Appliance" />
      {body}
    </View>
  );
}
