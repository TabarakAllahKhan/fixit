import { Text, useWindowDimensions, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { PressableScale } from '@/components/home/motion';
import { ScannerMotif } from '@/components/home/ScannerMotif';
import { colors, shadows } from '@/constants/theme';
import { useCompactHeight } from '@/hooks/useCompactHeight';

// ScannerMotif renders at 104dp; 80/104 fits it into the 80×80 slot.
const MOTIF_SCALE = 80 / 104;
const MOTIF_MIN_WIDTH = 360;

interface Props {
  onScan: () => void;
}

/**
 * Diagnosis entry point: scan the model sticker. Typing the details by hand
 * lives in the Quick Actions row; both paths end in the same diagnosis intake.
 */
export function ScanHero({ onScan }: Props) {
  const compact = useCompactHeight();
  const { width } = useWindowDimensions();
  // The one-line tag needs ~200dp; below this width there is no room beside the motif.
  const showMotif = !compact && width >= MOTIF_MIN_WIDTH;

  return (
    <View className={`overflow-hidden rounded-hero bg-brand ${compact ? 'p-4' : 'px-6 py-5'}`}>
      {showMotif && (
        <View
          pointerEvents="none"
          accessible
          accessibilityLabel="Model sticker scanning frame"
          // Dedicated 80×80 slot on the right, vertically centred in the hero (Penpot Rev 3).
          className="absolute inset-y-0 right-4 justify-center"
        >
          <View className="h-20 w-20 items-center justify-center">
            <View style={{ transform: [{ scale: MOTIF_SCALE }] }}>
              <ScannerMotif />
            </View>
          </View>
        </View>
      )}

      {!compact && (
        <View className="mb-3 flex-row items-center gap-1.5 self-start rounded-pill bg-brand-pressed py-1 pl-2 pr-2.5">
          <View className="h-1.5 w-1.5 rounded-full bg-accent" />
          <Text numberOfLines={1} className="font-manrope-bold text-eyebrow text-accent">
            AI-ASSISTED DIAGNOSIS
          </Text>
        </View>
      )}

      <View className={compact ? 'gap-1' : 'max-w-[168px] gap-1.5'}>
        <Text
          className={`font-manrope-bold text-on-brand ${compact ? 'text-hero-title-compact' : 'text-hero-title'}`}
        >
          {compact ? 'Diagnose any appliance issue' : 'Diagnose any\nappliance issue'}
        </Text>
        <Text className="font-manrope text-body-sm text-brand-soft">
          {compact ? 'Scan the model sticker, or type the details.' : 'Scan the model sticker or type the details.'}
        </Text>
      </View>

      <PressableScale
        accessibilityRole="button"
        accessibilityLabel="Scan model sticker"
        onPress={onScan}
        containerStyle={{ alignSelf: 'flex-start' }}
        className={`flex-row items-center justify-center gap-2 rounded-pill bg-accent px-[22px] ${
          compact ? 'mt-3 h-11' : 'mt-4 h-12'
        }`}
        style={({ pressed }) => (pressed ? { ...shadows.heroCta, opacity: 0.85 } : shadows.heroCta)}
      >
        <Text className="font-manrope-bold text-body text-primary">Scan model sticker</Text>
        <Ionicons name="arrow-forward" size={16} color={colors.textPrimary} />
      </PressableScale>
    </View>
  );
}
