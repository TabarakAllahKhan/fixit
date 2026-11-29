import { describe, expect, it } from 'vitest';
import {
  getCameraAccess,
  photoErrorMessage,
  photoFromCapture,
  photoFromPickerResult,
} from '@/lib/sticker-photo';

describe('getCameraAccess', () => {
  it('is loading until the permission state is known', () => {
    expect(getCameraAccess(null)).toBe('loading');
    expect(getCameraAccess(undefined)).toBe('loading');
  });

  it('is granted when the camera is allowed', () => {
    expect(getCameraAccess({ granted: true, canAskAgain: true })).toBe('granted');
    expect(getCameraAccess({ granted: true, canAskAgain: false })).toBe('granted');
  });

  it('can ask again when the prompt is still available', () => {
    expect(getCameraAccess({ granted: false, canAskAgain: true })).toBe('ask');
  });

  it('is blocked when the user denied permanently', () => {
    expect(getCameraAccess({ granted: false, canAskAgain: false })).toBe('blocked');
  });
});

describe('photoFromPickerResult', () => {
  it('returns the first selected image', () => {
    expect(
      photoFromPickerResult({ canceled: false, assets: [{ uri: 'file:///a.jpg' }, { uri: 'file:///b.jpg' }] }),
    ).toEqual({ uri: 'file:///a.jpg' });
  });

  it('treats cancellation as no photo, not an error', () => {
    expect(photoFromPickerResult({ canceled: true, assets: null })).toBeNull();
  });

  it('returns null for empty or malformed results', () => {
    expect(photoFromPickerResult(null)).toBeNull();
    expect(photoFromPickerResult({ canceled: false, assets: [] })).toBeNull();
    expect(photoFromPickerResult({ canceled: false, assets: null })).toBeNull();
    expect(photoFromPickerResult({ canceled: false, assets: [{ uri: '' }] })).toBeNull();
    expect(photoFromPickerResult({ canceled: false, assets: [{ uri: null }] })).toBeNull();
  });
});

describe('photoFromCapture', () => {
  it('returns the captured photo', () => {
    expect(photoFromCapture({ uri: 'file:///cap.jpg' })).toEqual({ uri: 'file:///cap.jpg' });
  });

  it('returns null when the camera returned nothing usable', () => {
    expect(photoFromCapture(undefined)).toBeNull();
    expect(photoFromCapture({ uri: '' })).toBeNull();
  });
});

describe('photoErrorMessage', () => {
  it('always offers a way forward without native error text', () => {
    for (const source of ['camera', 'gallery'] as const) {
      const message = photoErrorMessage(source);
      expect(message).toMatch(/enter the details yourself/);
    }
    expect(photoErrorMessage('camera')).toMatch(/gallery/);
  });
});
