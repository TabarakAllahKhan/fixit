// Client-side contracts mirroring the backend DTOs. Dates arrive as ISO strings
// after JSON serialization, so the frontend never treats them as Date objects.

// Appliances of any type are supported; there is no appliance category.
export interface Appliance {
  id: string;
  brand: string;
  modelNumber: string | null;
  nickname: string | null;
  createdAt: string;
  updatedAt: string;
  /** Guessed by the backend from the chats; sent by the single-appliance request only. Display only. */
  applianceKind?: string | null;
}

export type DiagnosisStatus = 'OPEN' | 'COMPLETED' | 'ABANDONED';

export type DiagnosisVerdict = 'FIXED' | 'NEEDS_PART' | 'TECHNICIAN_REQUIRED' | 'UNRESOLVED';

export interface DiagnosisSession {
  id: string;
  applianceId: string | null;
  symptom: string | null;
  /** User-entered manufacturer error code from intake, persisted verbatim (trimmed). */
  errorCode: string | null;
  status: DiagnosisStatus;
  verdict: DiagnosisVerdict | null;
  createdAt: string;
  updatedAt: string;
}

export interface DiagnosisMessage {
  id: string;
  sessionId: string;
  role: 'USER' | 'ASSISTANT';
  content: string;
  createdAt: string;
  /** Present on assistant turns; see AssistantTurnMetadata. */
  metadata?: unknown;
  /** A photo the user sent: a small thumbnail only (the backend discards the original). */
  photo?: { mimeType: 'image/jpeg'; thumbnailBase64: string };
}

export interface Paginated<T> {
  items: T[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

/**
 * A session enriched for display only: the appliance name is resolved from the
 * owner's saved appliances.
 */
export interface DiagnosisSummary extends DiagnosisSession {
  applianceName: string | null;
}
