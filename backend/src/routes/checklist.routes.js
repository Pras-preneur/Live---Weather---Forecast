import { Router } from 'express';
import * as c from '../controllers/checklist.controller.js';
import * as v from '../validators/checklist.validators.js';
import validate from '../middleware/validate.js';

const r = Router();

r.get('/', validate(v.list), c.list);
r.get('/:hazard', validate(v.hazardParam), c.byHazard);
r.get('/:hazard/export', validate(v.exportQuery), c.exportHazard);
r.get('/:hazard/:phase', validate(v.hazardPhaseParams), c.byHazardPhase);

export default r;
