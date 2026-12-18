import { Platform } from 'react-native';
import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { ApiError } from '@/lib/api';
import { authenticatedUpload } from '@/lib/authenticated-api';
import { parseStickerScanResult, type StickerScanResult } from '@/lib/sticker-scan';

// Long side cap for the uploaded photo. Plenty for sticker text, keeps the
// JPEG well under the backend's 5 MB / 40 MP limits, and is decoded at this
// size so large camera photos never load at full resolution.
const MAX_UPLOAD_SIDE = 2400;
const JPEG_QUALITY = 0.85;
export const UPLOAD_NAME = 'sticker.jpg';
const UPLOAD_TYPE = 'image/jpeg';

/**
 * Re-encodes any picked or captured photo (including HEIC) as an upright JPEG,
 * the format the backend accepts, before upload.
 */
export async function prepareStickerJpeg(uri: string): Promise<string> {
  const context = ImageManipulator.manipulate(uri, { maxWidth: MAX_UPLOAD_SIDE, maxHeight: MAX_UPLOAD_SIDE });
  try {
    const rendered = await context.renderAsync();
    try {
      const saved = await rendered.saveAsync({ format: SaveFormat.JPEG, compress: JPEG_QUALITY });
      return saved.uri;
    } finally {
      rendered.release();
    }
  } finally {
    context.release();
  }
}

export type ImagePart = Blob | File | { name: string; type: string; bytes: () => Promise<Uint8Array> };

/**
 * The multipart `image` part for the prepared JPEG.
 *
 * In Expo SDK 58 the global `fetch` on iOS/Android is `expo/fetch`, whose
 * FormData encoder does NOT support React Native's `{ uri, name, type }`
 * objects: it throws before any request is sent. It accepts Blobs and
 * objects with `bytes()`, such as expo-file-system's `File` (the documented
 * SDK 58 upload pattern). On web, the saved image is a blob/data URL.
 */
export async function imagePart(jpegUri: string): Promise<ImagePart> {
  if (Platform.OS === 'web') {
    const blob = await (await fetch(jpegUri)).blob();
    return blob.type === UPLOAD_TYPE ? blob : new Blob([blob], { type: UPLOAD_TYPE });
  }
  const file = new File(jpegUri);
  if (!file.exists || file.size === 0) throw new Error('Prepared photo is missing or empty');
  // The encoder takes the part's Content-Type from `type`, which the native
  // module derives from the file. The backend only accepts JPEG/PNG/WebP, so
  // never let an empty or unexpected type through: send the same bytes with
  // the type we know they have.
  if (file.type === UPLOAD_TYPE) return file;
  return { name: UPLOAD_NAME, type: UPLOAD_TYPE, bytes: () => file.bytes() };
}

/**
 * Uploads a sticker photo to POST /ocr/sticker (multipart field `image`) and
 * returns the validated, advisory readings. Nothing is persisted server-side.
 */
export async function scanStickerPhoto(accessToken: string | null, photoUri: string): Promise<StickerScanResult> {
  let part: ImagePart;
  try {
    part = await imagePart(await prepareStickerJpeg(photoUri));
  } catch (error) {
    if (__DEV__) console.warn('[sticker-scan] photo preparation failed:', error instanceof Error ? error.message : error);
    throw new ApiError(0, 'PHOTO_PREPARATION_FAILED', 'The photo could not be prepared for upload.');
  }

  const data = await authenticatedUpload<unknown>(
    '/ocr/sticker',
    // A fresh FormData per attempt, so the 401 retry never reuses a sent body.
    () => {
      const form = new FormData();
      if (part instanceof Blob) form.append('image', part, UPLOAD_NAME);
      else form.append('image', part as unknown as Blob);
      return form;
    },
    accessToken,
  );

  const result = parseStickerScanResult(data);
  if (!result) {
    throw new ApiError(200, 'INVALID_RESPONSE', 'The server returned an unexpected response.');
  }
  return result;
}
