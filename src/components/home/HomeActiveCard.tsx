import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import type { SharedValue } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { ApplianceArt, type ApplianceArtKind } from '@/components/auth/ApplianceArt';
import { AuthIcon } from '@/components/auth/AuthIcon';
import { Halo } from '@/components/home/Halo';
import { Entrance, PressableScale } from '@/components/home/motion';
import { authColors, authShadows, homeBlueColors, homeBlueMotion, homeBlueShadows } from '@/constants/theme';
import { getTimelineSteps, type TimelineStep } from '@/lib/home-stats';
import type { DiagnosisSummary } from '@/types/home';

interface Props {
  session: DiagnosisSummary | null;
  /** Picture for the session's saved appliance; the plug when it is unknown. */
  artKind: ApplianceArtKind;
  loading: boolean;
  error: string | null;
  /** Shared breathing loop for the LIVE dot and the current step. */
  breath: SharedValue<number>;
  onResume: (id: string) => void;
  onRetry: () => void;
}

/**
 * The "diagnosis in progress" card of the blue Home: appliance, LIVE pill, the
 * timeline and Resume. Loading, error and no-active-diagnosis keep their own
 * cards in the same slot.
 */
export function HomeActiveCard({ session, artKind, loading, error, breath, onResume, onRetry }: Props) {
  return (
    <Entrance spec={homeBlueMotion.entrance.timeline}>
      <View className="mt-[24px]">
        {loading ? (
          <View
            className="flex-row items-center gap-[12px] rounded-[24px] bg-auth-surface p-[20px]"
            style={homeBlueShadows.card}
          >
            <ActivityIndicator size="small" color={authColors.brand} />
            <Text className="min-w-0 flex-1 font-manrope-bold text-[15px] leading-[20px] text-auth-text">
              Checking for an active diagnosis…
            </Text>
          </View>
        ) : null}

        {!loading && error ? (
          <MessageCard
            title="Couldn’t load your diagnosis"
            body={error}
            clampBody
            action={{ label: 'Retry', accessibilityLabel: 'Retry diagnosis', onPress: onRetry }}
          />
        ) : null}

        {!loading && !error && session ? (
          <ActiveSession session={session} artKind={artKind} breath={breath} onResume={onResume} />
        ) : null}

        {!loading && !error && !session ? (
          <MessageCard title="No active diagnosis" body="Start a scan and you can pick it up right here." />
        ) : null}
      </View>
    </Entrance>
  );
}

function ActiveSession({
  session,
  artKind,
  breath,
  onResume,
}: {
  session: DiagnosisSummary;
  artKind: ApplianceArtKind;
  breath: SharedValue<number>;
  onResume: (id: string) => void;
}) {
  // The user's opening message (the intake symptom); never invented when absent.
  const title = session.symptom?.replace(/\s+/g, ' ').trim() || 'Diagnosis in progress';
  const meta = [session.applianceName ?? 'Saved appliance', session.errorCode ? `Error ${session.errorCode}` : null]
    .filter(Boolean)
    .join(' · ');
  const steps = getTimelineSteps(session);

  return (
    <View className="rounded-[24px] bg-auth-surface p-[20px]" style={homeBlueShadows.card}>
      <View className="flex-row items-center justify-between gap-[12px]">
        <View className="min-w-0 flex-1 flex-row items-center gap-[12px]">
          <ApplianceTile kind={artKind} />
          <View className="min-w-0 flex-1">
            <Text className="font-manrope-bold text-[15px] leading-[20px] text-auth-text" numberOfLines={1}>
              {title}
            </Text>
            <Text className="mt-[2px] font-manrope-medium text-[13px] leading-[18px] text-auth-text-muted" numberOfLines={1}>
              {meta}
            </Text>
          </View>
        </View>
        <View className="h-[28px] flex-row items-center gap-[6px] rounded-full bg-auth-brand-soft px-[12px]">
          <View className="h-[8px] w-[8px] items-center justify-center">
            <Halo progress={breath} size={8} />
            <View className="h-[8px] w-[8px] rounded-full bg-auth-brand" />
          </View>
          <Text className="font-manrope-bold text-[12px] leading-[16px] tracking-[0.24px] text-auth-brand-pressed">LIVE</Text>
        </View>
      </View>

      <View className="mt-[16px]">
        {steps.map((step, index) => (
          <Step key={step.label} step={step} last={index === steps.length - 1} number={index + 1} breath={breath} />
        ))}
      </View>

      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={`Resume diagnosis${session.errorCode ? ` for ${session.errorCode}` : ''}`}
        accessibilityHint="Opens this diagnosis chat"
        onPress={() => onResume(session.id)}
        containerStyle={{ marginTop: 16 }}
        className="min-h-[48px] flex-row items-center justify-center gap-[8px] rounded-[16px] bg-auth-brand px-[20px]"
        style={authShadows.cta}
      >
        <Text className="font-manrope-bold text-[15px] leading-[20px] text-on-brand">Resume chat</Text>
        <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={authColors.onBrand} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
          <Path d="M5 12h13" />
          <Path d="m13 7 5 5-5 5" />
        </Svg>
      </PressableScale>
    </View>
  );
}

/** 48dp tile with the appliance picture (mockup `.appl-tile`). */
function ApplianceTile({ kind }: { kind: ApplianceArtKind }) {
  return (
    <View className="h-[48px] w-[48px] items-center justify-center overflow-hidden rounded-[16px]">
      <Svg width={48} height={48} style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id="homeTile" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={homeBlueColors.tileFrom} />
            <Stop offset="1" stopColor={homeBlueColors.tileTo} />
          </LinearGradient>
        </Defs>
        <Rect width={48} height={48} fill="url(#homeTile)" />
      </Svg>
      {/* A View (not the bare Svg) so the art paints above the absolute gradient on web. */}
      <View>
        <ApplianceArt kind={kind} size={40} />
      </View>
    </View>
  );
}

function Step({ step, last, number, breath }: { step: TimelineStep; last: boolean; number: number; breath: SharedValue<number> }) {
  const done = step.state === 'done';
  const now = step.state === 'now';

  return (
    <View
      accessible
      accessibilityLabel={`${step.label}${step.note ? `. ${step.note}` : ''}. ${done ? 'Done' : now ? 'Current step' : 'Not yet'}`}
      className={`relative flex-row gap-[12px] ${last ? '' : 'pb-[16px]'}`}
    >
      {last ? null : (
        <View className={`absolute bottom-[0px] left-[11px] top-[24px] w-[2px] ${done ? 'bg-auth-brand' : 'bg-auth-border'}`} />
      )}
      <View className="h-[24px] w-[24px] items-center justify-center">
        {now ? <Halo progress={breath} size={24} /> : null}
        <View
          className={`h-[24px] w-[24px] items-center justify-center rounded-full ${
            done ? 'bg-auth-brand' : now ? 'border-[2px] border-auth-brand bg-auth-surface' : 'bg-auth-border'
          }`}
        >
          {done ? (
            <AuthIcon name="check" color={authColors.onBrand} size={16} strokeWidth={2.2} />
          ) : now ? null : (
            <Text className="font-manrope-bold text-[11px] leading-[15px] text-auth-text-muted">{number}</Text>
          )}
        </View>
      </View>
      <View className="min-w-0 flex-1">
        <Text
          className={`font-manrope-semibold text-[13px] leading-[18px] ${now ? 'text-auth-text' : 'text-auth-text-secondary'}`}
        >
          {step.label}
        </Text>
        {step.note ? (
          <Text className="mt-[2px] font-manrope-medium text-[12px] leading-[16px] text-auth-text-muted">{step.note}</Text>
        ) : null}
      </View>
    </View>
  );
}

function MessageCard({
  title,
  body,
  clampBody,
  action,
}: {
  title: string;
  body: string;
  clampBody?: boolean;
  action?: { label: string; accessibilityLabel: string; onPress: () => void };
}) {
  return (
    <View className="gap-[12px] rounded-[24px] bg-auth-surface p-[20px]" style={homeBlueShadows.card}>
      <View className="gap-[4px]">
        <Text className="font-manrope-bold text-[15px] leading-[20px] text-auth-text">{title}</Text>
        <Text
          className="font-manrope-medium text-[13px] leading-[18px] text-auth-text-secondary"
          numberOfLines={clampBody ? 2 : undefined}
        >
          {body}
        </Text>
      </View>
      {action ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={action.accessibilityLabel}
          onPress={action.onPress}
          hitSlop={8}
          className="min-h-[44px] self-start justify-center"
          style={({ pressed }) => (pressed ? { opacity: 0.6 } : undefined)}
        >
          <Text className="font-manrope-bold text-[14px] text-auth-brand">{action.label}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
