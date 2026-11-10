const NS = 'http://www.w3.org/2000/svg';
const P = {
  globe: 'M12 2a10 10 0 100 20 10 10 0 000-20zM2 12h20M12 2c3 3 4.5 6.5 4.5 10S15 19 12 22M12 2C9 5 7.5 8.5 7.5 12S9 19 12 22',
  map: 'M9 3L3 5v16l6-2 6 2 6-2V3l-6 2-6-2zM9 3v16M15 5v16',
  list: 'M9 6h12M9 12h12M9 18h12M4 6h.01M4 12h.01M4 18h.01',
  life: 'M12 2a10 10 0 100 20 10 10 0 000-20zM12 8a4 4 0 100 8 4 4 0 000-8zM5 5l3.5 3.5M15.5 15.5L19 19M19 5l-3.5 3.5M8.5 15.5L5 19',
  chart: 'M4 20V10M10 20V4M16 20v-8M22 20H2',
  shield: 'M12 2l8 3v6c0 5-3.5 9-8 11-4.5-2-8-6-8-11V5l8-3zM9 12l2 2 4-4',
  search: 'M11 4a7 7 0 100 14 7 7 0 000-14zM21 21l-4.5-4.5',
  sun: 'M12 8a4 4 0 100 8 4 4 0 000-8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  moon: 'M21 12.8A9 9 0 1111.2 3 7 7 0 0021 12.8z',
  back: 'M15 18l-6-6 6-6',
  menu: 'M4 6h16M4 12h16M4 18h16',
  chevron: 'M9 18l6-6-6-6',
  cube: 'M12 2l9 5v10l-9 5-9-5V7l9-5zM12 12l9-5M12 12v10M12 12L3 7',
  flat: 'M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2V6z',
  pin: 'M12 22s7-6.5 7-12a7 7 0 10-14 0c0 5.5 7 12 7 12zM12 7a3 3 0 100 6 3 3 0 000-6z',
  phone: 'M5 4h4l2 5-2.5 1.5a11 11 0 005 5L15 13l5 2v4a2 2 0 01-2 2A16 16 0 013 6a2 2 0 012-2z',
  alert: 'M12 3l10 18H2L12 3zM12 10v5M12 18h.01',
  check: 'M5 12l5 5 9-10',
  plus: 'M12 5v14M5 12h14',
  refresh: 'M20 11a8 8 0 10-2.3 5.7M20 4v7h-7',
  user: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21a8 8 0 0116 0',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 100 6 3 3 0 000-6z',
  eyeoff: 'M3 3l18 18M10.6 5.1A10 10 0 0112 5c6 0 10 7 10 7a17 17 0 01-3.2 4M6.6 6.6A17 17 0 002 12s4 7 10 7a9.7 9.7 0 004.3-1M9.9 9.9a3 3 0 004.2 4.2',
  cloud: 'M7 18a4 4 0 010-8 5.5 5.5 0 0110.6 1.2A3.4 3.4 0 0117 18H7z',
  bell: 'M6 9a6 6 0 1112 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9zM10 20a2 2 0 004 0',
  star: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9L12 3z',
  drop: 'M12 3s6 6.5 6 11a6 6 0 01-12 0c0-4.5 6-11 6-11z',
  wind: 'M3 8h10.5a2.5 2.5 0 10-2.5-2.5M3 12h15a2.5 2.5 0 11-2.5 2.5M3 16h6.5',
  rain: 'M7 13a4 4 0 010-8 5.5 5.5 0 0110.6 1.2A3.4 3.4 0 0117 13H7zM8.5 16.5L7.5 20M12.5 16.5l-1 3.5M16.5 16.5l-1 3.5',
  'w-clear': 'M12 8a4 4 0 100 8 4 4 0 000-8zM12 2v2.5M12 19.5V22M4.2 4.2L6 6M18 18l1.8 1.8M2 12h2.5M19.5 12H22M4.2 19.8L6 18M18 6l1.8-1.8',
  'w-partly': 'M9 3v1.5M3.5 5.5l1.1 1.1M15.5 5.5l-1.1 1.1M2 10.5h1.5M6.2 10.3a3.8 3.8 0 015.9-3.3M8.5 21a3.5 3.5 0 010-7 4.8 4.8 0 019.2 1A3 3 0 0117 21H8.5z',
  'w-cloud': 'M7 19a4.5 4.5 0 010-9 6 6 0 0111.6 1.4A3.8 3.8 0 0118 19H7z',
  'w-fog': 'M7 12.5a4 4 0 010-8 5.5 5.5 0 0110.6 1.2A3.4 3.4 0 0117 12.5H7zM3.5 16.5h17M6 20.5h12',
  'w-drizzle': 'M7 13a4 4 0 010-8 5.5 5.5 0 0110.6 1.2A3.4 3.4 0 0117 13H7zM8 16.5l-.7 1.8M12 16.5l-.7 1.8M16 16.5l-.7 1.8M10 20l-.7 1.8M14 20l-.7 1.8',
  'w-rain': 'M7 13a4 4 0 010-8 5.5 5.5 0 0110.6 1.2A3.4 3.4 0 0117 13H7zM8.5 16.5L7.5 21M12.5 16.5l-1 4.5M16.5 16.5l-1 4.5',
  'w-snow': 'M7 13a4 4 0 010-8 5.5 5.5 0 0110.6 1.2A3.4 3.4 0 0117 13H7zM8 17h.01M12 19h.01M16 17h.01M10 21.5h.01M14 21.5h.01M12 15.5h.01',
  'w-storm': 'M7 13a4 4 0 010-8 5.5 5.5 0 0110.6 1.2A3.4 3.4 0 0117 13H7zM12.8 13.5l-2.6 4h3.6l-2.6 4.5',
  sparkle: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3zM19 16l.7 2.3L22 19l-2.3.7L19 22l-.7-2.3L16 19l2.3-.7L19 16z',
};
/** Line weather icons, keyed like utils/weather.js ICON (clear, partly, cloud, fog, drizzle, rain, snow, storm). */
export const weatherIcon = (key, size = 22) => icon(`w-${P[`w-${key}`] ? key : 'cloud'}`, size);
export function icon(name, size = 20) {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', size);
  svg.setAttribute('height', size);
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.8');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const path = document.createElementNS(NS, 'path');
  path.setAttribute('d', P[name] || P.globe);
  svg.append(path);
  return svg;
}
