import { ActivityIndicator, Image, Text, View } from 'react-native';
import { LottieIcon } from '@/components/profile/LottieIcon';
import { authColors, authShadows } from '@/constants/theme';

const CHECKS = ['Looking for the brand', 'Looking for the model number'];

const RULES = [
  { mark: '✓', tile: 'bg-auth-success-soft', text: 'text-auth-success', label: 'Clear values are filled in for you' },
  { mark: '?', tile: 'bg-auth-error-soft', text: 'text-auth-warning', label: 'Unsure values become suggestions' },
  { mark: '–', tile: 'bg-auth-border', text: 'text-auth-text-muted', label: 'Anything not found stays blank' },
];

/** "Reading your sticker…" (scanner mockup, Concept B, step 2). */
export function ScanReadingView({ uri, photoWidth }: { uri: string; photoWidth: number }) {
  return (
    <View>
      <Text
        accessibilityRole="header"
        accessibilityLiveRegion="polite"
        className="font-manrope-bold text-[24px] leading-[30px] text-auth-text"
      >
        Reading your sticker…
      </Text>
      <Text className="mt-[8px] font-manrope text-[14px] leading-[22px] text-auth-text-secondary">
        This takes a few seconds. You&apos;ll check and correct everything on the next step.
      </Text>

      <View className="mt-[24px] h-[220px] overflow-hidden rounded-[24px] bg-scan-thumb">
        <Image source={{ uri }} className="h-full w-full" resizeMode="cover" accessibilityLabel="Photo of the model sticker" />
        <View className="absolute inset-0 bg-scan-photo-shade" />
        <View className="absolute left-[16px] top-[24px]">
          <LottieIcon name="scanBeam" size={photoWidth - 32} height={172} />
        </View>
      </View>

      <View className="mt-[16px] gap-[10px] rounded-[20px] bg-auth-surface p-[16px]" style={authShadows.segment}>
        {CHECKS.map((label) => (
          <View key={label} className="flex-row items-center gap-[12px]">
            <ActivityIndicator size="small" color={authColors.brand} />
            <Text className="font-manrope-semibold text-[14px] text-auth-text">{label}</Text>
          </View>
        ))}
      </View>

      <View className="mt-[16px] gap-[8px]">
        {RULES.map((rule) => (
          <View key={rule.label} className="flex-row items-center gap-[10px]">
            <View className={`h-[24px] w-[24px] items-center justify-center rounded-[8px] ${rule.tile}`}>
              <Text className={`font-manrope-bold text-[12px] ${rule.text}`}>{rule.mark}</Text>
            </View>
            <Text className="font-manrope-semibold text-[13px] text-auth-text-secondary">{rule.label}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}
