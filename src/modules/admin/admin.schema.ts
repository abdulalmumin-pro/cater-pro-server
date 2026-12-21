import { z } from 'zod';
import {
  BOOKING_STATUSES,
  PAYMENT_STATUSES,
} from '../booking/booking.state';

export const ADMIN_ROLES = ['customer', 'manager', 'admin'] as const;
export type AdminRole = (typeof ADMIN_ROLES)[number];

const emptyToUndefined = (value: unknown): unknown =>
  value === '' ? undefined : value;

const queryString = z.preprocess(
  emptyToUndefined,
  z
    .string()
    .trim()
    .min(1, 'Query value cannot be empty')
    .max(150, 'Query value must be at most 150 characters')
    .optional(),
);

const queryNumber = z.preprocess(
  emptyToUndefined,
  z.coerce.number().nonnegative('Must be zero or greater').optional(),
);

const queryBoolean = z.preprocess(
  emptyToUndefined,
  z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .optional(),
);

const pageField = z.preprocess(
  emptyToUndefined,
  z.coerce
    .number()
    .int('Page must be a whole number')
    .min(1, 'Page must be at least 1')
    .default(1),
);

const limitField = z.preprocess(
  emptyToUndefined,
  z.coerce
    .number()
    .int('Limit must be a whole number')
    .min(1, 'Limit must be at least 1')
    .max(100, 'Limit must be at most 100')
    .default(10),
);

const paginationFields = {
  page: pageField,
  limit: limitField,
};

const dateOnlySchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format')
  .refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);
    return (
      !Number.isNaN(date.getTime()) &&
      date.toISOString().slice(0, 10) === value
    );
  }, 'Invalid calendar date');

export const adminEntityIdParamSchema = z.object({
  id: z
    .string()
    .trim()
    .min(1, 'Id is required')
    .max(150, 'Id must be at most 150 characters'),
});

export const listManagersQuerySchema = z.object({
  ...paginationFields,
  search: queryString,
  isActive: queryBoolean,
});

export const authorizeManagerSchema = z
  .object({
    userId: z
      .string()
      .trim()
      .min(1, 'userId cannot be empty')
      .max(150, 'userId must be at most 150 characters')
      .optional(),
    email: z
      .string()
      .trim()
      .email('Enter a valid email address')
      .max(254, 'Email must be at most 254 characters')
      .optional(),
  })
  .refine((data) => Boolean(data.userId || data.email), {
    message: 'userId or email is required',
    path: ['userId'],
  });

export const updateManagerStatusSchema = z.preprocess(
  (value) => (value === undefined || value === null ? {} : value),
  z.object({
    isActive: z.boolean().optional(),
  }),
);

export const listCustomersQuerySchema = z.object({
  ...paginationFields,
  search: queryString,
  role: z.preprocess(emptyToUndefined, z.enum(ADMIN_ROLES).optional()),
  isActive: queryBoolean,
});

export const updateCustomerRoleSchema = z.object({
  role: z.enum(ADMIN_ROLES),
});

const packageSortSchema = z
  .enum([
    'newest',
    'oldest',
    'price_asc',
    'price_desc',
    'name_asc',
    'name_desc',
  ])
  .default('newest');

const packageFilterFields = {
  ...paginationFields,
  search: queryString,
  category: queryString,
  isActive: queryBoolean,
  isFeatured: queryBoolean,
  minPrice: queryNumber,
  maxPrice: queryNumber,
  sort: z.preprocess(emptyToUndefined, packageSortSchema),
};

const hasValidPriceRange = (data: {
  minPrice?: number;
  maxPrice?: number;
}): boolean =>
  data.minPrice === undefined ||
  data.maxPrice === undefined ||
  data.minPrice <= data.maxPrice;

const priceRangeOptions = {
  message: 'minPrice must be less than or equal to maxPrice',
  path: ['minPrice'],
};

export const listAdminPackagesQuerySchema = z
  .object({
    ...packageFilterFields,
    managerId: queryString,
    manager: queryString,
  })
  .refine(hasValidPriceRange, priceRangeOptions);

export const listManagerPackagesQuerySchema = z
  .object(packageFilterFields)
  .refine(hasValidPriceRange, priceRangeOptions);

export const adminPackageVisibilitySchema = z.preprocess(
  (value) => (value === undefined || value === null ? {} : value),
  z.object({
    isActive: z.boolean().optional(),
  }),
);

const bookingFilterFields = {
  ...paginationFields,
  search: queryString,
  date: z.preprocess(emptyToUndefined, dateOnlySchema.optional()),
  from: z.preprocess(emptyToUndefined, dateOnlySchema.optional()),
  to: z.preprocess(emptyToUndefined, dateOnlySchema.optional()),
  paymentStatus: z.preprocess(
    emptyToUndefined,
    z.enum(PAYMENT_STATUSES).optional(),
  ),
  bookingStatus: z.preprocess(
    emptyToUndefined,
    z.enum(BOOKING_STATUSES).optional(),
  ),
  status: z.preprocess(emptyToUndefined, z.enum(BOOKING_STATUSES).optional()),
};

const hasValidDateRange = (data: { from?: string; to?: string }): boolean =>
  !data.from || !data.to || data.from <= data.to;

const dateRangeOptions = {
  message: 'from must be on or before to',
  path: ['from'],
};

export const listAdminBookingsQuerySchema = z
  .object({
    ...bookingFilterFields,
    managerId: queryString,
    manager: queryString,
  })
  .refine(hasValidDateRange, dateRangeOptions);

export const listManagerBookingsQuerySchema = z
  .object(bookingFilterFields)
  .refine(hasValidDateRange, dateRangeOptions);

export type AuthorizeManagerInput = z.infer<typeof authorizeManagerSchema>;
export type UpdateManagerStatusInput = z.infer<
  typeof updateManagerStatusSchema
>;
export type UpdateCustomerRoleInput = z.infer<
  typeof updateCustomerRoleSchema
>;
export type AdminPackageVisibilityInput = z.infer<
  typeof adminPackageVisibilitySchema
>;
export type ListManagersQuery = z.infer<typeof listManagersQuerySchema>;
export type ListCustomersQuery = z.infer<typeof listCustomersQuerySchema>;
export type ListAdminPackagesQuery = z.infer<
  typeof listAdminPackagesQuerySchema
>;
export type ListManagerPackagesQuery = z.infer<
  typeof listManagerPackagesQuerySchema
>;
export type ListAdminBookingsQuery = z.infer<
  typeof listAdminBookingsQuerySchema
>;
export type ListManagerBookingsQuery = z.infer<
  typeof listManagerBookingsQuerySchema
>;
