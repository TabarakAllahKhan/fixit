import { useId } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { StatusGlyph } from '@/components/appliances/DetailsIcon';
import { monoFontFamily, SESSION_TONES } from '@/components/appliances/session-tones';
import { AnimatedApplianceArt } from '@/components/appliances/AnimatedApplianceArt';
import { AuthIcon } from '@/components/auth/AuthIcon';
import { Halo } from '@/components/home/Halo';
import { PressableScale } from '@/components/home/motion';
import { authColors, homeBlueColors, homeBlueMotion } from '@/constants/theme';
import { useLoopingValue } from '@/hooks/useLoopingValue';
import type { SessionStateKey } from '@/lib/appliance-diagnoses';
import { formatCardDate, OUTCOME_LABEL, type DiagnosisEntry } from '@/lib/diagnosis-overview';

const BADGE: Record<SessionStateKey, string> = {
  progress: 'bg-auth-brand',
  fixed: 'bg-auth-success',
  completed: 'bg-auth-success',
  technician: 'bg-auth-error',
  part: 'bg-auth-warning-bright',
  unresolved: 'bg-auth-neutral',
  abandoned: 'bg-auth-neutral',
};

interface Props {
  entry: DiagnosisEntry;
  onPress: (id: string) => void;
  onDelete: (id: string) => void;
}

/** A diagnosis (mockup `.bcard`). Opens its chat; ⋮ asks to delete it. */
export function TimelineCard({ entry, onPress, onDelete }: Props) {
  const { session, outcome, title, appliance, code, kind } = entry;
  const current = outcome === 'progress';
  const tone = SESSION_TONES[outcome];
  const date = formatCardDate(session.updatedAt);
  const label = OUTCOME_LABEL[outcome];

  return (
    <View>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={[title, appliance, label, code ? `Error ${code}` : '', date].filter(Boolean).join(', ')}
        accessibilityHint="Opens this diagnosis chat"
        onPress={() => onPress(session.id)}
        // The shadow is a class: NativeWind keeps only the pressed state from a style callback.
        className={`flex-row items-center gap-[12px] rounded-[22px] bg-auth-surface py-[12px] pl-[12px] pr-[44px] ${current ? 'shadow-details-current' : 'shadow-home-card'}`}
        style={({ pressed }) => (pressed ? { opacity: 0.85 } : undefined)}
      >
        <View className="h-[72px] w-[72px]">
          <ArtTile />
          <View className="absolute inset-[0px] items-center justify-center">
            <AnimatedApplianceArt kind={kind} size={62} />
          </View>
          <View
            className={`absolute bottom-[-4px] right-[-4px] h-[24px] w-[24px] items-center justify-center rounded-full border-[3px] border-auth-surface ${BADGE[outcome]}`}
          >
            <StatusGlyph state={outcome} color={authColors.onBrand} size={11} />
          </View>
        </View>

        <View className="min-w-0 flex-1">
          <Text className="font-manrope-bold text-[11.5px] uppercase leading-[16px] text-auth-text-muted">{date}</Text>
          <Text numberOfLines={1} className="font-manrope-semibold text-[11.5px] leading-[16px] text-auth-text-muted">
            {appliance}
          </Text>
          <Text numberOfLines={2} className="mt-[2px] font-manrope-bold text-[14.5px] leading-[19px] text-auth-text">
            {title}
          </Text>
          <View className="mt-[8px] flex-row items-center gap-[6px]">
            <View className={`h-[22px] shrink flex-row items-center gap-[4px] rounded-full px-[8px] ${tone.soft}`}>
              {current ? <LiveDot /> : null}
              <Text
                numberOfLines={1}
                className={`shrink font-manrope-bold text-[10.5px] leading-[14px] tracking-[0.2px] ${current ? 'uppercase' : ''} ${tone.label}`}
              >
                {label}
              </Text>
            </View>
            {code ? (
              <View className="h-[22px] shrink justify-center rounded-[7px] border border-auth-border bg-auth-background px-[7px]">
                <Text numberOfLines={1} className="text-[10.5px] font-bold leading-[14px] text-auth-text-secondary" style={{ fontFamily: monoFontFamily }}>
                  {code}
                </Text>
              </View>
            ) : null}
          </View>
          {current ? (
            <View className="mt-[8px] flex-row items-center gap-[4px]">
              <Text className="font-manrope-bold text-[12px] leading-[16px] text-auth-brand">Continue chat</Text>
              <AuthIcon name="arrow" color={authColors.brand} size={16} strokeWidth={2.2} />
            </View>
          ) : null}
        </View>
      </PressableScale>

      {/* A sibling of the card, so the two buttons never nest. */}
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={`More options for ${title}`}
        accessibilityHint="Asks you to confirm before deleting this diagnosis"
        onPress={() => onDelete(session.id)}
        containerStyle={{ position: 'absolute', right: 4, top: 8 }}
        className="h-[44px] w-[44px] items-center justify-center rounded-[12px]"
      >
        <Svg width={24} height={24} viewBox="0 0 24 24">
          {[6, 12, 18].map((x) => (
            <Circle key={x} cx={x} cy={12} r={1.5} fill={authColors.textMuted} />
          ))}
        </Svg>
      </PressableScale>
    </View>
  );
}

/** The soft blue tile behind the picture (160° gradient). */
function ArtTile() {
  // Gradient ids are document-wide on web.
  const id = `tile${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  return (
    <Svg width={72} height={72} style={StyleSheet.absoluteFill}>
      <Defs>
        <LinearGradient id={id} x1="0.3" y1="0" x2="0.7" y2="1">
          <Stop offset="0" stopColor={homeBlueColors.tileFrom} />
          <Stop offset="1" stopColor={homeBlueColors.tileTo} />
        </LinearGradient>
      </Defs>
      <Rect width={72} height={72} rx={18} fill={`url(#${id})`} />
    </Svg>
  );
}

/** The approved breathing dot; the loop runs only while the screen is focused. */
function LiveDot() {
  const progress = useLoopingValue({ half: homeBlueMotion.halo.half, rest: 0 });
  return (
    <View className="h-[6px] w-[6px] items-center justify-center">
      <Halo progress={progress} size={6} />
      <View className="h-[6px] w-[6px] rounded-full bg-auth-brand" />
    </View>
  );
}
