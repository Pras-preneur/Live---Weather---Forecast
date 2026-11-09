/**
 * /api/v1 router.
 * Phase 5 adds /analyze.
 */
import { Router } from 'express';
import { health } from '../controllers/health.controller.js';
import authRoutes from './auth.routes.js';
import locationRoutes from './location.routes.js';
import checklistRoutes from './checklist.routes.js';
import progressRoutes from './progress.routes.js';
import resourceRoutes from './resource.routes.js';
import adminRoutes from './admin.routes.js';
import weatherRoutes from './weather.routes.js';
import analyzeRoutes from './analyze.routes.js';

const router = Router();

router.get('/health', health);
router.use('/auth', authRoutes);
router.use('/locations', locationRoutes);
router.use('/checklists', checklistRoutes);
router.use('/progress', progressRoutes);
router.use('/resources', resourceRoutes);
router.use('/weather', weatherRoutes);
router.use('/analyze', analyzeRoutes);
router.use('/admin', adminRoutes);

export default router;
