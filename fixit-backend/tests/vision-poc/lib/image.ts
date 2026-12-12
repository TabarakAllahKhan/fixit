import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { encodeVisionImage, jpegDataUrl } from '../../../src/services/sticker-vision.js';

export const sha256 = (data: Buffer) => createHash('sha256').update(data).digest('hex');

export interface PreparedImage {
  /** Never log or persist this. */
  dataUrl: string;
  originalSha256: string;
  preparedSha256: string;
  width: number;
  height: number;
  bytes: number;
}

/** The image exactly as the backend prepares it, plus hashes. */
export async function prepareImage(file: string): Promise<PreparedImage> {
  const original = await readFile(file);
  const { data, info } = await encodeVisionImage(original);
  return {
    dataUrl: jpegDataUrl(data),
    originalSha256: sha256(original),
    preparedSha256: sha256(data),
    width: info.width,
    height: info.height,
    bytes: data.length,
  };
}
