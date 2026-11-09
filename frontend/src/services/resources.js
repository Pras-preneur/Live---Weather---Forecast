import { get } from './api.js';
export const listResources = (params) => get('/resources', params).then((r) => r.data);
export const listCategories = () => get('/resources/categories').then((r) => r.data);
