import { Router } from 'express';
import { requireRole, verifyJWT } from '../../middlewares/auth';
import { validate, validateParams } from '../../middlewares/validate';
import {
  addMenuItem,
  createPackage,
  deleteOwnedPackage,
  getOwnedPackage,
  getPublicPackage,
  listFeaturedPackages,
  listOwnedPackages,
  listPublicPackages,
  removeMenuItem,
  updateMenuItem,
  updateOwnedPackage,
} from './package.controller';
import {
  createMenuItemSchema,
  createPackageSchema,
  packageIdParamSchema,
  packageMenuItemParamsSchema,
  updateMenuItemSchema,
  updatePackageSchema,
} from './package.schema';

const router = Router();

router.get('/', listPublicPackages);
router.get('/featured', listFeaturedPackages);
router.get('/mine', verifyJWT, requireRole('manager'), listOwnedPackages);
router.get(
  '/mine/:id',
  verifyJWT,
  requireRole('manager'),
  validateParams(packageIdParamSchema),
  getOwnedPackage,
);
router.get('/:id', validateParams(packageIdParamSchema), getPublicPackage);

router.use(verifyJWT, requireRole('manager'));

router.post('/', validate(createPackageSchema), createPackage);
router.put(
  '/:id',
  validateParams(packageIdParamSchema),
  validate(updatePackageSchema),
  updateOwnedPackage,
);
router.delete(
  '/:id',
  validateParams(packageIdParamSchema),
  deleteOwnedPackage,
);

router.post(
  '/:id/menu-items',
  validateParams(packageIdParamSchema),
  validate(createMenuItemSchema),
  addMenuItem,
);
router.put(
  '/:id/menu-items/:menuItemId',
  validateParams(packageMenuItemParamsSchema),
  validate(updateMenuItemSchema),
  updateMenuItem,
);
router.delete(
  '/:id/menu-items/:menuItemId',
  validateParams(packageMenuItemParamsSchema),
  removeMenuItem,
);

export default router;
