import * as authApi from '../api/auth.api.js';

// Module memory is the only place the token is kept. Never persist or log it.
let session = null;

export const getAdmin = () => session?.admin ?? null;
export const getToken = () => session?.token ?? null;
export const clearSession = () => {
  session = null;
};

// Signs in, then confirms the token with /me before treating the admin as signed in.
export async function signIn(email, password) {
  clearSession();
  const { accessToken } = await authApi.login(email, password);
  const { admin } = await authApi.getMe(accessToken);
  session = { token: accessToken, admin };
  return admin;
}

// Used by the dashboard top bar. The local session is dropped even
// if the server call fails.
export async function signOut() {
  const token = getToken();
  clearSession();
  if (token) await authApi.logout(token);
}
