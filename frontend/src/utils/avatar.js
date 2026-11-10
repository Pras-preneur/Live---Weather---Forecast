import { getItem, setItem } from './storage.js';
/** The avatar is kept on this device only (the API accepts https URLs, not uploads). */
const key = (id) => `wip.avatar.${id}`;
export const getAvatar = (id) => { const v = getItem(key(id)); return typeof v === 'string' && v.startsWith('data:image/') ? v : null; };
export const setAvatar = (id, dataUrl) => { if (dataUrl) setItem(key(id), dataUrl); else try { localStorage.removeItem(key(id)); } catch { /* ignore */ } };
export const ALLOWED = ['image/png', 'image/jpeg', 'image/webp'];
/** Validate + centre-crop to a 160px square JPEG data URL. Rejects non-images and files over 5 MB. */
export function fileToAvatar(file, size = 160) {
  return new Promise((resolve, reject) => {
    if (!file || !ALLOWED.includes(file.type)) return reject(new Error('Choose a PNG, JPEG or WebP image.'));
    if (file.size > 5 * 1024 * 1024) return reject(new Error('That image is over 5 MB.'));
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => { const c = document.createElement('canvas'); c.width = c.height = size; const s = Math.min(img.width, img.height); c.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size); URL.revokeObjectURL(url); resolve(c.toDataURL('image/jpeg', 0.85)); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('We couldn’t read that image.')); };
    img.src = url;
  });
}
