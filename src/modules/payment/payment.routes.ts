import { Router } from 'express';
import { requireRole, verifyJWT } from '../../middlewares/auth';
import { validate } from '../../middlewares/validate';
import {
  handlePaymentCallback,
  initiatePayment,
  listAllTransactions,
  listManagerPayments,
  listMyPayments,
  verifyPayment,
} from './payment.controller';
import {
  initiatePaymentSchema,
  verifyPaymentSchema,
} from './payment.schema';

const router = Router();

router.post('/callback/:outcome', handlePaymentCallback);
router.get('/callback/:outcome', handlePaymentCallback);
router.post(
  '/initiate',
  verifyJWT,
  requireRole('customer'),
  validate(initiatePaymentSchema),
  initiatePayment,
);
router.post(
  '/verify',
  verifyJWT,
  requireRole('customer'),
  validate(verifyPaymentSchema),
  verifyPayment,
);
router.get('/my', verifyJWT, requireRole('customer'), listMyPayments);

export const managerPaymentRoutes = Router();

managerPaymentRoutes.use(verifyJWT, requireRole('manager'));
managerPaymentRoutes.get('/', listManagerPayments);

export const adminPaymentRoutes = Router();

adminPaymentRoutes.use(verifyJWT, requireRole('admin'));
adminPaymentRoutes.get('/', listAllTransactions);

export default router;
