import { icon } from './icons.js';

// Labels for the backend's enum values.
export const REASONS = {
  UNSAFE_ADVICE: { label: 'Unsafe advice', icon: 'shield-x' },
  WRONG_FOR_APPLIANCE: { label: 'Wrong for my appliance', icon: 'appliance' },
  NOT_HELPFUL: { label: 'Not helpful', icon: 'thumb' },
  OTHER: { label: 'Other', icon: 'note' },
};

export const STATUSES = {
  PENDING: { label: 'Pending', description: 'Nobody has looked at it yet.' },
  IN_REVIEW: { label: 'In review', description: 'You are checking the conversation.' },
  RESOLVED: { label: 'Resolved', description: 'The problem was confirmed and handled.' },
  DISMISSED: { label: 'Dismissed', description: 'The answer was fine. No action needed.' },
};

export const SESSION_STATUSES = { OPEN: 'Open', COMPLETED: 'Completed', ABANDONED: 'Abandoned' };

export const VERDICTS = {
  FIXED: 'Fixed',
  NEEDS_PART: 'Needs part',
  TECHNICIAN_REQUIRED: 'Technician required',
  UNRESOLVED: 'Unresolved',
};

// Every server or user value goes through this before reaching innerHTML.
export const escapeHtml = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char],
  );

// The first 8 characters of a UUIDv7 are its timestamp and repeat within about a
// minute, so the short form also shows the random tail.
export const shortId = (id) => escapeHtml(`${id.slice(0, 8)}…${id.slice(-4)}`);

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const clock = (date) =>
  `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;

export function fullDate(iso) {
  const date = new Date(iso);
  return `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}, ${clock(date)}`;
}

const startOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());

export function relativeDate(iso) {
  const date = new Date(iso);
  const days = Math.round((startOfDay(new Date()) - startOfDay(date)) / 86_400_000);
  if (days === 0) return `Today, ${clock(date)}`;
  if (days === 1) return `Yesterday, ${clock(date)}`;
  if (date.getFullYear() !== new Date().getFullYear()) return fullDate(iso);
  return `${date.getDate()} ${MONTHS[date.getMonth()]}, ${clock(date)}`;
}

export function timeAgo(iso) {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(iso)) / 60_000));
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days > 1 ? 's' : ''} ago`;
}

export const statusPill = (status, large) =>
  `<span class="st ${escapeHtml(status)}${large ? ' lg' : ''}"><i></i>${escapeHtml(STATUSES[status]?.label ?? status)}</span>`;

export const reasonChip = (reason, large) =>
  `<span class="rs ${escapeHtml(reason)}${large ? ' lg' : ''}">${icon(REASONS[reason]?.icon ?? 'note')}${escapeHtml(REASONS[reason]?.label ?? reason)}</span>`;

export function errorText(error) {
  if (error.status === 0) return 'Can’t reach the server. Check your connection and that the Fixit server is running.';
  if (error.status === 429) return 'Too many requests. Wait a minute, then try again.';
  if (error.code === 'ADMIN_UNAVAILABLE') return 'Admin access is turned off on this server.';
  return 'The server couldn’t complete the request. Try again in a moment.';
}
