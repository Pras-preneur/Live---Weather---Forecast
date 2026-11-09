import { Router } from 'express';
import * as c from '../controllers/progress.controller.js';
import * as v from '../validators/progress.validators.js';
import validate from '../middleware/validate.js';
import { authenticate } from '../middleware/auth.js';

/** Saving progress requires login (guests can still browse checklists). */
const r = Router();
r.use(authenticate);

r.get('/', validate(v.listQuery), c.list);
r.get('/summary', validate(v.summaryQuery), c.summary);
r.get('/activity', validate(v.activityQuery), c.activityFeed);
r.put('/:checklistId', validate(v.setItems), c.setItems);
r.delete('/:checklistId', validate(v.checklistParam), c.reset);
r.put('/:checklistId/items/:itemKey', validate(v.toggleItem), c.toggleItem);

export default r;
