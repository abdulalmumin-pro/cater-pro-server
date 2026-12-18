import { z } from 'zod';

export const FOOD_CATEGORIES = [
  'Main Course',
  'Appetizer',
  'Dessert',
  'Beverage',
  'Other',
] as const;

const objectIdSchema = z
  .string()
  .trim()
  .regex(/^[a-f\d]{24}$/i, 'Invalid id');

const menuItemFields = {
  name: z
    .string()
    .trim()
    .min(1, 'Menu item name is required')
    .max(150, 'Menu item name must be at most 150 characters'),
  image: z
    .string()
    .trim()
    .max(500, 'Menu item image must be at most 500 characters')
    .optional(),
  description: z
    .string()
    .trim()
    .max(1000, 'Menu item description must be at most 1000 characters'),
  foodCategory: z.enum(FOOD_CATEGORIES),
};

const menuItemInputSchema = z.object({
  ...menuItemFields,
  _id: objectIdSchema.optional(),
});

const packageFields = {
  name: z
    .string()
    .trim()
    .min(1, 'Name is required')
    .max(150, 'Name must be at most 150 characters'),
  description: z
    .string()
    .trim()
    .max(2000, 'Description must be at most 2000 characters')
    .optional(),
  categoryId: objectIdSchema,
  image: z
    .string()
    .trim()
    .max(500, 'Image must be at most 500 characters')
    .optional(),
  pricePerPerson: z.coerce
    .number()
    .positive('Price per person must be greater than 0'),
  minGuests: z.coerce
    .number()
    .int('Minimum guests must be a whole number')
    .min(1, 'Minimum guests must be at least 1'),
  additionalInfo: z
    .string()
    .trim()
    .max(2000, 'Additional info must be at most 2000 characters')
    .optional(),
  isActive: z.boolean().optional(),
  isFeatured: z.boolean().optional(),
  menuItems: z.array(menuItemInputSchema).optional(),
};

export const createPackageSchema = z.object(packageFields);

export const updatePackageSchema = z
  .object(packageFields)
  .partial()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field is required',
  });

export const createMenuItemSchema = z.object(menuItemFields);

export const updateMenuItemSchema = z
  .object(menuItemFields)
  .partial()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field is required',
  });

export type CreatePackageInput = z.infer<typeof createPackageSchema>;
export type UpdatePackageInput = z.infer<typeof updatePackageSchema>;
export type MenuItemInput = z.infer<typeof menuItemInputSchema>;
export type CreateMenuItemInput = z.infer<typeof createMenuItemSchema>;
export type UpdateMenuItemInput = z.infer<typeof updateMenuItemSchema>;
export type FoodCategory = (typeof FOOD_CATEGORIES)[number];
