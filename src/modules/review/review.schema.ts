import { z } from 'zod';

const objectIdSchema = z
  .string()
  .trim()
  .regex(/^[a-f\d]{24}$/i, 'Invalid id');

export const createReviewSchema = z.object({
  bookingId: objectIdSchema,
  rating: z.coerce
    .number()
    .int('Rating must be a whole number')
    .min(1, 'Rating must be at least 1')
    .max(5, 'Rating must be at most 5'),
  comment: z
    .string()
    .trim()
    .min(1, 'Comment is required')
    .max(2000, 'Comment must be at most 2000 characters'),
});

export const reviewPackageParamSchema = z.object({
  id: objectIdSchema,
});

export const listReviewsQuerySchema = z.object({
  packageId: z.preprocess(
    (value) => (value === '' ? undefined : value),
    objectIdSchema.optional(),
  ),
});

export type CreateReviewInput = z.infer<typeof createReviewSchema>;
export type ListReviewsQuery = z.infer<typeof listReviewsQuerySchema>;
