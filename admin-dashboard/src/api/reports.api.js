import { request } from './client.js';

// Blank values are left out so the server applies its defaults.
const query = (params) => new URLSearchParams(Object.entries(params).filter(([, value]) => value)).toString();

// params: { page, limit, status, reason, q, sort } -> { items, page, limit, total, totalPages }
export function listReports(token, params) {
  return request(`/admin/reports?${query(params)}`, { token });
}

// -> { id, createdAt, updatedAt, status, reason, comment, user, aiMessage, userMessage, session }
export function getReport(token, id) {
  return request(`/admin/reports/${encodeURIComponent(id)}`, { token });
}

// -> the report's list row with the new status and updatedAt
export function updateReportStatus(token, id, status) {
  return request(`/admin/reports/${encodeURIComponent(id)}/status`, { method: 'PATCH', body: { status }, token });
}
