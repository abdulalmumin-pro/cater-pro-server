import { z } from 'zod';

const optionalText = (max: number, message: string) =>
  z.string().trim().max(max, message).optional();

export const updateProfileSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'Name cannot be empty')
      .max(100, 'Name must be at most 100 characters')
      .optional(),
    image: optionalText(2048, 'Image must be at most 2048 characters'),
    phone: optionalText(30, 'Phone must be at most 30 characters'),
    businessName: optionalText(
      120,
      'Business name must be at most 120 characters',
    ),
    businessDescription: optionalText(
      1200,
      'Business description must be at most 1200 characters',
    ),
    address: optionalText(240, 'Address must be at most 240 characters'),
    businessImage: optionalText(
      2048,
      'Business image must be at most 2048 characters',
    ),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one profile field is required',
  });

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
