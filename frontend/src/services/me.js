import { get, patch, post, del } from './api.js';
import { setState } from '../state/store.js';

export const profile = () => get('/auth/me').then((r) => r.data.user || r.data);
export const setHome = (locationId) => patch('/auth/me', { profile: { homeLocation: locationId } }).then((r) => { const u = r.data.user || r.data; setState({ user: u }); return u; });
export const saveLocation = (locationId, label) => post('/auth/me/saved-locations', { locationId, ...(label ? { label } : {}) }).then((r) => r.data);
export const removeLocation = (locationId) => del(`/auth/me/saved-locations/${locationId}`).then((r) => r.data);
export const updateProfile = (body) => patch('/auth/me', body).then((r) => { const u = r.data.user || r.data; setState({ user: u }); return u; });
export const changePassword = (currentPassword, newPassword) => post('/auth/me/password', { currentPassword, newPassword }).then((r) => r.data);
export const logoutAll = () => post('/auth/logout-all', {}).then((r) => r.data);
