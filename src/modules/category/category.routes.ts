import { Router } from 'express';
import { requireRole, verifyJWT } from '../../middlewares/auth';
import { validate, validateParams } from '../../middlewares/validate';
import {
  createCategory,
  deleteCategory,
  listCategories,
  updateCategory,
} from './category.controller';
import {
  categoryIdParamSchema,
  createCategorySchema,
  updateCategorySchema,
} from './category.schema';

const router = Router();

router.get('/', listCategories);

router.post(
  '/',
  verifyJWT,
  requireRole('admin'),
  validate(createCategorySchema),
  createCategory,
);

router.put(
  '/:id',
  verifyJWT,
  requireRole('admin'),
  validateParams(categoryIdParamSchema),
  validate(updateCategorySchema),
  updateCategory,
);

router.delete(
  '/:id',
  verifyJWT,
  requireRole('admin'),
  validateParams(categoryIdParamSchema),
  deleteCategory,
);

export default router;
