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
  fx: getItem('wip.fx') === '1' ? 'low' : getItem('wip.fx') === '0' ? 'full' : 'auto', // sky quality: 'auto' | 'full' | 'low' (saved choice); the live mode is shown on <html data-fx>
  fxLive: 'full', // the sky's actual mode right now (can differ from the saved choice)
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
  if ('fx' in patch && state.fx !== 'auto') setItem('wip.fx', state.fx === 'low' ? '1' : '0');
  for (const fn of [...subs]) fn(state, patch);
}
export function subscribe(fn) {
  subs.add(fn);
  return () => subs.delete(fn);
}
