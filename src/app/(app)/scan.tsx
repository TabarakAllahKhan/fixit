import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import * as Linking from 'expo-linking';
import Ionicons from '@expo/vector-icons/Ionicons';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { AuthPrimaryButton } from '@/components/auth/AuthPrimaryButton';
import { FormMessage } from '@/components/auth/FormMessage';
import { ManualEntryLink, ScanSecondaryButton, ShutterButton } from '@/components/scan/ScanButtons';
import { colors, fontFamily, spacing } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { ApiError } from '@/lib/api';
import { createCountdown } from '@/lib/countdown';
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
  photoFromCapture,
  photoFromPickerResult,
  type PhotoSource,
  type StickerPhoto,
} from '@/lib/sticker-photo';

const COUNTDOWN_SECONDS = 2;
/** Keeps the frame clear of the bottom bar (Start Scan, shutter row, manual link). */
const BAR_CLEARANCE = 244;

/**
 * Model-sticker capture. Every state keeps two ways forward that do not need
 * the camera: choosing a photo from the gallery and entering details manually.
 */
export default function Scan() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { accessToken } = useAuth();
  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView>(null);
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
  const [countdown] = useState(createCountdown);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  // Bumped when the screen is left, so a capture still in flight is dropped.
  const captureTokenRef = useRef(0);

  const cancelCountdown = useCallback(() => {
    countdown.cancel();
    setSecondsLeft(null);
  }, [countdown]);

  // Backgrounding the app does not blur the screen, so cancel there too.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') cancelCountdown();
    });
    return () => subscription.remove();
  }, [cancelCountdown]);

  // Only one camera preview may be active; release it when the screen is
  // covered (e.g. by manual entry) and remount it on return.
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      focusedRef.current = true;
      return () => {
        focusedRef.current = false;
        setFocused(false);
        setCameraReady(false);
        captureTokenRef.current += 1;
        cancelCountdown();
      };
    }, [cancelCountdown]),
  );

  // A new photo starts a fresh review; any in-flight scan of the old one is ignored.
  function showPhoto(value: StickerPhoto, source: PhotoSource): void {
    scanTokenRef.current += 1;
    scanningRef.current = false;
    setScanning(false);
    setScanError(null);
    setPhoto({ value, source });
  }

  const enterManually = useCallback(() => router.push('/diagnose/new'), [router]);

  async function pickFromGallery(): Promise<void> {
    if (pickingRef.current || capturingRef.current || countdown.isRunning()) return;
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
      const captured = photoFromCapture(await cameraRef.current?.takePictureAsync({ quality: 0.7 }));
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
    if (!cameraReady || countdown.isRunning()) return;
    await capturePhoto();
  }

  // Count down, take one photo and read that same photo. A failure is never
  // recaptured automatically: the preview offers the usual retry or retake.
  function startScan(): void {
    if (!cameraReady || capturingRef.current || pickingRef.current) return;
    setError(null);
    countdown.start(COUNTDOWN_SECONDS, setSecondsLeft, () => {
      setSecondsLeft(null);
      void capturePhoto().then((captured) => (captured ? readPhoto(captured) : undefined));
    });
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
  }

  // Preview works regardless of camera permission (gallery photos need none).
  if (photo) {
    const fromGallery = photo.source === 'gallery';
    return (
      <SafeAreaView style={styles.panel} edges={['bottom', 'left', 'right']}>
        <ScrollView contentContainerStyle={styles.panelContent} showsVerticalScrollIndicator={false}>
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
          <View style={styles.actions}>
            {/* Without a retryable failure the primary action is reading the photo. */}
            {!scanError || scanError.retryable ? (
              <AuthPrimaryButton
                label={scanError ? 'Try again' : 'Use this photo'}
                loadingLabel="Reading your sticker…"
                loading={scanning}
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
        <ActivityIndicator color={colors.brand} accessibilityLabel="Checking camera access" />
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
        <ScrollView contentContainerStyle={styles.panelContent} showsVerticalScrollIndicator={false}>
          <View style={styles.iconBadge}>
            <Ionicons name={cameraFailed || blocked ? 'videocam-off-outline' : 'camera-outline'} size={26} color={colors.brand} />
          </View>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.body}>{body}</Text>
          {error ? (
            <View style={styles.message}>
              <FormMessage message={error} />
            </View>
          ) : null}
          <View style={styles.actions}>
            {cameraFailed ? (
              <AuthPrimaryButton
                label="Try the camera again"
                onPress={() => {
                  setCameraFailed(false);
                  setError(null);
                }}
              />
            ) : blocked ? (
              <AuthPrimaryButton label="Open settings" onPress={() => void openSettings()} />
            ) : (
              <AuthPrimaryButton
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

  const counting = secondsLeft !== null;
  const busy = counting || capturing;

  return (
    <View style={styles.cameraScreen}>
      {focused ? (
        <CameraView
          ref={cameraRef}
          style={StyleSheet.absoluteFill}
          facing="back"
          onCameraReady={() => setCameraReady(true)}
          onMountError={() => {
            setCameraReady(false);
            setCameraFailed(true);
          }}
        />
      ) : null}

      <View pointerEvents="none" style={[styles.guide, { paddingBottom: BAR_CLEARANCE + insets.bottom }]}>
        <Text style={styles.guideText}>Position the model sticker inside the frame.</Text>
        <View style={styles.frame}>
          <View style={[styles.corner, styles.topLeft]} />
          <View style={[styles.corner, styles.topRight]} />
          <View style={[styles.corner, styles.bottomLeft]} />
          <View style={[styles.corner, styles.bottomRight]} />
          {counting ? (
            <View style={styles.countdown}>
              <Text
                style={styles.countdownText}
                accessibilityLiveRegion="assertive"
                accessibilityLabel={`Taking photo in ${secondsLeft}`}
              >
                {secondsLeft}
              </Text>
            </View>
          ) : null}
        </View>
        <Text style={styles.guideHint}>Usually inside the door, on the back or underneath</Text>
      </View>

      <View style={[styles.bar, { paddingBottom: insets.bottom + spacing.sm }]}>
        {error ? (
          <View style={styles.message}>
            <FormMessage message={error} />
          </View>
        ) : null}
        {/* While busy or not ready, a dark disabled button stays readable on the bar. */}
        {cameraReady && !busy && !picking ? (
          <AuthPrimaryButton label="Start Scan" onPress={startScan} />
        ) : (
          <ScanSecondaryButton label="Start Scan" tone="dark" onPress={startScan} disabled loading={busy} />
        )}
        <View style={styles.controls}>
          <View style={styles.side}>
            <ScanSecondaryButton
              label="Gallery"
              icon="images-outline"
              tone="dark"
              onPress={() => void pickFromGallery()}
              loading={picking}
              disabled={busy}
            />
          </View>
          <ShutterButton onPress={() => void takePhoto()} disabled={!cameraReady || counting} busy={capturing} />
          {/* Its own slot, so a repeated tap on Start Scan cannot cancel. */}
          <View style={styles.side}>
            {counting ? <ScanSecondaryButton label="Cancel" tone="dark" onPress={cancelCountdown} /> : null}
          </View>
        </View>
        <ManualEntryLink tone="dark" onPress={enterManually} />
      </View>
    </View>
  );
}

const CORNER = 28;

const styles = StyleSheet.create({
  panel: { flex: 1, backgroundColor: colors.background },
  center: { alignItems: 'center', justifyContent: 'center' },
  panelContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: spacing.screen,
    paddingVertical: spacing.xxl,
  },
  iconBadge: {
    width: 56,
    height: 56,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.brandSoft,
    marginBottom: spacing.lg,
  },
  title: { fontFamily: fontFamily.bold, fontSize: 24, lineHeight: 30, color: colors.heading },
  body: {
    marginTop: spacing.sm,
    fontFamily: fontFamily.regular,
    fontSize: 15,
    lineHeight: 22,
    color: colors.secondary,
  },
  message: { marginTop: spacing.lg },
  actions: { marginTop: spacing.xl, gap: spacing.md },
  previewFrame: {
    marginTop: spacing.xl,
    height: 360,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    overflow: 'hidden',
  },
  preview: { width: '100%', height: '100%' },
  cameraScreen: { flex: 1, backgroundColor: '#000' },
  guide: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.screen,
    gap: spacing.md,
  },
  guideText: { fontFamily: fontFamily.semiBold, fontSize: 15, lineHeight: 20, color: colors.white, textAlign: 'center' },
  guideHint: { fontFamily: fontFamily.regular, fontSize: 13, lineHeight: 18, color: colors.heroSubtitle, textAlign: 'center' },
  frame: { width: '86%', aspectRatio: 1.6 },
  countdown: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center' },
  countdownText: { fontFamily: fontFamily.bold, fontSize: 72, lineHeight: 88, color: colors.white },
  corner: { position: 'absolute', width: CORNER, height: CORNER, borderColor: colors.lime, borderWidth: 3 },
  topLeft: { top: 0, left: 0, borderRightWidth: 0, borderBottomWidth: 0, borderTopLeftRadius: 8 },
  topRight: { top: 0, right: 0, borderLeftWidth: 0, borderBottomWidth: 0, borderTopRightRadius: 8 },
  bottomLeft: { bottom: 0, left: 0, borderRightWidth: 0, borderTopWidth: 0, borderBottomLeftRadius: 8 },
  bottomRight: { bottom: 0, right: 0, borderLeftWidth: 0, borderTopWidth: 0, borderBottomRightRadius: 8 },
  bar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.sm },
  side: { width: 120 },
});
