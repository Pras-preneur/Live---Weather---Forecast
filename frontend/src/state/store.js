import { getItem, setItem } from '../utils/storage.js';

const initialTheme = () => {
  const saved = getItem('wip.theme');
  if (saved === 'light' || saved === 'dark') return saved;
  return 'dark'; // dark is the product's default look; users can switch and the choice is remembered
};

const state = {
  user: null,
  theme: initialTheme(),
  sidebarOpen: getItem('wip.sidebar') === '1',
  mapMode: getItem('wip.mapmode') === '2d' ? '2d' : '3d',
  picked: null, // { kind, name, code, lat, lon, ... }
};
const subs = new Set();

export const getState = () => state;
export function setState(patch) {
  Object.assign(state, patch);
  if ('theme' in patch) {
    document.documentElement.dataset.theme = state.theme;
    setItem('wip.theme', state.theme);
  }
  if ('sidebarOpen' in patch) setItem('wip.sidebar', state.sidebarOpen ? '1' : '0');
  if ('mapMode' in patch) setItem('wip.mapmode', state.mapMode);
  for (const fn of [...subs]) fn(state, patch);
}
export function subscribe(fn) {
  subs.add(fn);
  return () => subs.delete(fn);
}
