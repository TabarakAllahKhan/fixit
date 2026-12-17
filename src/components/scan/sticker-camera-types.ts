import type { TextLineBox } from '@/lib/sticker-autocapture';
import type { StickerPhoto } from '@/lib/sticker-photo';

/** What the preview currently shows, in preview coordinates. */
export interface FrameSample {
  lines: TextLineBox[];
  /** Mean brightness 0–255, or null if it could not be measured. */
  luma: number | null;
}

export interface StickerCameraHandle {
  takePhoto(): Promise<StickerPhoto | null>;
}

export interface StickerCameraProps {
  /** False while the app is in the background: releases the camera. */
  active: boolean;
  onReady(): void;
  onError(): void;
  onSample(sample: FrameSample): void;
}
