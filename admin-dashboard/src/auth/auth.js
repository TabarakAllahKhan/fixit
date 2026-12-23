import * as authApi from '../api/auth.api.js';

// sessionStorage keeps the admin signed in across a refresh and is cleared when
// the tab closes. Never log the token.
const STORAGE_KEY = 'fixit.admin.session';

function readStored() {
  try {
    const stored = JSON.parse(sessionStorage.getItem(STORAGE_KEY));
    return stored?.token && stored?.admin?.email ? stored : null;
  } catch {
    return null; // Storage blocked or unreadable: start signed out.
  }
}

function store(next) {
  session = next;
  try {
    if (next) sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    else sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage blocked: the session still works until the page is reloaded.
  }
}

// An expired or revoked token is caught by the first API call, which answers 401.
let session = readStored();

export const getAdmin = () => session?.admin ?? null;
export const getToken = () => session?.token ?? null;
export const clearSession = () => store(null);

// Signs in, then confirms the token with /me before treating the admin as signed in.
export async function signIn(email, password) {
  clearSession();
  const { accessToken } = await authApi.login(email, password);
  const { admin } = await authApi.getMe(accessToken);
  store({ token: accessToken, admin });
  return admin;
}

// Used by the dashboard top bar. The local session is dropped even
// if the server call fails.
export async function signOut() {
  const token = getToken();
  clearSession();
  if (token) await authApi.logout(token);
}
