/** Fetch wrapper: envelope unwrap, timeout, offline errors, single-flight refresh on 401. */
const BASE = (typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_BASE_URL) || '/api/v1';
const TIMEOUT_MS = 15000;

let accessToken = null;
let refreshing = null;
let onAuthLost = () => {};

export class ApiError extends Error {
  constructor(message, { status = 0, code = 'ERROR', details } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const setAccessToken = (t) => (accessToken = t);
export const getAccessToken = () => accessToken;
export const setAuthLostHandler = (fn) => (onAuthLost = fn);

export function qs(params = {}) {
  const u = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') u.set(k, v);
  const s = u.toString();
  return s ? `?${s}` : '';
}

async function rawFetch(path, { method = 'GET', body, auth = true, signal } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(new DOMException('timeout', 'TimeoutError')), TIMEOUT_MS);
  if (signal) signal.addEventListener('abort', () => ctrl.abort(signal.reason), { once: true });
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (auth && accessToken) headers.Authorization = `Bearer ${accessToken}`;
  try {
    return await fetch(`${BASE}${path}`, {
      method,
      headers,
      credentials: 'include',
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: ctrl.signal,
    });
  } catch (err) {
    if (signal?.aborted) throw err;
    if (err?.name === 'TimeoutError' || ctrl.signal.aborted) throw new ApiError('The server took too long to respond.', { code: 'TIMEOUT' });
    throw new ApiError(
      typeof navigator !== 'undefined' && navigator.onLine === false
        ? 'You appear to be offline.'
        : 'Cannot reach the server. Check your connection and try again.',
      { code: 'NETWORK' },
    );
  } finally {
    clearTimeout(timer);
  }
}

export async function refreshSession() {
  if (!refreshing) {
    refreshing = (async () => {
      try {
        const res = await rawFetch('/auth/refresh', { method: 'POST', auth: false });
        if (!res.ok) return null;
        const json = await res.json();
        accessToken = json?.data?.accessToken || null;
        return json?.data || null;
      } catch {
        return null;
      } finally {
        refreshing = null;
      }
    })();
  }
  return refreshing;
}

async function parse(res) {
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    /* non-JSON body */
  }
  if (!res.ok || json?.success === false) {
    const e = json?.error || {};
    throw new ApiError(e.message || `Request failed (${res.status})`, { status: res.status, code: e.code || 'HTTP_ERROR', details: e.details });
  }
  return json;
}

/** Returns the full envelope { data, meta }. */
export async function request(path, opts = {}) {
  let res = await rawFetch(path, opts);
  if (res.status === 401 && accessToken && opts.auth !== false && !opts._retried && !path.startsWith('/auth/')) {
    const ok = await refreshSession();
    if (ok) res = await rawFetch(path, { ...opts, _retried: true });
    else {
      accessToken = null;
      onAuthLost();
    }
  }
  return parse(res);
}

export const get = (path, params, opts) => request(path + qs(params), opts);
export const post = (path, body, opts) => request(path, { ...opts, method: 'POST', body: body ?? {} });
export const patch = (path, body, opts) => request(path, { ...opts, method: 'PATCH', body });
export const put = (path, body, opts) => request(path, { ...opts, method: 'PUT', body });
export const del = (path, opts) => request(path, { ...opts, method: 'DELETE' });
