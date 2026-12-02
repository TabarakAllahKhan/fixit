import type { ReactNode } from 'react';
import { Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Entrance, PressableScale } from '@/components/home/motion';
import { colors, homeMotion, shadows } from '@/constants/theme';
import { useCompactHeight } from '@/hooks/useCompactHeight';

interface Props {
  onScan: () => void;
  onEnterDetails: () => void;
}

interface Feature {
  key: 'scan' | 'details';
  label: string;
  caption: string;
  primary: boolean;
  onPress: () => void;
  icon: (color: string, size: number) => ReactNode;
}

const FILL = { flex: 1 } as const;

/**
 * Two featured shortcuts, each wired to an existing route: scan the sticker or
 * enter the details by hand. Appliances now live in the Appliances tab.
 */
export function QuickActions({ onScan, onEnterDetails }: Props) {
  const compact = useCompactHeight();

  const features: Feature[] = [
    {
      key: 'scan',
      label: 'Scan sticker',
      caption: 'Read the model label',
      primary: true,
      onPress: onScan,
      icon: (color, size) => <Ionicons name="scan-outline" size={size} color={color} />,
    },
    {
      key: 'details',
      label: 'Enter details',
      caption: 'Type brand and model',
      primary: false,
      onPress: onEnterDetails,
      icon: (color, size) => <Ionicons name="create-outline" size={size} color={color} />,
    },
  ];

  return (
    <View className="gap-3">
      <View className="flex-row gap-3">
        {features.map((feature) => (
          <Entrance key={feature.key} spec={homeMotion.entrance[feature.key]} style={FILL}>
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel={feature.label}
              onPress={feature.onPress}
              containerStyle={FILL}
              className={`flex-1 justify-between rounded-card border p-3 ${compact ? 'min-h-[92px]' : 'min-h-[104px]'} ${
                feature.primary ? 'border-brand bg-brand-soft' : 'border-border bg-surface'
              }`}
              style={({ pressed }) => {
                if (feature.primary) return pressed ? { opacity: 0.85 } : undefined;
                return pressed
                  ? { backgroundColor: colors.surfaceAlt, borderColor: colors.brand }
                  : shadows.card;
              }}
            >
              <View className="flex-row items-center justify-between">
                <View
                  className={`items-center justify-center rounded-full ${compact ? 'h-8 w-8' : 'h-10 w-10'} ${
                    feature.primary ? 'bg-brand' : 'bg-brand-soft'
                  }`}
                >
                  {feature.icon(feature.primary ? colors.textOnBrand : colors.brand, compact ? 16 : 20)}
                </View>
                <MaterialCommunityIcons
                  name="arrow-top-right"
                  size={18}
                  color={feature.primary ? colors.brand : colors.textSecondary}
                />
              </View>
              <View className="gap-0.5">
                <Text className="font-manrope-bold text-card-title text-primary">{feature.label}</Text>
                {!compact && <Text className="font-manrope text-caption text-secondary">{feature.caption}</Text>}
              </View>
            </PressableScale>
          </Entrance>
        ))}
      </View>
    </View>
  );
}
