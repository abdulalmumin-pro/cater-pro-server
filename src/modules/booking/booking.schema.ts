import { z } from 'zod';

const objectIdSchema = z
  .string()
  .trim()
  .regex(/^[a-f\d]{24}$/i, 'Invalid id');

export const createBookingSchema = z.object({
  packageId: objectIdSchema,
  eventType: z
    .string()
    .trim()
    .min(1, 'Event type is required')
    .max(100, 'Event type must be at most 100 characters'),
  eventDate: z.coerce.date().refine((date) => date.getTime() > Date.now(), {
    message: 'Event date must be in the future',
  }),
  location: z
    .string()
    .trim()
    .min(1, 'Location is required')
    .max(300, 'Location must be at most 300 characters'),
  guestCount: z.coerce
    .number()
    .int('Guest count must be a whole number')
    .positive('Guest count must be greater than 0'),
  specialInstructions: z
    .string()
    .trim()
    .max(2000, 'Special instructions must be at most 2000 characters')
    .optional(),
});

export const bookingIdParamSchema = z.object({
  id: z
    .string()
    .trim()
    .regex(/^[a-f\d]{24}$/i, 'Invalid booking id'),
});

export const progressBookingSchema = z.object({
  status: z.enum(['Preparation', 'In Progress', 'Completed']),
});

export type CreateBookingInput = z.infer<typeof createBookingSchema>;
export type ProgressBookingInput = z.infer<typeof progressBookingSchema>;
