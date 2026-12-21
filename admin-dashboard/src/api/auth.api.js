import { request } from './client.js';

// -> { admin: { id, email }, accessToken, expiresInSeconds }
export function login(email, password) {
  return request('/admin/auth/login', { method: 'POST', body: { email, password } });
}

// -> { admin: { id, email } }
export function getMe(token) {
  return request('/admin/auth/me', { token });
}

// -> { message }. Revokes every token issued to this admin.
export function logout(token) {
  return request('/admin/auth/logout', { method: 'POST', token });
}
