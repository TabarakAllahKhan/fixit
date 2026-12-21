const configured = import.meta.env.VITE_API_BASE_URL?.trim();

if (!configured && !import.meta.env.DEV) {
  console.error('VITE_API_BASE_URL was not set for this build.');
}

export const API_BASE_URL = (configured || (import.meta.env.DEV ? 'http://localhost:3000' : '')).replace(
  /\/+$/,
  '',
);

// Generous enough for a sleeping Render instance to wake up.
export const REQUEST_TIMEOUT_MS = 60_000;

// The backend's default rate-limit window, used when Retry-After is unreadable.
export const DEFAULT_RETRY_AFTER_SECONDS = 60;
