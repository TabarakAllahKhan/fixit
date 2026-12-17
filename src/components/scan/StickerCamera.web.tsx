import { useImperativeHandle, useRef, type Ref } from 'react';
import { StyleSheet } from 'react-native';
import { CameraView } from 'expo-camera';
import { photoFromCapture } from '@/lib/sticker-photo';
import type { StickerCameraHandle, StickerCameraProps } from './sticker-camera-types';

/**
 * Web has no VisionCamera or ML Kit: a plain preview with the manual shutter.
 * It never reports samples, so nothing is captured automatically.
 */
export function StickerCamera({ ref, onReady, onError }: StickerCameraProps & { ref?: Ref<StickerCameraHandle> }) {
  const cameraRef = useRef<CameraView>(null);

  useImperativeHandle(
    ref,
    () => ({
      async takePhoto() {
        return photoFromCapture(await cameraRef.current?.takePictureAsync({ quality: 0.7 }));
      },
    }),
    [],
  );

  return (
    <CameraView
      ref={cameraRef}
      style={StyleSheet.absoluteFill}
      facing="back"
      onCameraReady={onReady}
      onMountError={onError}
    />
  );
}
