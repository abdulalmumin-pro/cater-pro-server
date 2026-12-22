import { ObjectId, type Collection, type WithId } from 'mongodb';
import { getDb } from '../../config/db';
import type { AuthUser } from '../../types/express';
import { ApiError } from '../../utils/ApiError';
import { createNotification } from '../notification/notification.service';
import type {
  MenuItem,
  Package,
  PackageWithId,
} from '../package/package.service';
import type { CreateBookingInput, ProgressBookingInput } from './booking.schema';
import {
  canTransition,
  type BookingStatus,
  type PaymentStatus,
} from './booking.state';

export interface BookingPackageSnapshot {
  packageId: ObjectId;
  managerId: string;
  name: string;
  description: string;
  image: string;
  categoryId: ObjectId;
  pricePerPerson: number;
  minGuests: number;
  additionalInfo: string;
  menuItems: MenuItem[];
}

export interface BookingPaymentHistoryEntry {
  _id: ObjectId;
  amount: number;
  method: string;
  status: PaymentStatus;
  transactionId: string;
  paidAt: Date;
}

export interface Booking {
  customerId: string;
  packageId: ObjectId;
  managerId: string;
  packageSnapshot: BookingPackageSnapshot;
  eventType: string;
  eventDate: Date;
  location: string;
  guestCount: number;
  specialInstructions: string;
  totalAmount: number;
  status: BookingStatus;
  paymentStatus: PaymentStatus;
  paymentHistory?: BookingPaymentHistoryEntry[];
  createdAt: Date;
  updatedAt: Date;
}

export type BookingWithId = WithId<Booking>;

const BOOKINGS_COLLECTION = 'bookings';
const PACKAGES_COLLECTION = 'packages';

const EVENT_STATUSES: BookingStatus[] = [
  'Confirmed',
  'Preparation',
  'In Progress',
  'Completed',
];

function bookings(): Collection<Booking> {
  return getDb().collection<Booking>(BOOKINGS_COLLECTION);
}

function packages(): Collection<Package> {
  return getDb().collection<Package>(PACKAGES_COLLECTION);
}

let indexesPromise: Promise<string[]> | null = null;

function ensureBookingIndexes(): Promise<string[]> {
  if (!indexesPromise) {
    indexesPromise = Promise.all([
      bookings().createIndex({ customerId: 1, createdAt: -1 }),
      bookings().createIndex({ managerId: 1, createdAt: -1 }),
      bookings().createIndex({ managerId: 1, eventDate: 1 }),
    ]).catch((error) => {
      indexesPromise = null;
      throw error;
    });
  }

  return indexesPromise;
}

function toObjectId(value: string, label: string): ObjectId {
  if (!ObjectId.isValid(value)) {
    throw new ApiError(400, `Invalid ${label} id`);
  }

  return new ObjectId(value);
}

function buildPackageSnapshot(pkg: PackageWithId): BookingPackageSnapshot {
  return {
    packageId: pkg._id,
    managerId: pkg.managerId,
    name: pkg.name,
    description: pkg.description,
    image: pkg.image,
    categoryId: pkg.categoryId,
    pricePerPerson: pkg.pricePerPerson,
    minGuests: pkg.minGuests,
    additionalInfo: pkg.additionalInfo,
    menuItems: pkg.menuItems.map((item) => ({
      _id: item._id,
      name: item.name,
      description: item.description,
      foodCategory: item.foodCategory,
      ...(item.image !== undefined ? { image: item.image } : {}),
    })),
  };
}

async function findBookingOrThrow(bookingId: string): Promise<BookingWithId> {
  const _id = toObjectId(bookingId, 'booking');
  const booking = await bookings().findOne({ _id });

  if (!booking) {
    throw new ApiError(404, 'Booking not found');
  }

  return booking;
}

export async function createBooking(
  customer: AuthUser,
  input: CreateBookingInput,
): Promise<BookingWithId> {
  await ensureBookingIndexes();

  const packageId = toObjectId(input.packageId, 'package');
  const pkg = await packages().findOne({
    _id: packageId,
    isActive: true,
    isDeleted: { $ne: true },
  });

  if (!pkg) {
    throw new ApiError(404, 'Package not found');
  }

  if (input.guestCount < pkg.minGuests) {
    throw new ApiError(
      400,
      `Guest count must be at least ${pkg.minGuests} for this package`,
    );
  }

  const now = new Date();
  const totalAmount =
    Math.round(pkg.pricePerPerson * input.guestCount * 100) / 100;

  const booking: Booking = {
    customerId: customer.id,
    packageId: pkg._id,
    managerId: pkg.managerId,
    packageSnapshot: buildPackageSnapshot(pkg),
    eventType: input.eventType,
    eventDate: input.eventDate,
    location: input.location,
    guestCount: input.guestCount,
    specialInstructions: input.specialInstructions ?? '',
    totalAmount,
    status: 'Pending',
    paymentStatus: 'Unpaid',
    createdAt: now,
    updatedAt: now,
  };

  const { insertedId } = await bookings().insertOne(booking);

  return { ...booking, _id: insertedId };
}

export async function listCustomerBookings(
  customerId: string,
): Promise<BookingWithId[]> {
  await ensureBookingIndexes();

  return bookings().find({ customerId }).sort({ createdAt: -1 }).toArray();
}

export async function getBookingForActor(
  actor: AuthUser,
  bookingId: string,
): Promise<BookingWithId> {
  const booking = await findBookingOrThrow(bookingId);

  const isAdmin = actor.role === 'admin';
  const isOwnerCustomer =
    actor.role === 'customer' && booking.customerId === actor.id;
  const isOwningManager =
    actor.role === 'manager' && booking.managerId === actor.id;

  if (!isAdmin && !isOwnerCustomer && !isOwningManager) {
    throw new ApiError(403, 'You do not have access to this booking');
  }

  return booking;
}

export async function cancelBooking(
  customerId: string,
  bookingId: string,
): Promise<BookingWithId> {
  const booking = await findBookingOrThrow(bookingId);

  if (booking.customerId !== customerId) {
    throw new ApiError(403, 'You do not have access to this booking');
  }

  if (!canTransition(booking.status, 'Cancelled', 'customer')) {
    throw new ApiError(
      400,
      `Cannot cancel a booking with status ${booking.status}`,
    );
  }

  const updated = await bookings().findOneAndUpdate(
    { _id: booking._id, status: booking.status },
    { $set: { status: 'Cancelled', updatedAt: new Date() } },
    { returnDocument: 'after' },
  );

  if (!updated) {
    throw new ApiError(409, 'Booking status changed, please retry');
  }

  const packageName = updated.packageSnapshot?.name?.trim() || 'your package';
  await createNotification({
    userId: updated.managerId,
    type: 'booking_cancelled',
    message: `The customer cancelled the booking for ${packageName}.`,
  }).catch(() => undefined);

  return updated;
}

export async function listManagerBookings(
  managerId: string,
): Promise<BookingWithId[]> {
  await ensureBookingIndexes();

  return bookings().find({ managerId }).sort({ createdAt: -1 }).toArray();
}

export async function listManagerEvents(
  managerId: string,
): Promise<BookingWithId[]> {
  await ensureBookingIndexes();

  return bookings()
    .find({ managerId, status: { $in: EVENT_STATUSES } })
    .sort({ eventDate: 1 })
    .toArray();
}

function buildTransitionNotification(
  booking: BookingWithId,
  to: BookingStatus,
): { userId: string; type: string; message: string } | null {
  const packageName = booking.packageSnapshot?.name?.trim() || 'your package';

  switch (to) {
    case 'Confirmed':
      return {
        userId: booking.customerId,
        type: 'booking_accepted',
        message: `Your booking for ${packageName} has been accepted.`,
      };
    case 'Rejected':
      return {
        userId: booking.customerId,
        type: 'booking_rejected',
        message: `Your booking for ${packageName} was rejected.`,
      };
    case 'Preparation':
      return {
        userId: booking.customerId,
        type: 'booking_preparation',
        message: `Your caterer has started preparing for ${packageName}.`,
      };
    case 'In Progress':
      return {
        userId: booking.customerId,
        type: 'booking_in_progress',
        message: `Your event for ${packageName} is now in progress.`,
      };
    case 'Completed':
      return {
        userId: booking.customerId,
        type: 'booking_completed',
        message: `Your booking for ${packageName} has been completed. You can now pay the full amount.`,
      };
    default:
      return null;
  }
}

async function transitionOwnedBooking(
  managerId: string,
  bookingId: string,
  to: BookingStatus,
): Promise<BookingWithId> {
  const booking = await findBookingOrThrow(bookingId);

  if (booking.managerId !== managerId) {
    throw new ApiError(403, 'You do not have access to this booking');
  }

  if (!canTransition(booking.status, to, 'manager')) {
    throw new ApiError(
      400,
      `Cannot transition booking from ${booking.status} to ${to}`,
    );
  }

  const updated = await bookings().findOneAndUpdate(
    { _id: booking._id, status: booking.status },
    { $set: { status: to, updatedAt: new Date() } },
    { returnDocument: 'after' },
  );

  if (!updated) {
    throw new ApiError(409, 'Booking status changed, please retry');
  }

  const notification = buildTransitionNotification(updated, to);

  if (notification && notification.userId) {
    await createNotification(notification);
  }

  return updated;
}

export function acceptBooking(
  managerId: string,
  bookingId: string,
): Promise<BookingWithId> {
  return transitionOwnedBooking(managerId, bookingId, 'Confirmed');
}

export function rejectBooking(
  managerId: string,
  bookingId: string,
): Promise<BookingWithId> {
  return transitionOwnedBooking(managerId, bookingId, 'Rejected');
}

export function progressBooking(
  managerId: string,
  bookingId: string,
  input: ProgressBookingInput,
): Promise<BookingWithId> {
  return transitionOwnedBooking(managerId, bookingId, input.status);
}
