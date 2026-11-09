/** Pure helpers for audit snapshots and diffs (no DB imports). */

const SENSITIVE = ['passwordHash', 'tokenVersion', 'sessions', 'passwordReset', '__v'];

/** Plain, secret-free snapshot of a document for before/after diffs. */
export function snapshot(doc) {
  if (!doc) return undefined;
  const obj = typeof doc.toObject === 'function' ? doc.toObject({ depopulate: true }) : { ...doc };
  for (const k of SENSITIVE) delete obj[k];
  return JSON.parse(JSON.stringify(obj));
}

/** Top-level fields whose values differ between two snapshots. */
export function changedFields(before = {}, after = {}) {
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  const ignore = new Set(['updatedAt', 'createdAt', '_id']);
  return [...keys].filter((k) => !ignore.has(k) && JSON.stringify(before[k]) !== JSON.stringify(after[k]));
}
