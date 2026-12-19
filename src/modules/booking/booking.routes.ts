import { Router } from 'express';
import { requireRole, verifyJWT } from '../../middlewares/auth';
import { validate, validateParams } from '../../middlewares/validate';
import {
  acceptBooking,
  cancelBooking,
  createBooking,
  getBookingById,
  listManagerBookings,
  listManagerEvents,
  listMyBookings,
  progressBooking,
  rejectBooking,
} from './booking.controller';
import {
  bookingIdParamSchema,
  createBookingSchema,
  progressBookingSchema,
} from './booking.schema';

const router = Router();

router.post(
  '/',
  verifyJWT,
  requireRole('customer'),
  validate(createBookingSchema),
  createBooking,
);
router.get('/my', verifyJWT, requireRole('customer'), listMyBookings);
router.get(
  '/:id',
  verifyJWT,
  requireRole('customer', 'manager', 'admin'),
  validateParams(bookingIdParamSchema),
  getBookingById,
);
router.patch(
  '/:id/cancel',
  verifyJWT,
  requireRole('customer'),
  validateParams(bookingIdParamSchema),
  cancelBooking,
);

export const managerBookingRoutes = Router();

managerBookingRoutes.use(verifyJWT, requireRole('manager'));

managerBookingRoutes.get('/bookings', listManagerBookings);
managerBookingRoutes.patch(
  '/bookings/:id/accept',
  validateParams(bookingIdParamSchema),
  acceptBooking,
);
managerBookingRoutes.patch(
  '/bookings/:id/reject',
  validateParams(bookingIdParamSchema),
  rejectBooking,
);

managerBookingRoutes.get('/events', listManagerEvents);
managerBookingRoutes.patch(
  '/events/:id/progress',
  validateParams(bookingIdParamSchema),
  validate(progressBookingSchema),
  progressBooking,
);

export default router;
