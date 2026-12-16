import { Text, View } from 'react-native';
import { DetailsIcon, StatusGlyph } from '@/components/appliances/DetailsIcon';
import { monoFontFamily, SESSION_TONES } from '@/components/appliances/session-tones';
import { AuthIcon } from '@/components/auth/AuthIcon';
import { Halo } from '@/components/home/Halo';
import { PressableScale } from '@/components/home/motion';
import { authColors, homeBlueMotion } from '@/constants/theme';
import { useLoopingValue } from '@/hooks/useLoopingValue';
import { getApplianceSessionCardText } from '@/lib/appliance-diagnoses';
import { formatActivityDate } from '@/lib/appliance-summary';
import type { DiagnosisSession } from '@/types/home';

interface Props {
  session: DiagnosisSession;
  onPress: (id: string) => void;
}

/** A diagnosis on Appliance details (mockup `.adcard`): status, error code, date and symptom. Opens its chat. */
export function DetailsSessionCard({ session, onPress }: Props) {
  const text = getApplianceSessionCardText(session);
  const tone = SESSION_TONES[text.state];
  const current = text.state === 'progress';
  const code = session.errorCode?.trim();
  const date = formatActivityDate(session.updatedAt);

  return (
    <PressableScale
        accessibilityRole="button"
        accessibilityLabel={[text.title, text.label, text.meta, date].filter(Boolean).join(', ')}
        accessibilityHint="Opens this diagnosis chat"
        onPress={() => onPress(session.id)}
        // The shadow is a class: NativeWind keeps only the pressed state from a style callback.
        className={`min-h-[76px] flex-row items-center gap-[12px] rounded-[20px] bg-auth-surface py-[12px] pl-[12px] pr-[10px] ${current ? 'shadow-details-current' : 'shadow-home-card'}`}
        style={({ pressed }) => (pressed ? { opacity: 0.85 } : undefined)}
      >
        <View className={`h-[40px] w-[40px] items-center justify-center rounded-[13px] ${tone.soft}`}>
          <StatusGlyph state={text.state} color={tone.mark} size={16} />
        </View>

        <View className="min-w-0 flex-1">
          <View className="flex-row items-center gap-[6px]">
            <View className={`h-[22px] shrink flex-row items-center gap-[4px] rounded-full px-[8px] ${tone.soft}`}>
              {current ? <LiveDot /> : null}
              <Text numberOfLines={1} className={`shrink font-manrope-bold text-[10.5px] leading-[14px] tracking-[0.2px] ${tone.label}`}>
                {text.label}
              </Text>
            </View>
            {code ? (
              <View className="h-[22px] shrink justify-center rounded-[7px] border border-auth-border bg-auth-background px-[7px]">
                <Text
                  numberOfLines={1}
                  className="text-[10.5px] font-bold leading-[14px] text-auth-text-secondary"
                  style={{ fontFamily: monoFontFamily }}
                >
                  {code}
                </Text>
              </View>
            ) : null}
            <Text className="ml-auto font-manrope-semibold text-[11.5px] leading-[16px] text-auth-text-muted">{date}</Text>
          </View>

          <Text className="mt-[6px] font-manrope-bold text-[14.5px] leading-[19px] text-auth-text" numberOfLines={2}>
            {text.title}
          </Text>

          {current ? (
            <View className="mt-[6px] flex-row items-center gap-[4px]">
              <Text className="font-manrope-bold text-[12px] leading-[16px] text-auth-brand">Continue chat</Text>
              <AuthIcon name="arrow" color={authColors.brand} size={16} strokeWidth={2.2} />
            </View>
          ) : null}
        </View>

        <DetailsIcon name="chevron" color={authColors.textMuted} size={18} />
      </PressableScale>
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
