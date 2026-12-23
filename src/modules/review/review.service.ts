import {
  ObjectId,
  type Collection,
  type Document,
  type WithId,
} from 'mongodb';
import { getAuthDb, getDb } from '../../config/db';
import type { AuthUser } from '../../types/express';
import { ApiError } from '../../utils/ApiError';
import type { Booking, BookingWithId } from '../booking/booking.service';
import type { CreateReviewInput } from './review.schema';

export interface Review {
  bookingId: ObjectId;
  packageId: ObjectId;
  customerId: string;
  managerId: string;
  rating: number;
  comment: string;
  packageName: string;
  eventType: string;
  createdAt: Date;
}

export type ReviewWithId = WithId<Review>;

export type ReviewResponse = ReviewWithId & {
  id: string;
  customerName: string;
  authorName: string;
  userName: string;
  occasion: string;
};

const REVIEWS_COLLECTION = 'reviews';
const BOOKINGS_COLLECTION = 'bookings';
const USERS_COLLECTION = 'user';
const PACKAGE_REVIEWS_LIMIT = 100;

function reviews(): Collection<Review> {
  return getDb().collection<Review>(REVIEWS_COLLECTION);
}

function bookings(): Collection<Booking> {
  return getDb().collection<Booking>(BOOKINGS_COLLECTION);
}

function users(): Collection<Document> {
  return getAuthDb().collection<Document>(USERS_COLLECTION);
}

let indexesPromise: Promise<string[]> | null = null;

function ensureReviewIndexes(): Promise<string[]> {
  if (!indexesPromise) {
    indexesPromise = Promise.all([
      reviews().createIndex({ bookingId: 1 }, { unique: true }),
      reviews().createIndex({ packageId: 1, createdAt: -1 }),
      reviews().createIndex({ createdAt: -1 }),
    ]).catch((error) => {
      indexesPromise = null;
      throw error;
    });
  }

  return indexesPromise;
}

function toObjectId(value: unknown, label: string): ObjectId {
  if (value instanceof ObjectId) {
    return value;
  }

  if (typeof value === 'string' && ObjectId.isValid(value)) {
    return new ObjectId(value);
  }

  throw new ApiError(400, `Invalid ${label} id`);
}

function stringifyId(value: unknown): string | undefined {
  if (value instanceof ObjectId) return value.toHexString();
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed ? trimmed : undefined;
  }
  return undefined;
}

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: number }).code === 11000
  );
}

async function findBookingOrThrow(bookingId: string): Promise<BookingWithId> {
  const _id = toObjectId(bookingId, 'booking');
  const booking = await bookings().findOne({ _id });

  if (!booking) {
    throw new ApiError(404, 'Booking not found');
  }

  return booking;
}

async function loadCustomerNames(ids: string[]): Promise<Map<string, string>> {
  const result = new Map<string, string>();

  if (ids.length === 0) {
    return result;
  }

  const objectIds = ids
    .filter((id) => ObjectId.isValid(id))
    .map((id) => new ObjectId(id));
  const conditions: Document[] = [
    { id: { $in: ids } },
    { _id: { $in: ids } },
  ];

  if (objectIds.length > 0) {
    conditions.push({ _id: { $in: objectIds } });
  }

  const docs = await users().find({ $or: conditions }).toArray();

  for (const doc of docs) {
    const name = typeof doc.name === 'string' ? doc.name.trim() : '';

    if (!name) continue;

    const keys = new Set<string>();
    const docId = typeof doc.id === 'string' ? doc.id.trim() : '';
    const objectId = stringifyId(doc._id);

    if (docId) keys.add(docId);
    if (objectId) keys.add(objectId);

    for (const key of keys) {
      result.set(key, name);
    }
  }

  return result;
}

async function enrichReviews(
  docs: ReviewWithId[],
): Promise<ReviewResponse[]> {
  if (docs.length === 0) {
    return [];
  }

  const customerIds = Array.from(
    new Set(docs.map((doc) => doc.customerId).filter(Boolean)),
  );
  const customerNames = await loadCustomerNames(customerIds);

  return docs.map((doc) => {
    const customerName =
      customerNames.get(doc.customerId) ?? 'CaterPro customer';

    return {
      ...doc,
      id: doc._id.toString(),
      customerName,
      authorName: customerName,
      userName: customerName,
      occasion: doc.eventType,
    };
  });
}

export async function createReview(
  customer: AuthUser,
  input: CreateReviewInput,
): Promise<ReviewResponse> {
  await ensureReviewIndexes();

  const booking = await findBookingOrThrow(input.bookingId);
  const bookingCustomerId = String(booking.customerId ?? '');

  if (bookingCustomerId !== customer.id) {
    throw new ApiError(403, 'You can only review your own bookings');
  }

  if (booking.status !== 'Completed') {
    throw new ApiError(400, 'You can only review completed bookings');
  }

  const packageId = toObjectId(
    booking.packageId ?? booking.packageSnapshot?.packageId,
    'package',
  );

  const existing = await reviews().findOne({ bookingId: booking._id });

  if (existing) {
    throw new ApiError(409, 'You have already reviewed this booking');
  }

  const review: Review = {
    bookingId: booking._id,
    packageId,
    customerId: customer.id,
    managerId: String(
      booking.managerId ?? booking.packageSnapshot?.managerId ?? '',
    ),
    rating: input.rating,
    comment: input.comment,
    packageName: booking.packageSnapshot?.name ?? '',
    eventType: booking.eventType ?? '',
    createdAt: new Date(),
  };

  try {
    const { insertedId } = await reviews().insertOne(review);
    const created: ReviewWithId = { ...review, _id: insertedId };
    const [response] = await enrichReviews([created]);

    return (
      response ?? {
        ...created,
        id: insertedId.toString(),
        customerName: 'CaterPro customer',
        authorName: 'CaterPro customer',
        userName: 'CaterPro customer',
        occasion: created.eventType,
      }
    );
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw new ApiError(409, 'You have already reviewed this booking');
    }

    throw error;
  }
}

export async function listLatestReviews(
  packageId?: string,
): Promise<ReviewResponse[]> {
  await ensureReviewIndexes();

  const filter: { packageId?: ObjectId } = {};

  if (packageId) {
    filter.packageId = toObjectId(packageId, 'package');
  }

  const docs = await reviews()
    .find(filter)
    .sort({ createdAt: -1 })
    .limit(10)
    .toArray();

  return enrichReviews(docs);
}

export async function listPackageReviews(
  packageId: string,
): Promise<ReviewResponse[]> {
  await ensureReviewIndexes();

  const packageObjectId = toObjectId(packageId, 'package');
  const docs = await reviews()
    .find({ packageId: packageObjectId })
    .sort({ createdAt: -1 })
    .limit(PACKAGE_REVIEWS_LIMIT)
    .toArray();

  return enrichReviews(docs);
}
