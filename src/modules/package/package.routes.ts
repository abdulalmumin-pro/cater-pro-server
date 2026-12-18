import { Router } from 'express';
import { requireRole, verifyJWT } from '../../middlewares/auth';
import { validate } from '../../middlewares/validate';
import {
  addMenuItem,
  createPackage,
  deleteOwnedPackage,
  getOwnedPackage,
  listOwnedPackages,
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

router.use(verifyJWT, requireRole('manager'));

router.post('/', validate(createPackageSchema), createPackage);
router.get('/', listOwnedPackages);
router.get('/:id', getOwnedPackage);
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
