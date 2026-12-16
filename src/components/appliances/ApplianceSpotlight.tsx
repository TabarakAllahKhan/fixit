import { useId } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';
import { DetailsIcon } from '@/components/appliances/DetailsIcon';
import { ApplianceArt } from '@/components/auth/ApplianceArt';
import { BreathingDot, PressableScale } from '@/components/home/motion';
import { LottieIcon } from '@/components/profile/LottieIcon';
import { appliancesShadows, authColors, homeMotion } from '@/constants/theme';
import { useLoopingValue } from '@/hooks/useLoopingValue';
import { getApplianceCardText } from '@/lib/appliance-card';
import { formatDiagnosisCount } from '@/lib/appliance-diagnoses';
import { getApplianceStatusLabel, type ApplianceOverview } from '@/lib/appliance-overview';
import { formatActivityDate } from '@/lib/appliance-summary';
import { formatSessionDate } from '@/lib/home-presentation';

/** Screen side padding, shared with the list. */
const SIDE = 24;

interface Props {
  items: ApplianceOverview[];
  /** False while the diagnoses are unknown: status is hidden and counts show "—". */
  known: boolean;
  onSelect: (id: string) => void;
  onStartDiagnosis: (id: string) => void;
}

/** Swipeable blue cards of the most recently active appliances. */
export function ApplianceSpotlight({ items, known, onSelect, onStartDiagnosis }: Props) {
  const { width } = useWindowDimensions();

  return (
    // The scroll view clips the card's shadow, so each page is padded to hold it.
    // The negative margin takes most of that room back out of the layout.
    <ScrollView
      horizontal
      pagingEnabled
      showsHorizontalScrollIndicator={false}
      style={{ marginHorizontal: -SIDE, marginBottom: -32 }}
    >
      {items.map((item) => (
        <View key={item.appliance.id} style={{ width, paddingHorizontal: SIDE }} className="pb-[40px] pt-[12px]">
          <SpotlightCard item={item} known={known} onSelect={onSelect} onStartDiagnosis={onStartDiagnosis} />
        </View>
      ))}
    </ScrollView>
  );
}

function SpotlightCard({
  item,
  known,
  onSelect,
  onStartDiagnosis,
}: {
  item: ApplianceOverview;
  known: boolean;
  onSelect: (id: string) => void;
  onStartDiagnosis: (id: string) => void;
}) {
  const { appliance, status, total, lastActivity, kind } = item;
  const { title, detail } = getApplianceCardText(appliance);
  const stats = [
    ['SAVED', formatSessionDate(appliance.createdAt) || '—'],
    ['DIAGNOSES', known ? String(total) : '—'],
    ['LAST ACTIVITY', known ? formatActivityDate(lastActivity) : '—'],
  ];
  const statusLabel = known ? getApplianceStatusLabel(status) : null;
  const summary = [title, detail, statusLabel, known ? formatDiagnosisCount(total) : null]
    .filter(Boolean)
    .join(', ');

  return (
    <View className="rounded-[32px] bg-auth-brand" style={appliancesShadows.spot}>
      <View className="overflow-hidden rounded-[32px] p-[20px]">
        <SpotBackground />
        <View className="absolute right-[-110px] top-[-90px] h-[260px] w-[260px] rounded-full border-[22px] border-appliances-ring" />

        <PressableScale accessibilityRole="button" accessibilityLabel={summary} onPress={() => onSelect(appliance.id)}>
          <View className="flex-row items-start justify-between gap-[8px]">
            <View className="min-w-0 flex-1">
              <Text numberOfLines={1} className="font-manrope-bold text-[22px] leading-[28px] tracking-[-0.22px] text-on-brand">
                {title}
              </Text>
              <Text numberOfLines={1} className="mt-[2px] font-manrope-semibold text-[13px] leading-[18px] text-on-brand/90">
                {detail}
              </Text>
            </View>
            {statusLabel ? (
              <View className="h-[28px] flex-row items-center gap-[6px] rounded-full border border-appliances-pill-border bg-appliances-pill px-[12px]">
                {status === 'progress' ? <LiveDot /> : null}
                <Text className="font-manrope-bold text-[12px] leading-[16px] text-on-brand">{statusLabel}</Text>
              </View>
            ) : null}
          </View>

          <View className="mt-[4px] h-[180px] w-[180px] self-center">
            <ApplianceArt kind={kind} size={180} />
            {kind === 'washer' ? (
              // Centred on the door glass: (60, 70) of the 120-unit art, drawn at 1.5×.
              <View className="absolute left-[57px] top-[72px] h-[66px] w-[66px] overflow-hidden rounded-full">
                <LottieIcon name="washerSpin" size={66} />
              </View>
            ) : null}
          </View>

          <View className="flex-row gap-[8px] rounded-[20px] border border-appliances-glass-border bg-appliances-glass p-[12px]">
            {stats.map(([label, value]) => (
              <View key={label} className="min-w-0 flex-1 gap-[2px]">
                <Text numberOfLines={1} className="font-manrope-bold text-[10px] leading-[14px] tracking-[0.8px] text-on-brand/85">
                  {label}
                </Text>
                <Text numberOfLines={1} className="font-manrope-bold text-[15px] leading-[20px] text-on-brand">
                  {value}
                </Text>
              </View>
            ))}
          </View>
        </PressableScale>

        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={`Start new diagnosis for ${title}`}
          onPress={() => onStartDiagnosis(appliance.id)}
          className="mt-[12px] h-[48px] flex-row items-center justify-center gap-[8px] rounded-[16px] bg-auth-surface"
          style={appliancesShadows.spotCta}
        >
          <DetailsIcon name="plus" color={authColors.brandDeep} size={18} />
          <Text className="font-manrope-bold text-[15px] leading-[20px] text-auth-brand-deep">Start new diagnosis</Text>
        </PressableScale>
      </View>
    </View>
  );
}

/** The approved breathing dot, white on the blue card. */
function LiveDot() {
  const progress = useLoopingValue({ half: homeMotion.dot.half, rest: 0 });
  return <BreathingDot progress={progress} className="h-[8px] w-[8px] rounded-full bg-auth-surface" />;
}

/** The mockup's 160° blue gradient with a sky glow behind the picture. */
function SpotBackground() {
  // Gradient ids are document-wide on web, and there is one card per page.
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  // The wrapper fills the card: a percentage-sized Svg stops short by the card's padding.
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id={`spot${id}`} x1="0.3" y1="0" x2="0.7" y2="1">
            <Stop offset="0" stopColor={authColors.brandLight} />
            <Stop offset="0.45" stopColor={authColors.brand} />
            <Stop offset="1" stopColor={authColors.brandDeep} />
          </LinearGradient>
          <RadialGradient id={`glow${id}`} cx="0.7" cy="0.4" r="0.55">
            <Stop offset="0" stopColor={authColors.accent} stopOpacity={0.6} />
            <Stop offset="1" stopColor={authColors.accent} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#spot${id})`} />
        <Rect width="100%" height="100%" fill={`url(#glow${id})`} />
      </Svg>
    </View>
  );
}
