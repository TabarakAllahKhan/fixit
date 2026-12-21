import { API_BASE_URL, REQUEST_TIMEOUT_MS } from '../config.js';

// Every failure surfaces as an ApiError. `status` is 0 when no response arrived
// (network down, CORS refusal or timeout: the browser does not say which).
export class ApiError extends Error {
  constructor({ status, code, message, retryAfterSeconds = null }) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export async function request(path, { method = 'GET', body, token } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;

  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'omit',
      cache: 'no-store',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    console.warn(
      `No response from ${API_BASE_URL}. Check that the backend is running and that ${location.origin} is in its CORS_ALLOWED_ORIGINS.`,
    );
    throw new ApiError({ status: 0, code: 'NETWORK_ERROR', message: 'No response from the server' });
  }

  const payload = await response.json().catch(() => null);

  if (response.ok && payload?.success === true) return payload.data;

  // Readable only if the server exposes it to this origin.
  const retryAfter = Number.parseInt(response.headers.get('Retry-After') ?? '', 10);

  throw new ApiError({
    status: response.status,
    code: payload?.error?.code ?? 'BAD_RESPONSE',
    message: payload?.error?.message ?? 'Unexpected response from the server',
    retryAfterSeconds: retryAfter > 0 ? retryAfter : null,
  });
}
