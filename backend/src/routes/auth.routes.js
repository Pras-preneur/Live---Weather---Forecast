import { Router } from 'express';
import * as c from '../controllers/auth.controller.js';
import * as v from '../validators/auth.validators.js';
import validate from '../middleware/validate.js';
import { authenticate } from '../middleware/auth.js';
import { authLimiter } from '../middleware/rateLimit.js';

const r = Router();

r.post('/register', authLimiter, validate(v.register), c.register);
r.post('/login', authLimiter, validate(v.login), c.login);
r.post('/refresh', validate(v.refresh), c.refresh);
r.post('/logout', validate(v.refresh), c.logout);
r.post('/logout-all', authenticate, c.logoutAll);
r.post('/forgot-password', authLimiter, validate(v.forgotPassword), c.forgotPassword);
r.post('/reset-password', authLimiter, validate(v.resetPassword), c.resetPassword);

r.get('/me', authenticate, c.me);
r.patch('/me', authenticate, validate(v.updateMe), c.updateMe);
r.post('/me/password', authenticate, authLimiter, validate(v.changePassword), c.changePassword);
r.post('/me/saved-locations', authenticate, validate(v.saveLocation), c.saveLocation);
r.delete('/me/saved-locations/:locationId', authenticate, validate(v.locationIdParam), c.removeSavedLocation);

export default r;
