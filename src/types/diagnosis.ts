import type { DiagnosisMessage } from '@/types/home';

// Client contract for POST /diagnosis, mirroring the backend createSessionSchema
// (fixit-backend/src/validators/diagnosis.validator.ts). This is the single
// diagnosis intake contract: manual entry uses it today, and the future
// model-sticker OCR review step will fill the same brand/model fields and
// submit through the same endpoint. There is no appliance type/category.

/** Inline identification: the backend saves a new owned appliance. */
export interface CreateDiagnosisInput {
  /** Required. 1–120 characters, no control characters. */
  brand: string;
  /** Optional but strongly encouraged. Up to 80 characters; blank becomes null. */
  modelNumber?: string | null;
  /** Optional user-entered manufacturer code. Up to 64 characters; blank becomes null. */
  errorCode?: string | null;
  /** Required. 1–2000 characters; line breaks are allowed. */
  symptom: string;
}

/**
 * Saved-appliance identification (`diagnose/new?applianceId=…`). Inline
 * brand/model fields never override a saved appliance, so they are not part of
 * this variant.
 */
export interface CreateDiagnosisForApplianceInput {
  applianceId: string;
  errorCode?: string | null;
  symptom: string;
}

export type CreateDiagnosisRequest = CreateDiagnosisInput | CreateDiagnosisForApplianceInput;

/**
 * Prefill for the intake form. After a sticker scan, `brand` / `modelNumber`
 * hold the reading (still editable); the `…Unsure` flag marks an UNCERTAIN one
 * that the user is asked to check.
 */
export interface DiagnosisIntakeInitialValues {
  /** Saved-appliance mode: a validated UUID from `?applianceId=`. */
  applianceId?: string | null;
  brand?: string | null;
  modelNumber?: string | null;
  /** Editable symptom starter from a Home "Start by common issue" chip. */
  symptom?: string | null;
  fromSticker?: boolean;
  brandUnsure?: boolean;
  modelNumberUnsure?: boolean;
  /** Backend-written scan guidance, shown above the form. */
  scanNote?: string | null;
}

// Chat contracts mirroring the backend TurnDto / assistant metadata
// (fixit-backend/src/types/diagnosis.dto.ts, validators/ai.validator.ts). Only
// the fields the chat renders are typed; the rest is ignored.

export type DiagnosisOutcome =
  | 'NEEDS_CLARIFICATION'
  | 'NEEDS_MODEL_NUMBER'
  | 'READY_FOR_CONFIRMATION'
  | 'FIXED'
  | 'NEEDS_PART'
  | 'TECHNICIAN_REQUIRED'
  | 'UNRESOLVED';

export interface DiagnosisProgress {
  status: 'OPEN' | 'COMPLETED';
  verdict: 'FIXED' | 'NEEDS_PART' | 'TECHNICIAN_REQUIRED' | 'UNRESOLVED' | null;
  outcome: DiagnosisOutcome;
  followUpQuestion?: string;
  /** Single-use; submitted to POST /diagnosis/:id/confirm. */
  fixChallenge?: string;
  fixChallengeExpiresAt?: string;
  /** The backend read the user's message as a clear resolution. */
  resolution?: 'USER_CONFIRMED';
}

export type PartCompatibility = 'VERIFIED' | 'POSSIBLE_MATCH' | 'UNKNOWN';

/** One replacement-part candidate the backend attached to an assistant turn. */
export interface PartCandidate {
  partName: string;
  sourceName: string;
  /** Only http(s) links are kept; anything else is dropped. */
  url: string | null;
  compatibility: PartCompatibility;
  reason: string;
  partNumber: string | null;
}

/** Display-relevant parts of a persisted assistant message's metadata. */
export interface AssistantTurnDetails {
  /** Present only when the backend returned candidates; never with safety. */
  parts?: PartCandidate[];
  partsNote?: string;
  outcome: DiagnosisOutcome | null;
  /** AI-proposed, backend safety-checked steps; never approved knowledge. */
  troubleshootingSteps: string[];
  /** True when the backend replaced the answer with a safety response. */
  safety: boolean;
}

/** One reading from a sticker photo (advisory; the user confirms it). */
export interface PhotoReadField {
  value: string | null;
  status: 'DETECTED' | 'UNCERTAIN' | 'NOT_FOUND';
  candidates: string[];
}

/** What the sticker reader found in a photo sent in the chat. */
export interface PhotoRead {
  brand: PhotoReadField;
  modelNumber: PhotoReadField;
  message: string | null;
}

export interface DiagnosisTurn {
  userMessage: DiagnosisMessage;
  assistantMessage: DiagnosisMessage;
  progress: DiagnosisProgress;
  photoRead?: PhotoRead;
}
