import { get, post, refreshSession, setAccessToken, setAuthLostHandler } from './api.js';
import { setState } from '../state/store.js';

function adopt(data) {
  if (data?.accessToken) setAccessToken(data.accessToken);
  if (data?.user) setState({ user: data.user });
  return data?.user || null;
}

export async function restoreSession() {
  const data = await refreshSession();
  if (!data) return null;
  if (data.user) return adopt(data);
  try {
    const me = await get('/auth/me');
    setState({ user: me.data.user || me.data });
    return getUserSafe(me.data);
  } catch {
    return null;
  }
}
const getUserSafe = (d) => d.user || d;

export async function login(email, password, remember = true) {
  const r = await post('/auth/login', { email, password, remember }, { auth: false });
  return adopt(r.data);
}
export async function register(payload) {
  const r = await post('/auth/register', payload, { auth: false });
  return adopt(r.data);
}
export async function logout() {
  try {
    await post('/auth/logout', {}, { auth: false });
  } catch {
    /* ignore: we sign out locally regardless */
  }
  setAccessToken(null);
  setState({ user: null });
}
export const forgotPassword = (email) => post('/auth/forgot-password', { email }, { auth: false }).then((r) => r.data);
export const resetPassword = (token, password) => post('/auth/reset-password', { token, password }, { auth: false }).then((r) => r.data);

export function wireAuthLost(navigate) {
  setAuthLostHandler(() => {
    setState({ user: null });
    navigate('/login');
  });
}
export const isAdmin = (u) => u?.role === 'admin';
