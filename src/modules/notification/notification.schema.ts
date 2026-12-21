import { z } from 'zod';

export const notificationIdParamSchema = z.object({
  id: z
    .string()
    .trim()
    .regex(/^[a-f\d]{24}$/i, 'Invalid notification id'),
});
