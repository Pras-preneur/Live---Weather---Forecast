import { get, put, del } from './api.js';

/** Hazard groups (ordered by risk when `risk` is given, e.g. "flood:High,heatwave:Moderate"). */
export const listChecklists = (risk, signal) => get('/checklists', { risk }, { signal }).then((r) => r.data);
export const myProgress = () => get('/progress').then((r) => r.data);
export const progressSummary = () => get('/progress/summary').then((r) => r.data);
export const activity = (limit = 10) => get('/progress/activity', { limit }).then((r) => r.data);
export const setItem = (checklistId, itemKey, completed) =>
  put(`/progress/${checklistId}/items/${encodeURIComponent(itemKey)}`, { completed }).then((r) => r.data);
export const resetProgress = (checklistId) => del(`/progress/${checklistId}`).then((r) => r.data);
