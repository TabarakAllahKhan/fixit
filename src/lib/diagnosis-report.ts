// Client contract for reporting an AI answer from the chat. The backend for this
// is designed separately; this file is the single place that knows the request,
// (the request itself is `reportAiResponse` in diagnosis-api.ts), so wiring it up later means matching this contract (or changing the two
// constants below), not touching the screens.
//
//   POST /diagnosis/:sessionId/messages/:messageId/report
//   body  { reason: ReportReason, comment?: string }   comment only for OTHER
//   201   the stored report (the app ignores the body)
//   409   REPORT_ALREADY_EXISTS: that answer was already reported (treated as sent)
//
// Reports are stored with the reason, and for OTHER the optional comment.

export type ReportReason = 'UNSAFE_ADVICE' | 'WRONG_FOR_APPLIANCE' | 'NOT_HELPFUL' | 'OTHER';

/** The preset reasons, in the order the chat shows them. */
export const REPORT_REASONS: readonly { key: ReportReason; label: string }[] = [
  { key: 'UNSAFE_ADVICE', label: 'Unsafe advice' },
  { key: 'WRONG_FOR_APPLIANCE', label: 'Wrong for my appliance' },
  { key: 'NOT_HELPFUL', label: 'Not helpful' },
  { key: 'OTHER', label: 'Other' },
];

/** The optional explanation that comes with Other. */
export const MAX_REPORT_COMMENT_LENGTH = 500;

export interface ReportInput {
  reason: ReportReason;
  /** Present only for OTHER, and only when the user wrote something. */
  comment?: string;
}

/**
 * What is sent: the three preset reasons never carry text, even if the user
 * typed something and then switched reason. An empty explanation is omitted.
 */
export function buildReport(reason: ReportReason, comment: string): ReportInput {
  const text = comment.trim();
  return reason === 'OTHER' && text ? { reason, comment: text } : { reason };
}

/** Error text for the explanation, or null. It is optional, so empty is fine. */
export function reportCommentError(comment: string): string | null {
  return comment.trim().length > MAX_REPORT_COMMENT_LENGTH
    ? `Keep it under ${MAX_REPORT_COMMENT_LENGTH} characters.`
    : null;
}

export function reportPath(sessionId: string, messageId: string): string {
  return `/diagnosis/${encodeURIComponent(sessionId)}/messages/${encodeURIComponent(messageId)}/report`;
}

/** User-facing text for a failed report. 409 REPORT_ALREADY_EXISTS is handled as "sent" by the caller. */
export function reportErrorMessage(code: string): string {
  switch (code) {
    case 'NETWORK_ERROR':
      return 'We could not reach Fix-It. Check your connection and try again.';
    case 'RATE_LIMITED':
      return 'Too many requests right now. Wait a moment and try again.';
    case 'UNAUTHORIZED':
      return 'Your session has expired. Please sign in again.';
    default:
      return 'We could not send your report. Try again.';
  }
}
