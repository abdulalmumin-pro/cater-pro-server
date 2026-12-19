import type { Role } from '../../types/express';

export const BOOKING_STATUSES = [
  'Pending',
  'Confirmed',
  'Rejected',
  'Cancelled',
  'Preparation',
  'In Progress',
  'Completed',
] as const;

export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export const PAYMENT_STATUSES = [
  'Unpaid',
  'Pending',
  'Paid',
  'Failed',
  'Refunded',
] as const;

export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

type TransitionRule = Partial<Record<BookingStatus, readonly Role[]>>;

const TRANSITION_RULES: Record<BookingStatus, TransitionRule> = {
  Pending: {
    Confirmed: ['manager'],
    Rejected: ['manager'],
    Cancelled: ['customer'],
  },
  Confirmed: {
    Preparation: ['manager'],
  },
  Preparation: {
    'In Progress': ['manager'],
  },
  'In Progress': {
    Completed: ['manager'],
  },
  Rejected: {},
  Cancelled: {},
  Completed: {},
};

export function canTransition(
  from: BookingStatus,
  to: BookingStatus,
  actorRole: Role,
): boolean {
  // TODO(manual): review and finalize transition rules
  const allowedRoles = TRANSITION_RULES[from]?.[to];

  return allowedRoles ? allowedRoles.includes(actorRole) : false;
}
