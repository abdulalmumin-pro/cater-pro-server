import { Router } from 'express';
import { verifyJWT } from '../../middlewares/auth';
import { validateParams } from '../../middlewares/validate';
import {
  listNotifications,
  markNotificationRead,
} from './notification.controller';
import { notificationIdParamSchema } from './notification.schema';

const router = Router();

router.use(verifyJWT);

router.get('/', listNotifications);
router.patch(
  '/:id/read',
  validateParams(notificationIdParamSchema),
  markNotificationRead,
);

export default router;
