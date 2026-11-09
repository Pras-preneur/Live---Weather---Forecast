import { Router } from 'express';
import * as c from '../controllers/location.controller.js';
import * as v from '../validators/location.validators.js';
import validate from '../middleware/validate.js';

const r = Router();

r.get('/', validate(v.list), c.list);
r.get('/search', validate(v.search), c.search);
r.get('/nearest', validate(v.nearest), c.nearest);
r.get('/states', c.states);
r.get('/states/:code/districts', validate(v.stateParam), c.districtsOfState);
r.get('/:code', validate(v.codeParam), c.getByCode);

export default r;
