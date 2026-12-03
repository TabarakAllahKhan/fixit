// Pure voice-dictation logic: merging recognized speech into the chat draft,
// delivering each dictation exactly once, and plain-language errors. No
// react-native imports, so it runs under Vitest in plain Node.

import { MAX_CHAT_MESSAGE_LENGTH } from '@/lib/diagnosis-chat';

/** Recognized speech with runs of whitespace collapsed. */
export function cleanTranscript(transcript: string): string {
  return transcript.replace(/\s+/g, ' ').trim();
}

export interface MergedDraft {
  text: string;
  /** True when sending `text` would exceed the backend limit. Nothing is cut. */
  overLimit: boolean;
  /** Characters over the limit, or 0. */
  excess: number;
}

/**
 * Appends recognized speech to what the user already typed. The existing draft
 * is kept as written (line breaks included); only trailing spaces are tidied.
 * The result is never truncated: the caller shows the over-limit state instead.
 */
export function mergeTranscript(
  draft: string,
  transcript: string,
  limit: number = MAX_CHAT_MESSAGE_LENGTH,
): MergedDraft {
  const spoken = cleanTranscript(transcript);
  let text = draft;
  if (spoken) {
    if (!draft.trim()) text = spoken;
    else if (/\n[ \t]*$/.test(draft)) text = `${draft.replace(/[ \t]+$/, '')}${spoken}`;
    else text = `${draft.replace(/\s+$/, '')} ${spoken}`;
  }
  // Same measure as chatMessageError: the trimmed length is what gets sent.
  const excess = Math.max(0, text.trim().length - limit);
  return { text, overLimit: excess > 0, excess };
}

/**
 * Collects one dictation's results and hands the text over exactly once: on the
 * first final result, or on `finish()` with the latest partial when the engine
 * ends without a final one. Anything arriving afterwards is ignored.
 */
export function createDictationCollector(deliver: (transcript: string) => void) {
  let pending = '';
  let heard = false;
  let closed = false;

  function finish(): void {
    if (closed) return;
    closed = true;
    const text = pending;
    pending = '';
    if (text) deliver(text);
  }

  return {
    /** Returns the partial text to show, or '' once the dictation is delivered. */
    result(transcript: string, isFinal: boolean): string {
      if (closed) return '';
      const text = cleanTranscript(transcript);
      if (text) {
        pending = text;
        heard = true;
      }
      if (isFinal) {
        finish();
        return '';
      }
      return pending;
    },
    finish,
    /** True once any words were recognized. */
    hasHeard: () => heard,
  };
}

export interface DictationError {
  message: string;
  /** Only a denied permission can be fixed in the system settings. */
  canOpenSettings: boolean;
}

export const VOICE_UNAVAILABLE: DictationError = {
  message: 'Voice typing is not available on this device or app build. You can keep typing.',
  canOpenSettings: false,
};

/** Maps a recognizer error code to user-facing text; null for a silent stop. */
export function dictationError(code: string): DictationError | null {
  const plain = (message: string): DictationError => ({ message, canOpenSettings: false });
  switch (code) {
    case 'aborted':
      return null;
    case 'not-allowed':
      return {
        message: 'Microphone access is off. Allow it in Settings to dictate, or keep typing.',
        canOpenSettings: true,
      };
    case 'no-speech':
    case 'speech-timeout':
      return plain('We did not catch that. Tap the mic and try again.');
    case 'network':
      return plain('Voice typing could not connect. Check your connection, or keep typing.');
    case 'audio-capture':
      return plain('We could not use the microphone. Close other apps that are using it and try again.');
    case 'interrupted':
      return plain('Dictation was interrupted. Tap the mic to continue.');
    case 'busy':
    case 'too-many-requests':
      return plain('Voice typing is busy. Wait a moment and try again.');
    case 'language-not-supported':
      return plain('English (US) voice typing is not available on this device. You can keep typing.');
    case 'service-not-allowed':
      return VOICE_UNAVAILABLE;
    default:
      return plain('Voice typing stopped. Try again, or keep typing.');
  }
}
