import { Router } from 'express';
import { requireRole, verifyJWT } from '../../middlewares/auth';
import { validate, validateParams } from '../../middlewares/validate';
import {
  createReview,
  listPackageReviews,
  listReviews,
} from './review.controller';
import {
  createReviewSchema,
  reviewPackageParamSchema,
} from './review.schema';

const router = Router();

router.get('/', listReviews);
router.post(
  '/',
  verifyJWT,
  requireRole('customer'),
  validate(createReviewSchema),
  createReview,
);

export const packageReviewRoutes = Router();

packageReviewRoutes.get(
  '/:id/reviews',
  validateParams(reviewPackageParamSchema),
  listPackageReviews,
);

export default router;
