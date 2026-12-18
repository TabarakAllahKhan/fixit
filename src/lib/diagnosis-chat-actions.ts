// Pure helpers for the chat's action rows, photo messages and recap. No
// react-native imports, so they run under Vitest in plain Node.

import type { PhotoRead } from '@/types/diagnosis';
import type { DiagnosisMessage } from '@/types/home';

/**
 * The one message that shows the Report · Copy · Mark done row: the latest
 * message, when it is an answer from Fix-It. As soon as the user sends
 * something, the last message is theirs and the row disappears.
 */
export function actionTargetId(messages: readonly DiagnosisMessage[]): string | null {
  const last = messages[messages.length - 1];
  return last?.role === 'ASSISTANT' ? last.id : null;
}

export interface IntakeParts {
  /** "Samsung · WW90T534DAV · Error 4C": the mockup's small bold line. */
  kicker: string;
  /** The symptom text. */
  body: string;
}

/**
 * Splits the first message the backend writes for an intake
 * ("Samsung, model X" / "Error code: 4C" / symptom) into the kicker and the
 * symptom. Anything that does not match is shown whole.
 */
export function parseIntakeMessage(content: string): IntakeParts | null {
  const lines = content.split('\n');
  const first = lines[0]?.trim() ?? '';
  if (lines.length < 2 || !first) return null;
  const match = /^(.+?)(?:, model (.+))?$/.exec(first);
  if (!match?.[1]) return null;
  const parts = [match[1].trim(), match[2]?.trim()];
  let rest = lines.slice(1);
  const code = /^Error code: (.+)$/.exec(rest[0]?.trim() ?? '');
  if (code?.[1]) {
    parts.push(`Error ${code[1].trim()}`);
    rest = rest.slice(1);
  }
  const body = rest.join('\n').trim();
  if (!body) return null;
  return { kicker: parts.filter(Boolean).join(' · '), body };
}

/** `data:` URI for a photo message's thumbnail, or null. */
export function photoThumbnailUri(message: DiagnosisMessage): string | null {
  const photo = message.photo;
  if (!photo || photo.mimeType !== 'image/jpeg' || !photo.thumbnailBase64) return null;
  return `data:image/jpeg;base64,${photo.thumbnailBase64}`;
}

export interface PhotoReadView {
  brand: string | null;
  /** The best model reading, or null when nothing was read. */
  model: string | null;
  /** Read, but not reliably: the card asks the user to check it. */
  modelUnsure: boolean;
}

function field(value: PhotoRead['brand'] | undefined): { text: string | null; unsure: boolean } {
  if (!value || value.status === 'NOT_FOUND') return { text: null, unsure: false };
  const text = value.value ?? value.candidates[0] ?? null;
  return { text, unsure: value.status === 'UNCERTAIN' };
}

/** What the sticker reader found, read defensively from an assistant message. */
export function photoReadView(message: DiagnosisMessage): PhotoReadView | null {
  if (message.role !== 'ASSISTANT' || !message.metadata || typeof message.metadata !== 'object') return null;
  const read = (message.metadata as { photoRead?: PhotoRead }).photoRead;
  if (!read || typeof read !== 'object') return null;
  const brand = field(read.brand);
  const model = field(read.modelNumber);
  return { brand: brand.text, model: model.text, modelUnsure: model.unsure };
}

/** Sent as an ordinary message when the user confirms a reading, so the backend treats it like any typed model number. */
export function modelConfirmationText(model: string): string {
  return `The model number is ${model}.`;
}

/** Start of the text the user edits after "Edit". */
export function modelEditDraft(model: string | null): string {
  return model ? `The model number is ${model}` : 'The model number is ';
}

export interface RecapCounts {
  messages: number;
  checks: number;
  photos: number;
}

/** Numbers for the finished-chat recap, counted from what is on screen. */
export function recapCounts(messages: readonly DiagnosisMessage[]): RecapCounts {
  let checks = 0;
  let photos = 0;
  for (const message of messages) {
    if (message.photo) photos += 1;
    const steps = (message.metadata as { troubleshooting?: { steps?: unknown } } | undefined)?.troubleshooting?.steps;
    if (message.role === 'ASSISTANT' && Array.isArray(steps)) checks += steps.length;
  }
  return { messages: messages.length, checks, photos };
}

/** Plain text of an answer for "Copy": the reply and its safe checks. */
export function answerCopyText(message: DiagnosisMessage): string {
  const steps = (message.metadata as { troubleshooting?: { steps?: unknown } } | undefined)?.troubleshooting?.steps;
  const list = Array.isArray(steps) ? steps.filter((step): step is string => typeof step === 'string') : [];
  if (message.role !== 'ASSISTANT' || list.length === 0) return message.content;
  return `${message.content}\n\nThings you can safely check:\n${list.map((step, index) => `${index + 1}. ${step}`).join('\n')}`;
}

/** Sent as an ordinary message when the user taps "Yes, it's fixed" and no confirmation is waiting. */
export const FIXED_CLAIM_TEXT = 'The problem is fixed.';

/** Sent for "I can't find it" under the model-number question. */
export const NO_MODEL_TEXT = "I can't find the model number.";
