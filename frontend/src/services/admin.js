import { get, post, patch, del } from './api.js';

const data = (r) => r.data;
const withMeta = (r) => ({ rows: r.data, meta: r.meta || {} });

export const stats = () => get('/admin/stats').then(data);
export const listChecklists = () => get('/admin/checklists', { limit: 100 }).then(withMeta);
export const updateChecklist = (id, body) => patch(`/admin/checklists/${id}`, body).then(data);
export const addItem = (id, body) => post(`/admin/checklists/${id}/items`, body).then(data);
export const updateItem = (id, key, body) => patch(`/admin/checklists/${id}/items/${encodeURIComponent(key)}`, body).then(data);
export const removeItem = (id, key) => del(`/admin/checklists/${id}/items/${encodeURIComponent(key)}`).then(data);

export const listResources = (params) => get('/admin/resources', { limit: 100, ...params }).then(withMeta);
export const verifyResource = (id, status, note) => post(`/admin/resources/${id}/verify`, { status, ...(note ? { note } : {}) }).then(data);
export const updateResource = (id, body) => patch(`/admin/resources/${id}`, body).then(data);

export const listUsers = (params) => get('/admin/users', { limit: 50, ...params }).then(withMeta);
export const changeRole = (id, role) => patch(`/admin/users/${id}/role`, { role }).then(data);
export const changeStatus = (id, isActive) => patch(`/admin/users/${id}/status`, { isActive }).then(data);

export const auditLogs = (params) => get('/admin/audit-logs', { limit: 30, ...params }).then(withMeta);
