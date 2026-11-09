import { Router } from 'express';
import * as c from '../controllers/admin.controller.js';
import * as ck from '../validators/checklist.validators.js';
import * as rs from '../validators/resource.validators.js';
import * as ad from '../validators/admin.validators.js';
import validate from '../middleware/validate.js';
import { authenticate, authorize } from '../middleware/auth.js';

const r = Router();
r.use(authenticate, authorize('admin'));

r.get('/stats', c.stats);

// checklists + items
r.get('/checklists', validate(ck.adminList), c.listChecklists);
r.post('/checklists', validate(ck.create), c.createChecklist);
r.get('/checklists/:id', validate(ck.idParam), c.getChecklist);
r.patch('/checklists/:id', validate(ck.update), c.updateChecklist);
r.delete('/checklists/:id', validate(ck.remove), c.deleteChecklist);
r.post('/checklists/:id/items', validate(ck.addItem), c.addItem);
r.patch('/checklists/:id/items/:key', validate(ck.updateItem), c.updateItem);
r.delete('/checklists/:id/items/:key', validate(ck.itemParams), c.removeItem);

// resources
r.get('/resources', validate(rs.adminList), c.listResources);
r.post('/resources', validate(rs.create), c.createResource);
r.patch('/resources/:id', validate(rs.update), c.updateResource);
r.post('/resources/:id/verify', validate(rs.verify), c.verifyResource);
r.delete('/resources/:id', validate(rs.remove), c.deleteResource);

// audit log
r.get('/audit-logs', validate(ad.auditList), c.listAuditLogs);

// users & roles
r.get('/users', validate(ad.listUsers), c.listUsers);
r.patch('/users/:id/role', validate(ad.changeRole), c.changeRole);
r.patch('/users/:id/status', validate(ad.changeStatus), c.changeStatus);

export default r;
