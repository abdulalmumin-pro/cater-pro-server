import { Router } from 'express';
import { requireRole, verifyJWT } from '../../middlewares/auth';
import { validate, validateParams } from '../../middlewares/validate';
import {
  adminEntityIdParamSchema,
  adminPackageVisibilitySchema,
  authorizeManagerSchema,
  updateCustomerRoleSchema,
  updateManagerStatusSchema,
} from './admin.schema';
import {
  authorizeManager,
  deleteAdminPackage,
  getAdminBookingDetails,
  getAdminPackage,
  getCustomerDetails,
  getManagerDetails,
  listAdminBookings,
  listAdminPackages,
  listCustomers,
  listManagerBookings,
  listManagerPackages,
  listManagers,
  toggleAdminPackageVisibility,
  updateAdminPackage,
  updateCustomerRole,
  updateManagerStatus,
} from './admin.controller';
import { bookingIdParamSchema } from '../booking/booking.schema';
import {
  packageIdParamSchema,
  updatePackageSchema,
} from '../package/package.schema';

const router = Router();

router.use(verifyJWT, requireRole('admin'));

router.get('/managers', listManagers);
router.post('/managers', validate(authorizeManagerSchema), authorizeManager);
router.get(
  '/managers/:id/packages',
  validateParams(adminEntityIdParamSchema),
  listManagerPackages,
);
router.get(
  '/managers/:id/bookings',
  validateParams(adminEntityIdParamSchema),
  listManagerBookings,
);
router.get(
  '/managers/:id',
  validateParams(adminEntityIdParamSchema),
  getManagerDetails,
);
router.patch(
  '/managers/:id',
  validateParams(adminEntityIdParamSchema),
  validate(updateManagerStatusSchema),
  updateManagerStatus,
);

router.get('/customers', listCustomers);
router.get(
  '/customers/:id',
  validateParams(adminEntityIdParamSchema),
  getCustomerDetails,
);
router.patch(
  '/customers/:id',
  validateParams(adminEntityIdParamSchema),
  validate(updateCustomerRoleSchema),
  updateCustomerRole,
);

router.get('/packages', listAdminPackages);
router.get(
  '/packages/:id',
  validateParams(packageIdParamSchema),
  getAdminPackage,
);
router.patch(
  '/packages/:id/visibility',
  validateParams(packageIdParamSchema),
  validate(adminPackageVisibilitySchema),
  toggleAdminPackageVisibility,
);
router.patch(
  '/packages/:id',
  validateParams(packageIdParamSchema),
  validate(updatePackageSchema),
  updateAdminPackage,
);
router.put(
  '/packages/:id',
  validateParams(packageIdParamSchema),
  validate(updatePackageSchema),
  updateAdminPackage,
);
router.delete(
  '/packages/:id',
  validateParams(packageIdParamSchema),
  deleteAdminPackage,
);

router.get('/bookings', listAdminBookings);
router.get(
  '/bookings/:id',
  validateParams(bookingIdParamSchema),
  getAdminBookingDetails,
);

export default router;
