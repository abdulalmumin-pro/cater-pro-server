import { randomUUID } from 'node:crypto';
import { ObjectId, type Collection, type WithId } from 'mongodb';
import { getDb } from '../../config/db';
import { ApiError } from '../../utils/ApiError';
import type { Booking, BookingWithId } from '../booking/booking.service';
import { createNotification } from '../notification/notification.service';
import type {
  InitiatePaymentInput,
  PaymentStatus,
  VerifyPaymentInput,
} from './payment.schema';

export interface Payment {
  bookingId: ObjectId;
  customerId: string;
  managerId: string;
  amount: number;
  method: string;
  transactionId: string;
  status: PaymentStatus;
  gatewayResponse: Record<string, unknown> | null;
  createdAt: Date;
}

export type PaymentWithId = WithId<Payment>;

export interface GatewayVerificationResult {
  status: PaymentStatus;
  gatewayResponse: Record<string, unknown> | null;
}

const PAYMENTS_COLLECTION = 'payments';
const BOOKINGS_COLLECTION = 'bookings';

function payments(): Collection<Payment> {
  return getDb().collection<Payment>(PAYMENTS_COLLECTION);
}

function bookings(): Collection<Booking> {
  return getDb().collection<Booking>(BOOKINGS_COLLECTION);
}

let indexesPromise: Promise<string[]> | null = null;

function ensurePaymentIndexes(): Promise<string[]> {
  if (!indexesPromise) {
    indexesPromise = Promise.all([
      payments().createIndex({ transactionId: 1 }, { unique: true }),
      payments().createIndex({ customerId: 1, createdAt: -1 }),
      payments().createIndex({ managerId: 1, createdAt: -1 }),
      payments().createIndex({ bookingId: 1 }),
      payments().createIndex(
        { bookingId: 1 },
        {
          name: 'uniq_paid_booking',
          unique: true,
          partialFilterExpression: { status: 'Paid' },
        },
      ),
    ]);
  }

  return indexesPromise;
}

function toObjectId(value: string, label: string): ObjectId {
  if (!ObjectId.isValid(value)) {
    throw new ApiError(400, `Invalid ${label} id`);
  }

  return new ObjectId(value);
}

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: number }).code === 11000
  );
}

function generateTransactionId(): string {
  return `TXN-${Date.now()}-${randomUUID()}`;
}

export async function assertPayable(_booking: BookingWithId): Promise<void> {
  // TODO(manual): enforce payable rules (e.g. Completed status, paymentStatus, no prior successful payment).
}

export async function verifyWithGateway(
  payload: VerifyPaymentInput,
): Promise<GatewayVerificationResult> {
  // TODO(manual): verify the payload with the payment gateway and map its response.
  return {
    status: 'Pending',
    gatewayResponse: { ...payload },
  };
}

export async function markBookingPaid(
  _bookingId: string,
  _paymentId: string,
): Promise<void> {
  // TODO(manual): set booking.paymentStatus = 'Paid' after verified payment.
}

export async function initiatePayment(
  customerId: string,
  input: InitiatePaymentInput,
): Promise<PaymentWithId> {
  await ensurePaymentIndexes();

  const bookingId = toObjectId(input.bookingId, 'booking');
  const booking = await bookings().findOne({ _id: bookingId });

  if (!booking) {
    throw new ApiError(404, 'Booking not found');
  }

  if (booking.customerId !== customerId) {
    throw new ApiError(403, 'You do not have access to this booking');
  }

  await assertPayable(booking);

  const basePayment: Omit<Payment, 'transactionId'> = {
    bookingId: booking._id,
    customerId: booking.customerId,
    managerId: booking.managerId,
    amount: booking.totalAmount,
    method: input.method,
    status: 'Pending',
    gatewayResponse: null,
    createdAt: new Date(),
  };

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const payment: Payment = {
      ...basePayment,
      transactionId: generateTransactionId(),
    };

    try {
      const { insertedId } = await payments().insertOne(payment);
      return { ...payment, _id: insertedId };
    } catch (error) {
      if (!isDuplicateKeyError(error)) {
        throw error;
      }
    }
  }

  throw new ApiError(500, 'Could not generate a unique transaction id');
}

export async function verifyPayment(
  customerId: string,
  payload: VerifyPaymentInput,
): Promise<PaymentWithId> {
  await ensurePaymentIndexes();

  const payment = await payments().findOne({
    transactionId: payload.transactionId,
  });

  if (!payment) {
    throw new ApiError(404, 'Payment not found');
  }

  if (payment.customerId !== customerId) {
    throw new ApiError(403, 'You do not have access to this payment');
  }

  if (payment.status !== 'Pending') {
    return payment;
  }

  const result = await verifyWithGateway(payload);

  let updated: PaymentWithId | null;

  try {
    updated = await payments().findOneAndUpdate(
      { _id: payment._id, status: payment.status },
      {
        $set: {
          status: result.status,
          gatewayResponse: result.gatewayResponse,
        },
      },
      { returnDocument: 'after' },
    );
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw new ApiError(409, 'Booking already has a successful payment');
    }

    throw error;
  }

  if (!updated) {
    throw new ApiError(409, 'Payment status changed, please retry');
  }

  if (result.status === 'Paid') {
    await markBookingPaid(payment.bookingId.toString(), payment._id.toString());

    const booking = await bookings().findOne({ _id: payment.bookingId });
    const packageName = booking?.packageSnapshot?.name?.trim();

    if (payment.customerId) {
      await createNotification({
        userId: payment.customerId,
        type: 'payment_succeeded',
        message: packageName
          ? `Your payment of BDT ${payment.amount} for ${packageName} was successful.`
          : `Your payment of BDT ${payment.amount} was successful.`,
      });
    }
  }

  return updated;
}

export async function listCustomerPayments(
  customerId: string,
): Promise<PaymentWithId[]> {
  await ensurePaymentIndexes();

  return payments().find({ customerId }).sort({ createdAt: -1 }).toArray();
}

export async function listManagerPayments(
  managerId: string,
): Promise<PaymentWithId[]> {
  await ensurePaymentIndexes();

  return payments().find({ managerId }).sort({ createdAt: -1 }).toArray();
}

export async function listAllTransactions(): Promise<PaymentWithId[]> {
  await ensurePaymentIndexes();

  return payments().find().sort({ createdAt: -1 }).toArray();
}
