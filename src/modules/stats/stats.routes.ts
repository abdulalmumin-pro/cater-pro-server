import { Router } from 'express';
import { requireRole, verifyJWT } from '../../middlewares/auth';
import {
  getAdminStats,
  getCustomerStats,
  getManagerStats,
} from './stats.controller';

export const adminStatsRoutes = Router();

adminStatsRoutes.use(verifyJWT, requireRole('admin'));
adminStatsRoutes.get('/', getAdminStats);

export const managerStatsRoutes = Router();

managerStatsRoutes.use(verifyJWT, requireRole('manager'));
managerStatsRoutes.get('/', getManagerStats);

export const customerStatsRoutes = Router();

customerStatsRoutes.use(verifyJWT, requireRole('customer'));
customerStatsRoutes.get('/', getCustomerStats);
