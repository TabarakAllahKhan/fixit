import { useCallback, useEffect, useMemo, useRef, useState, type PropsWithChildren } from 'react';
import { Modal, Platform, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { initialWindowMetrics, SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import { profileBlueShadows, sheetMotion } from '@/constants/theme';

interface Props extends PropsWithChildren {
  visible: boolean;
  /** Swipe down, backdrop tap and Android back. */
  onRequestClose: () => void;
  /** Runs once the sheet is fully gone, e.g. to open the photo library. */
  onClosed?: () => void;
  /** False while an action is running; the sheet then cannot be swiped away. */
  swipeEnabled?: boolean;
}

const timing = { duration: sheetMotion.duration, easing: Easing.out(Easing.cubic) };

/**
 * Bottom padding floor. Inside a Modal, Android can report a 0 inset while still
 * drawing behind the 3-button bar (48dp), so 56dp keeps the actions above it.
 */
const MIN_BOTTOM_PADDING = Platform.OS === 'android' ? 56 : 40;

interface SurfaceProps extends PropsWithChildren {
  onEscape: () => void;
}

/** A separate component so the insets come from the Modal's own SafeAreaProvider. */
function SheetSurface({ onEscape, children }: SurfaceProps) {
  const insets = useSafeAreaInsets();

  return (
    <View
      accessibilityViewIsModal
      onAccessibilityEscape={onEscape}
      className="w-full max-w-[480px] self-center rounded-t-[32px] bg-auth-surface px-[24px] pt-[12px]"
      style={[profileBlueShadows.sheet, { paddingBottom: Math.max(insets.bottom, MIN_BOTTOM_PADDING) }]}
    >
      <View className="mb-[16px] h-[5px] w-[40px] self-center rounded-[3px] bg-auth-border" />
      <View className="w-full">{children}</View>
    </View>
  );
}

/**
 * Penpot "Profile" bottom sheet: no Cancel button, swipe down to dismiss. The
 * Modal covers the tab dock and needs its own gesture root on Android. Animated
 * views carry only animated styles; colours and spacing sit on the plain views.
 */
export function BottomSheet({ visible, onRequestClose, onClosed, swipeEnabled = true, children }: Props) {
  const reduceMotion = useReducedMotion();
  const { height: windowHeight } = useWindowDimensions();
  const [mounted, setMounted] = useState(visible);
  const progress = useSharedValue(0);
  const sheetHeight = useSharedValue(windowHeight);
  /** Downward finger offset, added on top of the open/close position. */
  const dragY = useSharedValue(0);
  const wasMounted = useRef(false);

  if (visible && !mounted) setMounted(true);

  const unmount = useCallback(() => setMounted(false), []);

  useEffect(() => {
    if (!mounted) return;
    // Opening starts undragged. Closing keeps the offset so a swipe carries on down.
    if (visible) dragY.set(0);
    if (reduceMotion) {
      progress.set(visible ? 1 : 0);
      if (!visible) scheduleOnRN(unmount);
      return;
    }
    progress.set(
      withTiming(visible ? 1 : 0, timing, (finished) => {
        'worklet';
        if (finished && !visible) scheduleOnRN(unmount);
      }),
    );
  }, [mounted, visible, reduceMotion, progress, dragY, unmount]);

  // iOS reports dismissal through Modal.onDismiss; other platforms do not.
  useEffect(() => {
    if (mounted) {
      wasMounted.current = true;
    } else if (wasMounted.current) {
      wasMounted.current = false;
      if (Platform.OS !== 'ios') onClosed?.();
    }
  }, [mounted, onClosed]);

  const pan = useMemo(
    () =>
      Gesture.Pan()
        .enabled(swipeEnabled && visible)
        // Only a downward move claims the touch, so taps on the actions still work.
        .activeOffsetY(8)
        .onUpdate((event) => {
          dragY.set(Math.max(0, event.translationY));
        })
        .onEnd((event, success) => {
          const dismiss =
            success &&
            event.translationY > 0 &&
            (event.translationY > sheetMotion.dismissDistance || event.velocityY > sheetMotion.dismissVelocity);
          if (dismiss) {
            scheduleOnRN(onRequestClose);
          } else {
            dragY.set(reduceMotion ? 0 : withSpring(0, sheetMotion.snapBack));
          }
        }),
    [swipeEnabled, visible, reduceMotion, dragY, onRequestClose],
  );

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: progress.value * Math.max(0, 1 - dragY.value / sheetHeight.value),
  }));
  const sheetStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: (1 - progress.value) * sheetHeight.value + dragY.value }],
  }));

  return (
    <Modal
      visible={mounted}
      transparent
      animationType="none"
      statusBarTranslucent
      navigationBarTranslucent={false}
      onRequestClose={onRequestClose}
      onDismiss={onClosed}
    >
      <SafeAreaProvider initialMetrics={initialWindowMetrics}>
        <GestureHandlerRootView style={styles.root}>
          <Animated.View style={[StyleSheet.absoluteFill, backdropStyle]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close"
              onPress={onRequestClose}
              className="flex-1 bg-profile-scrim"
            />
          </Animated.View>
          <GestureDetector gesture={pan}>
            <Animated.View
              collapsable={false}
              style={sheetStyle}
              onLayout={(event) => sheetHeight.set(event.nativeEvent.layout.height)}
            >
              <SheetSurface onEscape={onRequestClose}>{children}</SheetSurface>
            </Animated.View>
          </GestureDetector>
        </GestureHandlerRootView>
      </SafeAreaProvider>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
});
