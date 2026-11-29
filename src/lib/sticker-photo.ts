// Pure helpers for the model-sticker scan screen. No react-native imports, so
// they run under Vitest in plain Node. The screen maps these to UI states.

/** The subset of expo-camera's PermissionResponse the scan screen relies on. */
export interface CameraPermissionLike {
  granted: boolean;
  canAskAgain: boolean;
}

/**
 * - `loading`: permission state not known yet.
 * - `granted`: show the camera.
 * - `ask`: the system prompt can still be shown.
 * - `blocked`: denied permanently; only the Settings app can change it.
 */
export type CameraAccess = 'loading' | 'granted' | 'ask' | 'blocked';

export function getCameraAccess(permission: CameraPermissionLike | null | undefined): CameraAccess {
  if (!permission) return 'loading';
  if (permission.granted) return 'granted';
  return permission.canAskAgain ? 'ask' : 'blocked';
}

export interface StickerPhoto {
  uri: string;
}

interface PickerAssetLike {
  uri?: string | null;
}

interface PickerResultLike {
  canceled: boolean;
  assets?: PickerAssetLike[] | null;
}

/**
 * Converts an image-picker result into a photo, or null when the user cancelled
 * or the picker returned nothing usable. Cancelling is not an error.
 */
export function photoFromPickerResult(result: PickerResultLike | null | undefined): StickerPhoto | null {
  if (!result || result.canceled) return null;
  const uri = result.assets?.[0]?.uri;
  return typeof uri === 'string' && uri.length > 0 ? { uri } : null;
}

/** Converts a camera capture into a photo, or null if no usable URI came back. */
export function photoFromCapture(capture: { uri?: string | null } | null | undefined): StickerPhoto | null {
  const uri = capture?.uri;
  return typeof uri === 'string' && uri.length > 0 ? { uri } : null;
}

export type PhotoSource = 'camera' | 'gallery';

/**
 * User-facing message for a failed capture or gallery pick. Native error text
 * is never shown: it is technical and can differ between devices.
 */
export function photoErrorMessage(source: PhotoSource): string {
  return source === 'camera'
    ? 'The photo could not be taken. Try again, choose one from your gallery, or enter the details yourself.'
    : 'That photo could not be opened. Try another one, or enter the details yourself.';
}

export const CAMERA_START_ERROR =
  'The camera could not start. You can still choose a photo from your gallery or enter the details yourself.';
