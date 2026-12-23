import {
  ObjectId,
  type Collection,
  type Document,
  type Filter,
  type WithId,
} from 'mongodb';
import { getAuthDb, getDb } from '../../config/db';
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
  paymentLockUntil?: Date;
  customerName?: string;
  customerEmail?: string;
  createdAt: Date;
  updatedAt: Date;
}

export type BookingWithId = WithId<Booking>;

const BOOKINGS_COLLECTION = 'bookings';
const PACKAGES_COLLECTION = 'packages';
const LIST_LIMIT = 200;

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

interface CustomerContact {
  name?: string;
  email?: string;
}

async function lookupCustomerContacts(
  customerIds: string[],
): Promise<Map<string, CustomerContact>> {
  const uniqueIds = [...new Set(customerIds.filter(Boolean))];
  const contacts = new Map<string, CustomerContact>();

  if (uniqueIds.length === 0) {
    return contacts;
  }

  try {
    const filters: Filter<Document>[] = [{ id: { $in: uniqueIds } }];
    const objectIds = uniqueIds
      .filter((id) => ObjectId.isValid(id))
      .map((id) => new ObjectId(id));

    if (objectIds.length > 0) {
      filters.push({ _id: { $in: objectIds } });
    }

    const users = await getAuthDb()
      .collection<Document>('user')
      .find(
        { $or: filters },
        { projection: { _id: 1, id: 1, name: 1, email: 1 } },
      )
      .toArray();

    for (const user of users) {
      const name = typeof user.name === 'string' ? user.name : undefined;
      const email = typeof user.email === 'string' ? user.email : undefined;
      const contact: CustomerContact = {
        ...(name?.trim() ? { name: name.trim() } : {}),
        ...(email?.trim() ? { email: email.trim() } : {}),
      };

      for (const key of [user._id, user.id]) {
        if (key !== undefined && key !== null) {
          contacts.set(String(key), contact);
        }
      }
    }
  } catch (error) {
    console.error('Failed to look up booking customer contacts:', error);
  }

  return contacts;
}

async function attachCustomerContacts<
  T extends Pick<BookingWithId, 'customerId'>,
>(items: T[]): Promise<(T & CustomerContact)[]> {
  if (items.length === 0) {
    return items;
  }

  const contacts = await lookupCustomerContacts(
    items.map((item) => item.customerId),
  );

  return items.map((item) => {
    const contact = contacts.get(item.customerId);
    if (!contact) {
      return item;
    }

    return {
      ...item,
      ...(contact.name ? { customerName: contact.name } : {}),
      ...(contact.email ? { customerEmail: contact.email } : {}),
    };
  });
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

  return bookings()
    .find({ customerId })
    .sort({ createdAt: -1 })
    .limit(LIST_LIMIT)
    .toArray();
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

  if (isAdmin || isOwningManager) {
    const [enriched] = await attachCustomerContacts([booking]);
    return enriched ?? booking;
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
  await Promise.allSettled([
    createNotification({
      userId: updated.managerId,
      type: 'booking_cancelled',
      message: `The customer cancelled the booking for ${packageName}.`,
    }),
    createNotification({
      userId: updated.customerId,
      type: 'booking_cancelled',
      message: `Your booking for ${packageName} has been cancelled.`,
    }),
  ]).then((results) => {
    for (const result of results) {
      if (result.status === 'rejected') {
        console.error('Failed to create cancellation notification:', result.reason);
      }
    }
  });

  return updated;
}

export async function listManagerBookings(
  managerId: string,
): Promise<BookingWithId[]> {
  await ensureBookingIndexes();

  const managerBookings = await bookings()
    .find({ managerId })
    .sort({ createdAt: -1 })
    .limit(LIST_LIMIT)
    .toArray();

  return attachCustomerContacts(managerBookings);
}

export async function listManagerEvents(
  managerId: string,
): Promise<BookingWithId[]> {
  await ensureBookingIndexes();

  const events = await bookings()
    .find({ managerId, status: { $in: EVENT_STATUSES } })
    .sort({ eventDate: 1 })
    .limit(LIST_LIMIT)
    .toArray();

  return attachCustomerContacts(events);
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
    try {
      await createNotification(notification);
    } catch (error) {
      // The booking transition is already committed. Notification failure
      // should not turn a successful state change into an API error.
      console.error('Failed to create booking transition notification:', error);
    }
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
