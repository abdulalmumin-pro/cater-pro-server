import { Router } from 'express';
import { requireRole, verifyJWT } from '../../middlewares/auth';
import { validate } from '../../middlewares/validate';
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
  getOwnedPackage,
);
router.get('/:id', getPublicPackage);

router.use(verifyJWT, requireRole('manager'));

router.post('/', validate(createPackageSchema), createPackage);
router.put('/:id', validate(updatePackageSchema), updateOwnedPackage);
router.delete('/:id', deleteOwnedPackage);

router.post(
  '/:id/menu-items',
  validate(createMenuItemSchema),
  addMenuItem,
);
router.put(
  '/:id/menu-items/:menuItemId',
  validate(updateMenuItemSchema),
  updateMenuItem,
);
router.delete('/:id/menu-items/:menuItemId', removeMenuItem);

export default router;
