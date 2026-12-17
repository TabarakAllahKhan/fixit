import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, type Ref } from 'react';
import { StyleSheet } from 'react-native';
import {
  Camera,
  CommonResolutions,
  useCameraDevice,
  useFrameOutput,
  usePhotoOutput,
  type CameraRef,
  type Frame,
} from 'react-native-vision-camera';
import { useTextRecognition, type TextRecognitionOptions } from 'react-native-vision-camera-ocr-plus';
import { scheduleOnRN } from 'react-native-worklets';
import {
  AUTO_CAPTURE,
  mlKitRotationDegrees,
  photoUriFromPath,
  uprightToBuffer,
  type Point,
  type TextLineBox,
} from '@/lib/sticker-autocapture';
import { photoFromCapture } from '@/lib/sticker-photo';
import type { StickerCameraHandle, StickerCameraProps } from './sticker-camera-types';

// Module constant: the recognizer is memoised on this object's identity.
const OCR_OPTIONS: TextRecognitionOptions = { language: 'latin', frameSkipThreshold: 2 };

/** A line as the frame thread sends it: two opposite corners in camera coordinates. */
interface CameraLine {
  text: string;
  a: Point;
  b: Point;
  px: number;
}

/**
 * Native camera of the scan screen: preview, on-device text recognition of the
 * preview frames (nothing leaves the phone), and one full-resolution photo on
 * demand.
 */
export function StickerCamera({ ref, active, onReady, onError, onSample }: StickerCameraProps & { ref?: Ref<StickerCameraHandle> }) {
  const device = useCameraDevice('back');
  const cameraRef = useRef<CameraRef>(null);
  const onSampleRef = useRef(onSample);
  const { scanText } = useTextRecognition(OCR_OPTIONS);
  const photoOutput = usePhotoOutput({
    targetResolution: CommonResolutions.UHD_4_3,
    qualityPrioritization: 'balanced',
  });

  useEffect(() => {
    onSampleRef.current = onSample;
  });

  // JS thread: camera coordinates to preview coordinates, which accounts for how
  // the preview crops the frame.
  const deliver = useCallback((lines: CameraLine[], luma: number | null) => {
    const camera = cameraRef.current;
    if (!camera) return;
    let boxes: TextLineBox[];
    try {
      boxes = lines.map((line) => {
        const a = camera.convertCameraPointToViewPoint(line.a);
        const b = camera.convertCameraPointToViewPoint(line.b);
        return {
          text: line.text,
          x: Math.min(a.x, b.x),
          y: Math.min(a.y, b.y),
          w: Math.abs(a.x - b.x),
          h: Math.abs(a.y - b.y),
          px: line.px,
        };
      });
    } catch {
      return; // The preview is not ready to convert yet.
    }
    onSampleRef.current({ lines: boxes, luma });
  }, []);

  const onFrame = useMemo(
    () => (frame: Frame) => {
      'worklet';
      try {
        // Every frame feeds the recognizer; it returns its latest finished result.
        const result = scanText(frame);
        const state = globalThis as { fixitSampledAt?: number };
        const now = Date.now();
        if (now - (state.fixitSampledAt ?? 0) < AUTO_CAPTURE.ANALYSIS_INTERVAL_MS) return;
        state.fixitSampledAt = now;

        const rotation = mlKitRotationDegrees(frame.orientation);
        const toCamera = (x: number, y: number) =>
          frame.convertFramePointToCameraPoint(uprightToBuffer(x, y, rotation, frame.width, frame.height));
        const lines: CameraLine[] = [];
        for (const block of result.blocks) {
          for (const line of block.lines) {
            // Only centre and size: the plugin's x / y are wrong on Android.
            const { boundingCenterX: cx, boundingCenterY: cy, width, height } = line.lineFrame;
            lines.push({
              text: line.lineText,
              a: toCamera(cx - width / 2, cy - height / 2),
              b: toCamera(cx + width / 2, cy + height / 2),
              px: height,
            });
          }
        }

        // Rough brightness of the middle of the frame, from a sparse grid.
        let luma: number | null = null;
        if (frame.hasPixelBuffer) {
          const pixels = new Uint8Array(frame.getPixelBuffer());
          let sum = 0;
          let samples = 0;
          for (let row = 0; row < 16; row++) {
            const y = Math.floor(frame.height * (0.2 + (0.6 * row) / 15));
            for (let column = 0; column < 24; column++) {
              const x = Math.floor(frame.width * (0.2 + (0.6 * column) / 23));
              const i = y * frame.bytesPerRow + x * 4;
              if (i + 2 < pixels.length) {
                sum += (pixels[i] + pixels[i + 1] + pixels[i + 2]) / 3;
                samples += 1;
              }
            }
          }
          if (samples > 0) luma = sum / samples;
        }

        scheduleOnRN(deliver, lines, luma);
      } catch {
        // A failed recognition is skipped; the screen expires stale guidance.
      } finally {
        frame.dispose();
      }
    },
    [scanText, deliver],
  );

  const frameOutput = useFrameOutput({
    // The OCR plugin needs RGB buffers on Android.
    pixelFormat: 'rgb',
    targetResolution: CommonResolutions.HD_16_9,
    onFrame,
  });

  useImperativeHandle(
    ref,
    () => ({
      async takePhoto() {
        const file = await photoOutput.capturePhotoToFile({ flashMode: 'off' }, {});
        return photoFromCapture(file.filePath ? { uri: photoUriFromPath(file.filePath) } : null);
      },
    }),
    [photoOutput],
  );

  if (!device) return null;

  return (
    <Camera
      ref={cameraRef}
      style={StyleSheet.absoluteFill}
      device={device}
      isActive={active}
      outputs={[frameOutput, photoOutput]}
      resizeMode="cover"
      onStarted={onReady}
      onError={onError}
    />
  );
}
