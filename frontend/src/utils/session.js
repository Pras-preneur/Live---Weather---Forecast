/** "Has this visitor already passed the entry screen in this browser tab?" (sessionStorage, never throws). */
const KEY = 'wip.entered';
export function hasEntered() { try { return sessionStorage.getItem(KEY) === '1'; } catch { return true; } }
export function markEntered() { try { sessionStorage.setItem(KEY, '1'); } catch { /* ignore */ } }

/** Only allow in-app redirects such as "/dashboard" (never external links or the sign-in pages themselves). */
export function safeNext(next) {
  if (typeof next !== 'string' || !next.startsWith('/') || next.startsWith('//')) return '/';
  const path = next.split('?')[0];
  return ['/login', '/register', '/forgot', '/reset'].includes(path) ? '/' : next;
}
