import type {
  CreateDiagnosisForApplianceInput,
  CreateDiagnosisInput,
  CreateDiagnosisRequest,
} from '@/types/diagnosis';

// Mirrors fixit-backend/src/validators/diagnosis.validator.ts and text.ts.
// Checks run on the raw value so leading/trailing control characters are
// rejected rather than trimmed away, exactly like the backend.
const CONTROL_CHARACTERS = /[\u0000-\u001F\u007F-\u009F]/;
// A symptom is free-form prose: LF and CR are allowed; every other C0/C1
// control character (including tab and NUL) is rejected.
const SYMPTOM_UNSAFE_CONTROL_CHARACTERS = /[\u0000-\u0009\u000B\u000C\u000E-\u001F\u007F-\u009F]/;

export const DIAGNOSIS_LIMITS = {
  brand: 120,
  modelNumber: 80,
  errorCode: 64,
  symptom: 2000,
} as const;

export interface DiagnosisFieldErrors {
  brand?: string;
  modelNumber?: string;
  errorCode?: string;
  symptom?: string;
}

function validateBrand(value: string): string | undefined {
  if (CONTROL_CHARACTERS.test(value)) return 'Brand contains characters that are not allowed.';
  const trimmed = value.trim();
  if (!trimmed) return 'Enter the brand.';
  if (trimmed.length > DIAGNOSIS_LIMITS.brand) return `Brand must be ${DIAGNOSIS_LIMITS.brand} characters or fewer.`;
  return undefined;
}

function validateOptional(value: string | null | undefined, max: number, label: string): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (CONTROL_CHARACTERS.test(value)) return `${label} contains characters that are not allowed.`;
  return value.trim().length > max ? `${label} must be ${max} characters or fewer.` : undefined;
}

function validateSymptom(value: string): string | undefined {
  if (SYMPTOM_UNSAFE_CONTROL_CHARACTERS.test(value)) return 'Description contains characters that are not allowed.';
  const trimmed = value.trim();
  if (!trimmed) return 'Describe what the appliance is doing.';
  if (trimmed.length > DIAGNOSIS_LIMITS.symptom) {
    return `Description must be ${DIAGNOSIS_LIMITS.symptom} characters or fewer.`;
  }
  return undefined;
}

export function hasDiagnosisErrors(errors: DiagnosisFieldErrors): boolean {
  return Object.values(errors).some(Boolean);
}

/** Field-level messages. Adds no constraints beyond the backend's. */
export function validateCreateDiagnosis(input: CreateDiagnosisInput): DiagnosisFieldErrors {
  const errors: DiagnosisFieldErrors = {};
  const brand = validateBrand(input.brand);
  const modelNumber = validateOptional(input.modelNumber, DIAGNOSIS_LIMITS.modelNumber, 'Model number');
  const errorCode = validateOptional(input.errorCode, DIAGNOSIS_LIMITS.errorCode, 'Error code');
  const symptom = validateSymptom(input.symptom);
  if (brand) errors.brand = brand;
  if (modelNumber) errors.modelNumber = modelNumber;
  if (errorCode) errors.errorCode = errorCode;
  if (symptom) errors.symptom = symptom;
  return errors;
}

function normalizeOptional(value: string | null | undefined): string | null {
  if (value === undefined || value === null) return null;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

/**
 * Request body matching the backend's normalization: text is trimmed and a
 * blank or missing optional field is sent as null. A missing model number is
 * a valid, optional value, never a validation failure.
 */
export function normalizeCreateDiagnosis(input: CreateDiagnosisInput): CreateDiagnosisInput;
/**
 * Saved-appliance variant: only `applianceId`, the optional error code and the
 * symptom are sent. Brand and model are never included, so the backend reuses
 * the saved row and cannot create a duplicate appliance.
 */
export function normalizeCreateDiagnosis(input: CreateDiagnosisForApplianceInput): CreateDiagnosisForApplianceInput;
export function normalizeCreateDiagnosis(input: CreateDiagnosisRequest): CreateDiagnosisRequest;
export function normalizeCreateDiagnosis(input: CreateDiagnosisRequest): CreateDiagnosisRequest {
  if ('applianceId' in input) {
    return {
      applianceId: input.applianceId,
      errorCode: normalizeOptional(input.errorCode),
      symptom: input.symptom.trim(),
    };
  }
  return {
    brand: input.brand.trim(),
    modelNumber: normalizeOptional(input.modelNumber),
    errorCode: normalizeOptional(input.errorCode),
    symptom: input.symptom.trim(),
  };
}

/** Field messages for the saved-appliance form (error code optional, symptom required). */
export function validateCreateDiagnosisForAppliance(
  input: Pick<CreateDiagnosisForApplianceInput, 'errorCode' | 'symptom'>,
): DiagnosisFieldErrors {
  const errors: DiagnosisFieldErrors = {};
  const errorCode = validateOptional(input.errorCode, DIAGNOSIS_LIMITS.errorCode, 'Error code');
  const symptom = validateSymptom(input.symptom);
  if (errorCode) errors.errorCode = errorCode;
  if (symptom) errors.symptom = symptom;
  return errors;
}
