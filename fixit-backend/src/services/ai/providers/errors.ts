import { HttpError } from '../../../utils/httpError.js';

// The stable, client-safe errors every provider adapter throws. An adapter only
// decides which kind its own SDK error is. Provider text and request details are
// never copied into these.
const PROVIDER_ERRORS = {
  NOT_CONFIGURED: [503, 'AI_NOT_CONFIGURED', 'AI provider is not configured'],
  AUTH: [503, 'AI_NOT_CONFIGURED', 'AI provider credentials are invalid'],
  RATE_LIMITED: [503, 'AI_RATE_LIMITED', 'AI provider is rate limited'],
  TIMEOUT: [504, 'AI_TIMEOUT', 'AI provider timed out'],
  REJECTED: [502, 'AI_PROVIDER_REJECTED', 'AI provider rejected the request'],
  UNAVAILABLE: [503, 'AI_PROVIDER_UNAVAILABLE', 'AI provider is unavailable'],
  INVALID_RESPONSE: [502, 'AI_INVALID_RESPONSE', 'AI provider returned an invalid response'],
} as const;

export type ProviderErrorKind = keyof typeof PROVIDER_ERRORS;

export function providerError(kind: ProviderErrorKind): HttpError {
  const [status, code, message] = PROVIDER_ERRORS[kind];
  return new HttpError(status, code, message);
}
