import { ActivityIndicator, Text, View } from 'react-native';
import type { SharedValue } from 'react-native-reanimated';
import Ionicons from '@expo/vector-icons/Ionicons';
import { HomeMessageCard } from '@/components/home/HomeMessageCard';
import { BreathingDot, PressableScale } from '@/components/home/motion';
import { colors, shadows } from '@/constants/theme';
import { formatSessionDate, getStatusLabel } from '@/lib/home-presentation';
import type { DiagnosisSummary } from '@/types/home';

interface Props {
  session: DiagnosisSummary | null;
  loading: boolean;
  error: string | null;
  /** Shared breathing loop for the IN PROGRESS dot (see `useLoopingValue`). */
  breath: SharedValue<number>;
  onResume: (id: string) => void;
  onRetry: () => void;
}

export function ActiveDiagnosisCard({ session, loading, error, breath, onResume, onRetry }: Props) {
  const subtitleParts = session
    ? [session.applianceName ?? 'Saved appliance']
    : [];
  if (session?.errorCode) subtitleParts.push(`Error ${session.errorCode}`);
  const subtitle = subtitleParts.join(' · ');
  // The user's opening message (the intake symptom); never invented when absent.
  const snippet = session?.symptom?.replace(/\s+/g, ' ').trim() || 'Diagnosis in progress';

  return (
    <View className="gap-2">
      <Text className="font-manrope-bold text-section-title text-primary">Active diagnosis</Text>

      {loading && (
        <View
          className="flex-row items-center gap-2 rounded-card border border-border bg-surface p-4"
          style={shadows.card}
        >
          <ActivityIndicator size="small" color={colors.brand} />
          <Text className="min-w-0 flex-1 font-manrope-bold text-card-title text-primary">
            Checking for an active diagnosis…
          </Text>
        </View>
      )}

      {!loading && error && (
        <HomeMessageCard
          title="Couldn’t load your diagnosis"
          body={error}
          clampBody
          action={{
            label: 'Retry',
            accessibilityLabel: 'Retry diagnosis',
            onPress: onRetry,
            variant: 'link',
          }}
        />
      )}

      {!loading && !error && session && (
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={`Resume diagnosis${session.errorCode ? ` for ${session.errorCode}` : ''}`}
          accessibilityHint="Opens this diagnosis chat"
          onPress={() => onResume(session.id)}
          className="flex-row items-center gap-3 overflow-hidden rounded-card border border-border bg-surface py-4 pl-5 pr-4"
          style={shadows.card}
        >
          <View className="absolute bottom-0 left-0 top-0 w-1 bg-brand" />
          <View className="min-w-0 flex-1 gap-2">
            <View className="flex-row items-center justify-between gap-2">
              <View className="flex-row items-center gap-1 self-start rounded-pill bg-accent py-1 pl-1.5 pr-2">
                <BreathingDot progress={breath} className="h-1.5 w-1.5 rounded-full bg-brand" />
                <Text className="font-manrope-bold text-status text-primary">{getStatusLabel(session.status)}</Text>
              </View>
              <Text className="font-manrope-medium text-caption text-secondary">
                {formatSessionDate(session.createdAt)}
              </Text>
            </View>
            <View className="gap-1">
              <Text className="font-manrope-bold text-card-title text-primary" numberOfLines={2}>
                {snippet}
              </Text>
              {subtitle ? (
                <Text className="font-manrope text-body-sm text-secondary" numberOfLines={1}>
                  {subtitle}
                </Text>
              ) : null}
            </View>
          </View>
          <View className="h-11 w-11 items-center justify-center rounded-full bg-brand">
            <Ionicons name="arrow-forward" size={20} color={colors.textOnBrand} />
          </View>
        </PressableScale>
      )}

      {!loading && !error && !session && (
        <HomeMessageCard title="No active diagnosis" body="Start a scan and you can pick it up right here." />
      )}
    </View>
  );
}
