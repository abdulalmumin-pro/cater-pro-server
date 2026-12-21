import { Router, type Request, type Response } from 'express';
import { requireRole, verifyJWT } from '../middlewares/auth';
import adminRoutes from '../modules/admin/admin.routes';
import aiRoutes from '../modules/ai/ai.routes';
import bookingRoutes, {
  managerBookingRoutes,
} from '../modules/booking/booking.routes';
import categoryRoutes from '../modules/category/category.routes';
import notificationRoutes from '../modules/notification/notification.routes';
import packageRoutes from '../modules/package/package.routes';
import paymentRoutes, {
  adminPaymentRoutes,
  managerPaymentRoutes,
} from '../modules/payment/payment.routes';
import profileRoutes from '../modules/profile/profile.routes';
import reviewRoutes, {
  packageReviewRoutes,
} from '../modules/review/review.routes';
import {
  adminStatsRoutes,
  customerStatsRoutes,
  managerStatsRoutes,
} from '../modules/stats/stats.routes';

const router = Router();

router.use('/bookings', bookingRoutes);
router.use('/payments', paymentRoutes);
router.use('/manager/payments', managerPaymentRoutes);
router.use('/manager/stats', managerStatsRoutes);
router.use('/manager', managerBookingRoutes);
router.use('/admin/transactions', adminPaymentRoutes);
router.use('/admin/stats', adminStatsRoutes);
router.use('/admin', adminRoutes);
router.use('/customer/stats', customerStatsRoutes);
router.use('/profile', profileRoutes);
router.use('/reviews', reviewRoutes);
router.use('/notifications', notificationRoutes);
router.use('/categories', categoryRoutes);
router.use('/ai', aiRoutes);
router.use('/packages', packageReviewRoutes);
router.use('/packages', packageRoutes);

router.get('/health', (_req: Request, res: Response) => {
  res.status(200).json({
    success: true,
    message: 'Server is healthy',
    data: {
      status: 'ok',
      timestamp: new Date().toISOString(),
    },
  });
});

// TODO(remove): temporary test route.
router.get('/auth-test', verifyJWT, (req: Request, res: Response) => {
  res.status(200).json({ success: true, data: req.user });
});

// TODO(remove): temporary test route.
router.get(
  '/admin-test',
  verifyJWT,
  requireRole('admin'),
  (req: Request, res: Response) => {
    res.status(200).json({ success: true, data: req.user });
  },
);

export default router;
