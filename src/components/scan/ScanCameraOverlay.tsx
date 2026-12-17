import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ApplianceArt, type ApplianceArtKind } from '@/components/auth/ApplianceArt';
import { FormMessage } from '@/components/auth/FormMessage';
import { LottieIcon } from '@/components/profile/LottieIcon';
import { authColors, scanColors } from '@/constants/theme';
import { useLoopingValue } from '@/hooks/useLoopingValue';
import type { Rect as GuideRect } from '@/lib/sticker-autocapture';
import { GalleryButton, ManualEntryLink, ShutterButton } from './ScanButtons';
import { ScanStepper } from './ScanStepper';

const SPOTS: { kind: ApplianceArtKind; label: string; dot: { left?: number; right?: number; top?: number; bottom?: number } }[] = [
  { kind: 'washer', label: 'Inside the door', dot: { left: 24, top: 20 } },
  { kind: 'fridge', label: 'On the back', dot: { right: 6, top: 8 } },
  { kind: 'kettle', label: 'Underneath', dot: { left: 15, bottom: 0 } },
];

const RADIUS = 16;

/** Dim layer with a rounded window over the guide. */
function Mask({ width, height, guide }: { width: number; height: number; guide: GuideRect }) {
  const { x, y, w, h } = guide;
  const window = `M${x + RADIUS} ${y}h${w - RADIUS * 2}a${RADIUS} ${RADIUS} 0 0 1 ${RADIUS} ${RADIUS}v${h - RADIUS * 2}a${RADIUS} ${RADIUS} 0 0 1 -${RADIUS} ${RADIUS}h-${w - RADIUS * 2}a${RADIUS} ${RADIUS} 0 0 1 -${RADIUS} -${RADIUS}v-${h - RADIUS * 2}a${RADIUS} ${RADIUS} 0 0 1 ${RADIUS} -${RADIUS}Z`;
  return (
    <Svg width={width} height={height} style={StyleSheet.absoluteFill} pointerEvents="none">
      <Path d={`M0 0H${width}V${height}H0Z ${window}`} fill={scanColors.scrim} fillRule="evenodd" />
    </Svg>
  );
}

/** The mockup's scan beam; its corners turn green while the sticker is held steady. */
function Viewfinder({ guide, ready }: { guide: GuideRect; ready: boolean }) {
  // The animation is drawn 240×150 with its corners inset 10 units.
  const inset = { x: (guide.w * 10) / 240, y: (guide.h * 10) / 150 };
  const corner = 'absolute h-[24px] w-[24px] border-auth-online';
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: guide.x, top: guide.y, width: guide.w, height: guide.h }}>
      <LottieIcon name="scanBeam" size={guide.w} height={guide.h} />
      {ready ? (
        <View style={{ position: 'absolute', left: inset.x - 2, right: inset.x - 2, top: inset.y - 2, bottom: inset.y - 2 }}>
          <View className={`${corner} left-0 top-0 border-l-4 border-t-4`} />
          <View className={`${corner} right-0 top-0 border-r-4 border-t-4`} />
          <View className={`${corner} bottom-0 left-0 border-b-4 border-l-4`} />
          <View className={`${corner} bottom-0 right-0 border-b-4 border-r-4`} />
        </View>
      ) : null}
    </View>
  );
}

/** "Where's the sticker?": three places, each with a breathing dot. */
function WhereCards() {
  const breathe = useLoopingValue({ half: 900, rest: 1 });
  const dotStyle = useAnimatedStyle(() => ({
    opacity: 0.6 + breathe.get() * 0.4,
    transform: [{ scale: 0.85 + breathe.get() * 0.15 }],
  }));

  return (
    <>
      <Text className="mb-[8px] font-manrope-bold text-[13px] text-on-brand">Where&apos;s the sticker?</Text>
      <View className="mb-[16px] flex-row gap-[8px]">
        {SPOTS.map((spot) => (
          <View
            key={spot.kind}
            accessible
            accessibilityLabel={spot.label}
            className="flex-1 items-center gap-[4px] rounded-[16px] border border-scan-glass-border bg-scan-glass-soft px-[4px] py-[8px]"
          >
            <View className="h-[40px] w-[40px]">
              <ApplianceArt kind={spot.kind} size={40} />
              <Animated.View style={[{ position: 'absolute', ...spot.dot }, dotStyle]}>
                <View className="h-[16px] w-[16px] items-center justify-center rounded-full bg-scan-hotspot-halo">
                  <View className="h-[10px] w-[10px] rounded-full bg-auth-accent" />
                </View>
              </Animated.View>
            </View>
            <Text className="text-center font-manrope-bold text-[11px] text-on-brand">{spot.label}</Text>
          </View>
        ))}
      </View>
    </>
  );
}

interface Props {
  /** Size of the camera screen, which the preview fills. */
  view: { width: number; height: number };
  guide: GuideRect | null;
  /** The free space between the top and bottom controls, in screen coordinates. */
  onAreaLayout(event: LayoutChangeEvent): void;
  guidance: string;
  ready: boolean;
  /** Development builds only: live measurements for tuning. */
  metrics?: ReactNode;
  error: string | null;
  cameraReady: boolean;
  capturing: boolean;
  picking: boolean;
  onClose(): void;
  onGallery(): void;
  onShutter(): void;
  onManual(): void;
}

/** Everything drawn over the live preview (scanner mockup, Concept B, step 1). */
export function ScanCameraOverlay(props: Props) {
  const insets = useSafeAreaInsets();
  const { view, guide, ready } = props;
  const [barHeight, setBarHeight] = useState(0);

  return (
    <>
      {guide ? (
        <>
          <Mask width={view.width} height={view.height} guide={guide} />
          <Viewfinder guide={guide} ready={ready} />
        </>
      ) : null}

      <View className="px-[24px]" style={{ paddingTop: insets.top + 8 }}>
        <View className="-mx-[8px] flex-row items-center justify-between">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close"
            onPress={props.onClose}
            className="h-[44px] w-[44px] items-center justify-center rounded-full border border-scan-glass-border bg-scan-glass"
          >
            <Ionicons name="close" size={22} color={authColors.onBrand} />
          </Pressable>
          <Text accessibilityRole="header" className="font-manrope-bold text-[16px] text-on-brand">
            Scan model sticker
          </Text>
          <View className="w-[44px]" />
        </View>
        <View className="mt-[8px]">
          <ScanStepper current={0} tone="dark" />
        </View>
        <View className="mt-[16px] min-h-[40px] items-center">
          <View className="rounded-full border border-scan-glass-border bg-scan-pill px-[14px] py-[8px]">
            <Text accessibilityLiveRegion="polite" className="text-center font-manrope-semibold text-[14px] text-on-brand">
              {props.guidance}
            </Text>
          </View>
        </View>
        {props.metrics}
      </View>

      <View className="min-h-[80px] flex-1" onLayout={props.onAreaLayout} />

      <View
        className="px-[24px] pt-[32px]"
        style={{ paddingBottom: insets.bottom + 8 }}
        onLayout={(event) => setBarHeight(event.nativeEvent.layout.height)}
      >
        {barHeight > 0 ? (
          <Svg width={view.width} height={barHeight} style={StyleSheet.absoluteFill} pointerEvents="none">
            <Defs>
              <LinearGradient id="scanBar" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={scanColors.camera} stopOpacity={0} />
                <Stop offset="0.3" stopColor={scanColors.barFade} />
                <Stop offset="1" stopColor={scanColors.barFade} />
              </LinearGradient>
            </Defs>
            <Rect width={view.width} height={barHeight} fill="url(#scanBar)" />
          </Svg>
        ) : null}
        {props.error ? (
          <View className="mb-[12px]">
            <FormMessage message={props.error} />
          </View>
        ) : null}
        <WhereCards />
        <View className="flex-row items-center justify-between">
          <View className="w-[96px] items-start">
            <GalleryButton onPress={props.onGallery} loading={props.picking} disabled={props.capturing} />
          </View>
          <ShutterButton onPress={props.onShutter} disabled={!props.cameraReady} busy={props.capturing} />
          <View className="w-[96px]" />
        </View>
        <View className="mt-[8px]">
          <ManualEntryLink tone="dark" onPress={props.onManual} />
        </View>
      </View>
    </>
  );
}
