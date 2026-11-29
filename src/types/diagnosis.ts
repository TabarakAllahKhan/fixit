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
 * Saved-appliance identification. Accepted by the backend but not used by the
 * manual intake UI yet. Inline brand/model fields never override a saved
 * appliance, so they are not part of this variant.
 */
export interface CreateDiagnosisForApplianceInput {
  applianceId: string;
  errorCode?: string | null;
  symptom: string;
}

export type CreateDiagnosisRequest = CreateDiagnosisInput | CreateDiagnosisForApplianceInput;

/** Prefill for the intake form, e.g. values reviewed after a future sticker scan. */
export interface DiagnosisIntakeInitialValues {
  brand?: string | null;
  modelNumber?: string | null;
}
