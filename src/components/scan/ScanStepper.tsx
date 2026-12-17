import { Text, View } from 'react-native';

const STEPS = ['1 Photo', '2 Read', '3 Check'];

/**
 * The three steps of a scan. `current` is the step in progress (0-based).
 * `dark` sits on the camera preview, `brand` on a blue header.
 */
export function ScanStepper({ current, tone }: { current: number; tone: 'light' | 'dark' | 'brand' }) {
  const dark = tone === 'dark';
  return (
    <View
      accessible
      accessibilityLabel={`Step ${current + 1} of ${STEPS.length}: ${STEPS[current].slice(2)}`}
      className="flex-row gap-[6px]"
    >
      {STEPS.map((step, index) => {
        const on = index === current;
        const done = index < current;
        const onBlue = tone === 'brand';
        const bar = onBlue
          ? on || done
            ? 'bg-auth-surface'
            : 'bg-scan-step-track'
          : dark
          ? on
            ? 'bg-auth-accent'
            : 'bg-scan-step-track'
          : on || done
            ? 'bg-auth-brand'
            : 'bg-auth-border';
        const text = onBlue
          ? on || done
            ? 'text-on-brand'
            : 'text-scan-step-text'
          : dark
          ? on
            ? 'text-on-brand'
            : 'text-scan-step-text'
          : on
            ? 'text-auth-brand'
            : 'text-auth-text-muted';
        return (
          <View key={step} className="flex-1 gap-[6px]">
            <View className={`h-[4px] rounded-[2px] ${bar}`} />
            <Text className={`font-manrope-bold text-[11px] ${text}`}>{step}</Text>
          </View>
        );
      })}
    </View>
  );
}
