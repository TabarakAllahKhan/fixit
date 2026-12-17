import { Text, View } from 'react-native';
import Animated, { ZoomIn } from 'react-native-reanimated';
import { AuthIcon } from '@/components/auth/AuthIcon';
import { PressableScale } from '@/components/home/motion';
import { LottieIcon } from '@/components/profile/LottieIcon';
import type { LottieName } from '@/constants/lottie';
import { authColors, authShadows } from '@/constants/theme';
import { DIAGNOSIS_LIMITS } from '@/lib/diagnosis-validation';
import {
  SYMPTOM_STARTERS,
  getSelectedStarter,
  toggleStarter,
  type SymptomStarterKey,
} from '@/lib/symptom-starters';

interface Tile {
  key: SymptomStarterKey;
  caption: string;
  icon: LottieName;
}

const ROWS: readonly (readonly Tile[])[] = [
  [
    { key: 'no-power', caption: 'Power & fuse', icon: 'issuePower' },
    { key: 'error-code', caption: 'Display alert', icon: 'issueErrorCode' },
  ],
  [
    { key: 'noise', caption: 'Motor & drum', icon: 'issueNoise' },
    { key: 'temperature', caption: 'Temp & coil', icon: 'issueTemperature' },
  ],
];

interface Props {
  description: string;
  onChange: (description: string) => void;
  disabled?: boolean;
}

/**
 * Optional "Common issues" tiles (mockup `intake-issues.html`). The selection is
 * read from the description itself, so editing the starter clears the tick.
 */
export function CommonIssues({ description, onChange, disabled = false }: Props) {
  const selected = getSelectedStarter(description);

  return (
    <View>
      <Text className="mb-[8px] font-manrope-bold text-[13px] leading-[18px] text-auth-text">
        Common issues<Text className="font-manrope-semibold text-auth-text-muted"> (optional)</Text>
      </Text>

      <View className="gap-[8px]">
        {ROWS.map((row) => (
          <View key={row[0].key} className="flex-row gap-[8px]">
            {row.map(({ key, caption, icon }) => {
              const on = key === selected;
              const { label } = SYMPTOM_STARTERS[key];
              return (
                <PressableScale
                  key={key}
                  containerStyle={{ flex: 1 }}
                  accessibilityRole="button"
                  accessibilityLabel={`${label}, ${caption}`}
                  accessibilityState={{ selected: on, disabled }}
                  disabled={disabled}
                  onPress={() => onChange(toggleStarter(description, key, DIAGNOSIS_LIMITS.symptom))}
                >
                  <View
                    className={`min-h-[60px] flex-row items-center gap-[8px] rounded-field border-[1.5px] p-[10px] ${
                      on ? 'border-auth-brand bg-auth-brand-soft' : 'border-auth-border bg-auth-surface'
                    }`}
                    style={on ? authShadows.focusRing : undefined}
                  >
                    <View
                      className={`h-[34px] w-[34px] items-center justify-center rounded-[11px] border border-auth-border ${
                        on ? 'bg-auth-surface' : 'bg-auth-background'
                      }`}
                    >
                      <LottieIcon name={icon} size={28} />
                    </View>
                    <View className="min-w-0 flex-1">
                      <Text
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.85}
                        className="font-manrope-bold text-[12.5px] leading-[16px] text-auth-text"
                      >
                        {label}
                      </Text>
                      <Text numberOfLines={1} className="mt-[2px] font-manrope-semibold text-[11px] text-auth-text-muted">
                        {caption}
                      </Text>
                    </View>
                  </View>
                  {on ? (
                    <View pointerEvents="none" className="absolute right-[-7px] top-[-7px]">
                      <Animated.View entering={ZoomIn.springify()}>
                        <View className="h-[20px] w-[20px] items-center justify-center rounded-full border-2 border-auth-surface bg-auth-brand">
                          <AuthIcon name="check" color={authColors.onBrand} size={12} strokeWidth={3} />
                        </View>
                      </Animated.View>
                    </View>
                  ) : null}
                </PressableScale>
              );
            })}
          </View>
        ))}
      </View>

      {selected === 'noise' ? (
        <View className="mt-[8px] flex-row items-start gap-[6px]">
          <AuthIcon name="info" color={authColors.brandPressed} size={16} />
          <Text className="flex-1 font-manrope-semibold text-[12px] leading-[17px] text-auth-brand-pressed">
            Add when it happens and what it sounds like (grinding, clicking, humming).
          </Text>
        </View>
      ) : !selected ? (
        <Text className="mt-[8px] font-manrope-semibold text-[12px] leading-[17px] text-auth-text-muted">
          Tap one to start your description, or just type.
        </Text>
      ) : null}
    </View>
  );
}
