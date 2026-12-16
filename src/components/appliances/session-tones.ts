import { Platform } from 'react-native';
import { authColors } from '@/constants/theme';
import type { SessionStateKey } from '@/lib/appliance-diagnoses';

/** The platform's monospace face, for model numbers and error codes (mockup `.mono`). */
export const monoFontFamily = Platform.select({ ios: 'Menlo', default: 'monospace' });

interface Tone {
  /** Soft background of the status tile and pill. */
  soft: string;
  /** Pill label colour (the mockup's `.vp.*`). */
  label: string;
  /** Glyph colour on the soft background (`.st.*`). */
  mark: string;
}

const success: Tone = { soft: 'bg-auth-success-soft', label: 'text-auth-success', mark: authColors.success };

/** Classes and SVG colours per diagnosis state, from the approved blue mockup. */
export const SESSION_TONES: Record<SessionStateKey, Tone> = {
  progress: { soft: 'bg-auth-brand-soft', label: 'text-auth-brand-pressed', mark: authColors.brand },
  fixed: success,
  completed: success,
  technician: { soft: 'bg-auth-error-soft', label: 'text-auth-error', mark: authColors.error },
  part: { soft: 'bg-details-warning-soft', label: 'text-auth-warning', mark: authColors.warning },
  unresolved: { soft: 'bg-details-neutral-soft', label: 'text-auth-text-secondary', mark: authColors.textMuted },
  abandoned: { soft: 'bg-details-neutral-soft', label: 'text-auth-text-muted', mark: authColors.textMuted },
};
