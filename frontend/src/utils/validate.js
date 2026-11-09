export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
/** Mirrors backend rule: 8-128 chars, a letter and a digit. Returns an error string or ''. */
export function passwordError(p = '') {
  if (p.length < 8) return 'Use at least 8 characters.';
  if (p.length > 128) return 'Use at most 128 characters.';
  if (!/[A-Za-z]/.test(p)) return 'Include at least one letter.';
  if (!/\d/.test(p)) return 'Include at least one number.';
  return '';
}
export const emailError = (e = '') => (EMAIL_RE.test(e.trim()) ? '' : 'Enter a valid email address.');
export const nameError = (n = '') => (n.trim().length >= 2 ? '' : 'Enter your name (at least 2 characters).');
