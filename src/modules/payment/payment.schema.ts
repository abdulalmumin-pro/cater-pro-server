import { z } from 'zod';

export const PAYMENT_STATUSES = [
  'Pending',
  'Paid',
  'Failed',
  'Refunded',
] as const;

export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

const objectIdSchema = z
  .string()
  .trim()
  .regex(/^[a-f\d]{24}$/i, 'Invalid id');

export const initiatePaymentSchema = z.object({
  bookingId: objectIdSchema,
  method: z
    .string()
    .trim()
    .min(1, 'Payment method is required')
    .max(50, 'Payment method must be at most 50 characters'),
});

export const verifyPaymentSchema = z
  .object({
    transactionId: z
      .string()
      .trim()
      .min(1, 'Transaction id is required')
      .max(150, 'Transaction id must be at most 150 characters'),
  })
  .catchall(z.unknown());

export type InitiatePaymentInput = z.infer<typeof initiatePaymentSchema>;
export type VerifyPaymentInput = z.infer<typeof verifyPaymentSchema>;
