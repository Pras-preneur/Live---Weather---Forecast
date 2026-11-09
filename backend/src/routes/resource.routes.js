import { Router } from 'express';
import * as c from '../controllers/resource.controller.js';
import * as v from '../validators/resource.validators.js';
import validate from '../middleware/validate.js';

const r = Router();

r.get('/', validate(v.list), c.list);
r.get('/categories', c.categories);
r.get('/:slug', validate(v.slugParam), c.getBySlug);

export default r;
