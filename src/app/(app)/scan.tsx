import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { useCameraPermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import * as Linking from 'expo-linking';
import Ionicons from '@expo/vector-icons/Ionicons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { FormMessage } from '@/components/auth/FormMessage';
import { BlueSubmitButton } from '@/components/auth/BlueSubmitButton';
import { FocusedStatusBar } from '@/components/auth/FocusedStatusBar';
import { LottieIcon } from '@/components/profile/LottieIcon';
import { ManualEntryLink, ScanSecondaryButton } from '@/components/scan/ScanButtons';
import { ScanCameraOverlay } from '@/components/scan/ScanCameraOverlay';
import { ScanReadingView } from '@/components/scan/ScanReadingView';
import { ScanStepper } from '@/components/scan/ScanStepper';
import { StickerCamera } from '@/components/scan/StickerCamera';
import type { FrameSample, StickerCameraHandle } from '@/components/scan/sticker-camera-types';
import { authColors, authShadows, fontFamily, scanColors, spacing } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { ApiError } from '@/lib/api';
import {
  AUTO_CAPTURE,
  createStabilityTracker,
  evaluateSample,
  GUIDANCE_TEXT,
  guideRect,
  sampleSignature,
  type GuidanceKind,
} from '@/lib/sticker-autocapture';
import {
  isEmptyScan,
  isRetryableScanError,
  stickerScanErrorMessage,
  toStickerIntakeParams,
} from '@/lib/sticker-scan';
import { scanStickerPhoto } from '@/lib/sticker-scan-api';
import {
  CAMERA_START_ERROR,
  getCameraAccess,
  photoErrorMessage,
  photoFromPickerResult,
  type PhotoSource,
  type StickerPhoto,
} from '@/lib/sticker-photo';

const INITIAL_GUIDANCE = 'Fit the model sticker inside the frame';

/**
 * Model-sticker capture. Every state keeps two ways forward that do not need
 * the camera: choosing a photo from the gallery and entering details manually.
 */
export default function Scan() {
  const window = useWindowDimensions();
  const router = useRouter();
  const { accessToken } = useAuth();
  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<StickerCameraHandle>(null);
  const capturingRef = useRef(false);
  const pickingRef = useRef(false);

  const [photo, setPhoto] = useState<{ value: StickerPhoto; source: PhotoSource } | null>(null);
  const [focused, setFocused] = useState(true);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraFailed, setCameraFailed] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [picking, setPicking] = useState(false);
  const [requesting, setRequesting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<{ message: string; retryable: boolean } | null>(null);
  const scanningRef = useRef(false);
  const scanTokenRef = useRef(0);
  const focusedRef = useRef(true);
  // Bumped when the screen is left, so a capture still in flight is dropped.
  const captureTokenRef = useRef(0);

  // Auto-capture: what the preview shows, what to say, and when to shoot.
  const [tracker] = useState(createStabilityTracker);
  const autoCapturingRef = useRef(false);
  const [appActive, setAppActive] = useState(true);
  const [view, setView] = useState({ width: window.width, height: window.height });
  const [area, setArea] = useState<{ y: number; height: number } | null>(null);
  const [guidance, setGuidance] = useState<GuidanceKind | 'steady' | null>(null);
  const [metrics, setMetrics] = useState<string | null>(null);
  const guide = area ? guideRect(view.width, area.y, area.height) : null;

  const resetGuidance = useCallback(() => {
    tracker.reset(Date.now());
    setGuidance(null);
  }, [tracker]);

  // Backgrounding the app does not blur the screen, so release the camera there too.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      setAppActive(state === 'active');
      if (state !== 'active') resetGuidance();
    });
    return () => subscription.remove();
  }, [resetGuidance]);

  // Guidance must not outlive the recognitions it came from.
  const watching = focused && appActive && !photo;
  useEffect(() => {
    if (!watching) return undefined;
    const timer = setInterval(() => {
      if (tracker.expire(Date.now())) setGuidance('search');
    }, 250);
    return () => clearInterval(timer);
  }, [watching, tracker]);

  // Only one camera preview may be active; release it when the screen is
  // covered (e.g. by manual entry) and remount it on return.
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      focusedRef.current = true;
      resetGuidance();
      return () => {
        focusedRef.current = false;
        setFocused(false);
        setCameraReady(false);
        captureTokenRef.current += 1;
      };
    }, [resetGuidance]),
  );

  // A new photo starts a fresh review; any in-flight scan of the old one is ignored.
  function showPhoto(value: StickerPhoto, source: PhotoSource): void {
    scanTokenRef.current += 1;
    scanningRef.current = false;
    setScanning(false);
    setScanError(null);
    setPhoto({ value, source });
    // The preview unmounts with the camera; it reports ready again on return.
    setCameraReady(false);
  }

  const enterManually = useCallback(() => router.push('/diagnose/new'), [router]);

  async function pickFromGallery(): Promise<void> {
    if (pickingRef.current || capturingRef.current || autoCapturingRef.current) return;
    pickingRef.current = true;
    setPicking(true);
    setError(null);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7 });
      // Cancelling leaves the current state unchanged; it is not an error.
      if (result.canceled) return;
      const picked = photoFromPickerResult(result);
      if (picked) showPhoto(picked, 'gallery');
      else setError(photoErrorMessage('gallery'));
    } catch {
      setError(photoErrorMessage('gallery'));
    } finally {
      pickingRef.current = false;
      setPicking(false);
    }
  }

  /** Takes one photo; null if it failed or the screen was left meanwhile. */
  async function capturePhoto(): Promise<StickerPhoto | null> {
    if (capturingRef.current) return null;
    capturingRef.current = true;
    const token = captureTokenRef.current;
    setCapturing(true);
    setError(null);
    try {
      const captured = (await cameraRef.current?.takePhoto()) ?? null;
      if (token !== captureTokenRef.current) return null;
      if (!captured) {
        setError(photoErrorMessage('camera'));
        return null;
      }
      showPhoto(captured, 'camera');
      return captured;
    } catch {
      if (token === captureTokenRef.current) setError(photoErrorMessage('camera'));
      return null;
    } finally {
      capturingRef.current = false;
      setCapturing(false);
    }
  }

  async function takePhoto(): Promise<void> {
    if (!cameraReady || autoCapturingRef.current) return;
    await capturePhoto();
  }

  // The sticker is framed and steady: take one photo and read that same photo.
  // A failure is never recaptured automatically: the tracker stays fired until
  // the user comes back to the camera, and the shutter still works.
  function autoCapture(): void {
    autoCapturingRef.current = true;
    void capturePhoto()
      .then((captured) => (captured ? readPhoto(captured) : undefined))
      .finally(() => {
        autoCapturingRef.current = false;
      });
  }

  function onSample({ lines, luma }: FrameSample): void {
    if (!cameraReady || !guide || photo || !focusedRef.current) return;
    if (capturingRef.current || pickingRef.current || autoCapturingRef.current) return;
    const evaluation = evaluateSample(lines, luma, guide, AUTO_CAPTURE, tracker.holding());
    const now = Date.now();
    const phase = tracker.step(evaluation, sampleSignature(lines), guide.w, now);
    if (phase === null) return; // The same recognition again.
    setGuidance(tracker.show(phase === 'searching' ? evaluation.guidance : 'steady', now));
    if (__DEV__) {
      setMetrics(
        `width ${evaluation.coverage.toFixed(2)} · line ${evaluation.linePx.toFixed(0)}px · off ${evaluation.offset.toFixed(2)} · light ${evaluation.luma?.toFixed(0) ?? '?'}`,
      );
    }
    if (phase === 'capture') autoCapture();
  }

  function onAreaLayout(event: LayoutChangeEvent): void {
    const { y, height } = event.nativeEvent.layout;
    setArea({ y, height });
  }

  // Upload the reviewed photo for brand/model reading. The ref blocks a second
  // tap before React re-renders; the token drops a result that arrives after
  // the user discarded the photo or left the screen.
  async function readPhoto(target: StickerPhoto | undefined = photo?.value): Promise<void> {
    if (!target || scanningRef.current) return;
    scanningRef.current = true;
    const token = ++scanTokenRef.current;
    setScanning(true);
    setScanError(null);
    setError(null);
    try {
      const result = await scanStickerPhoto(accessToken, target.uri);
      if (token !== scanTokenRef.current || !focusedRef.current) return;
      if (isEmptyScan(result)) {
        // Nothing usable: stay on the photo with the retake guidance.
        setScanError({
          message:
            result.message ?? 'We could not read the brand or model from this photo. Try a clearer photo, or enter the details yourself.',
          retryable: false,
        });
        return;
      }
      router.push({ pathname: '/diagnose/new', params: toStickerIntakeParams(result) });
    } catch (scanFailure) {
      if (token !== scanTokenRef.current) return;
      const code = scanFailure instanceof ApiError ? scanFailure.code : 'UNKNOWN';
      const status = scanFailure instanceof ApiError ? scanFailure.status : 0;
      setScanError({ message: stickerScanErrorMessage(code, status), retryable: isRetryableScanError(code, status) });
    } finally {
      if (token === scanTokenRef.current) {
        scanningRef.current = false;
        setScanning(false);
      }
    }
  }

  async function askForCamera(): Promise<void> {
    setRequesting(true);
    try {
      await requestPermission();
    } catch {
      setError('Camera permission could not be requested. Choose a photo from your gallery instead.');
    } finally {
      setRequesting(false);
    }
  }

  async function openSettings(): Promise<void> {
    try {
      await Linking.openSettings();
    } catch {
      setError('Settings could not be opened. Choose a photo from your gallery instead.');
    }
  }

  function discardPhoto(): void {
    // Invalidate any in-flight scan for the discarded photo.
    scanTokenRef.current += 1;
    scanningRef.current = false;
    setScanning(false);
    setScanError(null);
    setPhoto(null);
    setError(null);
    resetGuidance();
  }

  // The panel screens keep the navigation header, for the way back.
  const panelHeader = (
    <Stack.Screen
      options={{ headerShown: true, headerStyle: { backgroundColor: authColors.background }, headerTintColor: authColors.textPrimary }}
    />
  );

  // Preview works regardless of camera permission (gallery photos need none).
  if (photo) {
    const fromGallery = photo.source === 'gallery';
    return (
      <SafeAreaView style={styles.panel} edges={['bottom', 'left', 'right']}>
        {panelHeader}
        <ScrollView contentContainerStyle={styles.panelContent} showsVerticalScrollIndicator={false}>
          <View className="mb-[24px]">
            <ScanStepper current={1} tone="light" />
          </View>
          {scanning ? (
            <ScanReadingView uri={photo.value.uri} photoWidth={window.width - spacing.screen * 2} />
          ) : (
            <>
              <Text style={styles.title}>Check your photo</Text>
              <Text style={styles.body}>
                Make sure the brand and model number are sharp and fully in view. We will read them for you, and you
                can check and correct them before starting.
              </Text>
              <View style={styles.previewFrame}>
                <Image
                  source={{ uri: photo.value.uri }}
                  style={styles.preview}
                  resizeMode="contain"
                  accessibilityLabel="Photo of the model sticker"
                  onError={() => {
                    setPhoto(null);
                    setError(photoErrorMessage(photo.source));
                  }}
                />
              </View>
              {scanError || error ? (
                <View style={styles.message}>
                  <FormMessage message={scanError?.message ?? error ?? ''} />
                </View>
              ) : null}
            </>
          )}
          <View style={styles.actions}>
            {/* Without a retryable failure the primary action is reading the photo. */}
            {!scanning && (!scanError || scanError.retryable) ? (
              <BlueSubmitButton
                label={scanError ? 'Try again' : 'Use this photo'}
                loadingLabel="Reading your sticker…"
                onPress={() => void readPhoto()}
              />
            ) : null}
            {scanning ? null : (
              <>
                <ScanSecondaryButton
                  label={fromGallery ? 'Choose another photo' : 'Retake photo'}
                  icon={fromGallery ? 'images-outline' : 'camera-reverse-outline'}
                  onPress={fromGallery ? () => void pickFromGallery() : discardPhoto}
                  loading={picking}
                />
                {fromGallery ? null : (
                  <ScanSecondaryButton
                    label="Choose from gallery"
                    icon="images-outline"
                    onPress={() => void pickFromGallery()}
                    loading={picking}
                  />
                )}
              </>
            )}
            <ManualEntryLink onPress={enterManually} />
          </View>
        </ScrollView>
      </SafeAreaView>
    );
  }

  const access = getCameraAccess(permission);

  if (access === 'loading') {
    return (
      <View style={[styles.panel, styles.center]}>
        {panelHeader}
        <ActivityIndicator color={authColors.brand} accessibilityLabel="Checking camera access" />
      </View>
    );
  }

  if (access !== 'granted' || cameraFailed) {
    const blocked = access === 'blocked';
    const title = cameraFailed ? 'Camera unavailable' : blocked ? 'Camera access is off' : 'Allow camera access';
    const body = cameraFailed
      ? CAMERA_START_ERROR
      : blocked
        ? 'Camera access is turned off for Fix-It. Turn it on in Settings, or use a photo from your gallery instead.'
        : 'Fix-It uses the camera to photograph the model sticker on your appliance. You can also use a photo from your gallery.';

    return (
      <SafeAreaView style={styles.panel} edges={['bottom', 'left', 'right']}>
        {panelHeader}
        <ScrollView contentContainerStyle={styles.panelContent} showsVerticalScrollIndicator={false}>
          <View className="mb-[8px] h-[200px] w-[200px] items-center justify-center self-center">
            <View className="absolute">
              <LottieIcon name="orb" size={200} />
            </View>
            <View className="h-[96px] w-[96px] items-center justify-center rounded-[32px] bg-auth-brand" style={authShadows.cta}>
              {cameraFailed || blocked ? (
                <Ionicons name="videocam-off-outline" size={48} color={authColors.onBrand} />
              ) : (
                <LottieIcon name="photoLight" size={72} />
              )}
            </View>
          </View>
          <Text style={[styles.title, styles.centered]}>{title}</Text>
          <Text style={[styles.body, styles.centered]}>{body}</Text>
          {error ? (
            <View style={styles.message}>
              <FormMessage message={error} />
            </View>
          ) : null}
          <View style={styles.actions}>
            {cameraFailed ? (
              <BlueSubmitButton
                label="Try the camera again"
                loadingLabel="Waiting…"
                onPress={() => {
                  setCameraFailed(false);
                  setError(null);
                }}
              />
            ) : blocked ? (
              <BlueSubmitButton label="Open settings" loadingLabel="Waiting…" onPress={() => void openSettings()} />
            ) : (
              <BlueSubmitButton
                label="Allow camera"
                loadingLabel="Waiting…"
                loading={requesting}
                onPress={() => void askForCamera()}
              />
            )}
            <ScanSecondaryButton
              label="Choose from gallery"
              icon="images-outline"
              onPress={() => void pickFromGallery()}
              loading={picking}
            />
            <ManualEntryLink onPress={enterManually} />
          </View>
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <View
      style={styles.cameraScreen}
      onLayout={(event) => {
        const { width, height } = event.nativeEvent.layout;
        setView({ width, height });
      }}
    >
      <Stack.Screen options={{ headerShown: false }} />
      <FocusedStatusBar />
      {focused ? (
        <StickerCamera
          ref={cameraRef}
          active={appActive}
          onReady={() => setCameraReady(true)}
          onError={() => {
            setCameraReady(false);
            setCameraFailed(true);
          }}
          onSample={onSample}
        />
      ) : null}
      <ScanCameraOverlay
        view={view}
        guide={guide}
        onAreaLayout={onAreaLayout}
        guidance={guidance ? GUIDANCE_TEXT[guidance] : INITIAL_GUIDANCE}
        ready={guidance === 'steady'}
        metrics={
          __DEV__ && metrics ? (
            <Text className="text-center font-manrope text-[11px] text-on-brand">{metrics}</Text>
          ) : null
        }
        error={error}
        cameraReady={cameraReady}
        capturing={capturing}
        picking={picking}
        onClose={() => router.back()}
        onGallery={() => void pickFromGallery()}
        onShutter={() => void takePhoto()}
        onManual={enterManually}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { flex: 1, backgroundColor: authColors.background },
  center: { alignItems: 'center', justifyContent: 'center' },
  panelContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: spacing.screen,
    paddingVertical: spacing.xl,
  },
  title: { fontFamily: fontFamily.bold, fontSize: 24, lineHeight: 30, color: authColors.textPrimary },
  body: {
    marginTop: spacing.sm,
    fontFamily: fontFamily.regular,
    fontSize: 14,
    lineHeight: 22,
    color: authColors.textSecondary,
  },
  centered: { textAlign: 'center' },
  message: { marginTop: spacing.lg },
  actions: { marginTop: spacing.xl, gap: spacing.md },
  previewFrame: {
    marginTop: spacing.xl,
    height: 280,
    borderRadius: 24,
    backgroundColor: scanColors.thumb,
    overflow: 'hidden',
  },
  preview: { width: '100%', height: '100%' },
  cameraScreen: { flex: 1, backgroundColor: scanColors.camera },
});
