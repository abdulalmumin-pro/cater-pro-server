import { randomUUID } from 'node:crypto';
import { ObjectId, type Collection, type WithId } from 'mongodb';
import { getDb } from '../../config/db';
import { env } from '../../config/env';
import type { AuthUser } from '../../types/express';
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
  gatewayUrl?: string;
  gatewayResponse: Record<string, unknown> | null;
  createdAt: Date;
  updatedAt?: Date;
}

export type PaymentWithId = WithId<Payment>;

export interface GatewayVerificationResult {
  status: PaymentStatus;
  gatewayResponse: Record<string, unknown> | null;
}

interface SslcommerzConfig {
  storeId: string;
  storePassword: string;
  sandbox: boolean;
}

const PAYMENTS_COLLECTION = 'payments';
const BOOKINGS_COLLECTION = 'bookings';
const GATEWAY_TIMEOUT_MS = 20_000;
const PAID_BOOKING_STATUSES: PaymentStatus[] = ['Paid'];
const PAYMENT_LIST_LIMIT = 200;
const ADMIN_TRANSACTION_LIMIT = 1000;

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
    ]).catch((error: unknown) => {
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

function getSslcommerzConfig(): SslcommerzConfig {
  if (!env.sslcommerzStoreId || !env.sslcommerzStorePassword) {
    throw new ApiError(
      503,
      'Online payment is not configured yet. Add SSLCOMMERZ_STORE_ID and SSLCOMMERZ_STORE_PASSWORD to the server environment.',
    );
  }

  return {
    storeId: env.sslcommerzStoreId,
    storePassword: env.sslcommerzStorePassword,
    sandbox: env.sslcommerzSandbox,
  };
}

function gatewayBaseUrl(config: SslcommerzConfig): string {
  return config.sandbox
    ? 'https://sandbox.sslcommerz.com'
    : 'https://securepay.sslcommerz.com';
}

function pickString(
  record: Record<string, unknown> | null | undefined,
  keys: string[],
): string | undefined {
  if (!record) return undefined;

  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }
    if (typeof value === 'number' && Number.isFinite(value)) {
      return String(value);
    }
  }

  return undefined;
}

function sanitizeGatewayPayload(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }

  const source = value as Record<string, unknown>;
  const safeKeys = [
    'status',
    'tran_id',
    'val_id',
    'amount',
    'currency',
    'bank_tran_id',
    'card_type',
    'card_brand',
    'card_issuer',
    'card_issuer_country',
    'payment_option',
    'risk_level',
    'risk_title',
    'APIConnect',
    'failedreason',
    'error',
  ];
  const result: Record<string, unknown> = {};

  for (const key of safeKeys) {
    const field = source[key];
    if (
      typeof field === 'string' ||
      typeof field === 'number' ||
      typeof field === 'boolean'
    ) {
      result[key] = field;
    }
  }

  return Object.keys(result).length > 0 ? result : null;
}

async function fetchGatewayJson(
  url: string,
  init?: RequestInit,
): Promise<{ ok: boolean; status: number; payload: Record<string, unknown> | null }> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), GATEWAY_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      ...init,
      cache: 'no-store',
      signal: controller.signal,
    });
    const raw = await response.text();
    let payload: Record<string, unknown> | null = null;

    try {
      const parsed: unknown = JSON.parse(raw);
      payload =
        parsed && typeof parsed === 'object' && !Array.isArray(parsed)
          ? (parsed as Record<string, unknown>)
          : null;
    } catch {
      payload = null;
    }

    return { ok: response.ok, status: response.status, payload };
  } catch {
    throw new ApiError(
      502,
      'Unable to reach the payment gateway right now. Please try again in a moment.',
    );
  } finally {
    clearTimeout(timeout);
  }
}

export async function assertPayable(booking: BookingWithId): Promise<void> {
  if (!Number.isFinite(booking.totalAmount) || booking.totalAmount <= 0) {
    throw new ApiError(
      409,
      'This booking has an invalid total amount and cannot be paid online.',
    );
  }

  if (booking.status !== 'Completed') {
    throw new ApiError(
      400,
      'Full payment can only be made after the event has been marked Completed.',
    );
  }

  if (booking.paymentStatus === 'Paid') {
    throw new ApiError(409, 'This booking has already been paid in full.');
  }

  if (booking.paymentStatus === 'Refunded') {
    throw new ApiError(
      409,
      'This booking payment was refunded and cannot be paid again here.',
    );
  }

  const existingPaid = await payments().findOne({
    bookingId: booking._id,
    status: { $in: PAID_BOOKING_STATUSES },
  });

  if (existingPaid) {
    throw new ApiError(409, 'This booking already has a successful payment.');
  }
}

function extractGatewayRecord(
  payload: Record<string, unknown> | null,
): Record<string, unknown> | null {
  if (!payload) return null;

  for (const key of ['element', 'elements', 'data']) {
    const candidate = payload[key];
    if (Array.isArray(candidate) && candidate.length > 0) {
      const first = candidate[0];
      if (first && typeof first === 'object' && !Array.isArray(first)) {
        return first as Record<string, unknown>;
      }
    }
    if (
      candidate &&
      typeof candidate === 'object' &&
      !Array.isArray(candidate)
    ) {
      return candidate as Record<string, unknown>;
    }
  }

  return payload;
}

function mapGatewayStatus(rawStatus: string | undefined): PaymentStatus {
  const normalized = (rawStatus ?? '').trim().toUpperCase();

  if (normalized === 'VALID' || normalized === 'VALIDATED' || normalized === 'PAID') {
    return 'Paid';
  }

  if (
    [
      'FAILED',
      'FAIL',
      'CANCELLED',
      'CANCELED',
      'UNATTEMPTED',
      'EXPIRED',
      'INVALID',
      'INVALID_TRANSACTION',
      'NO_TRANSACTION_FOUND',
      'DECLINED',
    ].includes(normalized)
  ) {
    return 'Failed';
  }

  return 'Pending';
}

export async function verifyWithGateway(
  payment: PaymentWithId,
  payload: VerifyPaymentInput,
): Promise<GatewayVerificationResult> {
  const config = getSslcommerzConfig();
  const baseUrl = gatewayBaseUrl(config);
  const valId =
    pickString(payload as Record<string, unknown>, [
      'val_id',
      'valId',
      'validation_id',
      'validationId',
    ]) ?? '';

  let url: string;
  if (valId) {
    const params = new URLSearchParams({
      val_id: valId,
      store_id: config.storeId,
      store_passwd: config.storePassword,
      format: 'json',
      v: '1',
    });
    url = `${baseUrl}/validator/api/validationserverAPI.php?${params.toString()}`;
  } else {
    const params = new URLSearchParams({
      tran_id: payment.transactionId,
      store_id: config.storeId,
      store_passwd: config.storePassword,
      format: 'json',
    });
    url = `${baseUrl}/validator/api/merchantTransIDvalidationAPI.php?${params.toString()}`;
  }

  const response = await fetchGatewayJson(url, { method: 'GET' });

  if (!response.ok) {
    throw new ApiError(
      502,
      'The payment gateway could not validate this transaction right now. Please try again.',
    );
  }

  if (!response.payload) {
    throw new ApiError(
      502,
      'The payment gateway returned an unreadable verification response. Please try again.',
    );
  }

  const apiConnect = pickString(response.payload, ['APIConnect'])?.toUpperCase();
  if (apiConnect && apiConnect !== 'DONE') {
    throw new ApiError(
      502,
      'The payment gateway could not validate this transaction right now. Please try again.',
    );
  }

  const record = extractGatewayRecord(response.payload);

  if (!record) {
    return {
      status: 'Failed',
      gatewayResponse: sanitizeGatewayPayload(response.payload),
    };
  }

  const gatewayResponse = sanitizeGatewayPayload(record);
  const gatewayStatus = pickString(record, ['status']);
  const gatewayTranId = pickString(record, ['tran_id', 'transaction_id']);
  const mappedStatus = mapGatewayStatus(gatewayStatus);

  if (mappedStatus === 'Failed') {
    return { status: 'Failed', gatewayResponse };
  }

  if (mappedStatus !== 'Paid') {
    return { status: 'Pending', gatewayResponse };
  }

  if (!gatewayTranId || gatewayTranId !== payment.transactionId) {
    return {
      status: 'Failed',
      gatewayResponse: {
        ...gatewayResponse,
        verificationError: 'Transaction id mismatch',
      },
    };
  }

  const gatewayAmountRaw = pickString(record, ['amount']);
  const gatewayAmount = gatewayAmountRaw ? Number(gatewayAmountRaw) : Number.NaN;

  if (
    !Number.isFinite(gatewayAmount) ||
    Math.abs(gatewayAmount - payment.amount) > 0.01
  ) {
    return {
      status: 'Failed',
      gatewayResponse: {
        ...gatewayResponse,
        verificationError: 'Amount mismatch',
      },
    };
  }

  const gatewayCurrency = pickString(record, ['currency'])?.toUpperCase();
  if (!gatewayCurrency || gatewayCurrency !== 'BDT') {
    return {
      status: 'Failed',
      gatewayResponse: {
        ...gatewayResponse,
        verificationError: 'Currency mismatch',
      },
    };
  }

  return { status: 'Paid', gatewayResponse };
}

export async function markBookingPaid(
  bookingId: string,
  paymentId: string,
): Promise<void> {
  const bookingObjectId = toObjectId(bookingId, 'booking');
  const paymentObjectId = toObjectId(paymentId, 'payment');
  const [booking, payment] = await Promise.all([
    bookings().findOne({ _id: bookingObjectId }),
    payments().findOne({ _id: paymentObjectId }),
  ]);

  if (!booking) {
    throw new ApiError(404, 'Booking not found');
  }

  if (!payment) {
    throw new ApiError(404, 'Payment not found');
  }

  if (booking.paymentStatus === 'Paid') {
    return;
  }

  if (booking.status !== 'Completed') {
    throw new ApiError(
      409,
      'Booking is no longer completed and cannot be marked as paid.',
    );
  }

  const now = new Date();
  const result = await bookings().updateOne(
    {
      _id: bookingObjectId,
      status: 'Completed',
      paymentStatus: { $ne: 'Paid' },
    },
    {
      $set: {
        paymentStatus: 'Paid',
        updatedAt: now,
      },
      $push: {
        paymentHistory: {
          _id: payment._id,
          amount: payment.amount,
          method: payment.method,
          status: 'Paid',
          transactionId: payment.transactionId,
          paidAt: now,
        },
      },
    },
  );

  if (result.matchedCount === 0) {
    const latest = await bookings().findOne({ _id: bookingObjectId });
    if (latest?.paymentStatus !== 'Paid') {
      throw new ApiError(409, 'Booking could not be marked as paid. Please retry.');
    }
  }
}

export async function initiatePayment(
  customer: AuthUser,
  input: InitiatePaymentInput,
  callbackBaseUrl?: string,
): Promise<PaymentWithId> {
  await ensurePaymentIndexes();

  const bookingId = toObjectId(input.bookingId, 'booking');
  const booking = await bookings().findOne({ _id: bookingId });

  if (!booking) {
    throw new ApiError(404, 'Booking not found');
  }

  if (booking.customerId !== customer.id) {
    throw new ApiError(403, 'You do not have access to this booking');
  }

  await assertPayable(booking);

  const config = getSslcommerzConfig();
  const baseUrl = gatewayBaseUrl(config);
  const callbackBase = (callbackBaseUrl || env.serverUrl).replace(/\/+$/, '');

  if (!callbackBase) {
    throw new ApiError(
      503,
      'Online payment callbacks are not configured yet. Add SERVER_URL to the server environment.',
    );
  }

  const lockNow = new Date();
  const lockUntil = new Date(lockNow.getTime() + 30_000);
  const lockedBooking = await bookings().findOneAndUpdate(
    {
      _id: booking._id,
      status: 'Completed',
      paymentStatus: { $ne: 'Paid' },
      $or: [
        { paymentLockUntil: { $exists: false } },
        { paymentLockUntil: { $lt: lockNow } },
      ],
    },
    { $set: { paymentLockUntil: lockUntil } },
    { returnDocument: 'after' },
  );

  if (!lockedBooking) {
    const latest = await bookings().findOne({ _id: booking._id });
    if (!latest) {
      throw new ApiError(404, 'Booking not found');
    }
    if (latest.customerId !== customer.id) {
      throw new ApiError(403, 'You do not have access to this booking');
    }
    await assertPayable(latest);
    throw new ApiError(
      409,
      'Another payment attempt is already being started for this booking. Please try again in a moment.',
    );
  }

  try {
    const now = new Date();
    const packageName = booking.packageSnapshot?.name?.trim() || 'CaterPro package';
    const bookingIdValue = booking._id.toString();
    const successUrl = `${callbackBase}/api/payments/callback/success`;
    const failUrl = `${callbackBase}/api/payments/callback/fail`;
    const cancelUrl = `${callbackBase}/api/payments/callback/cancel`;
    const ipnUrl = `${callbackBase}/api/payments/callback/ipn`;

    for (let attempt = 0; attempt < 2; attempt += 1) {
      const transactionId = generateTransactionId();

      const sessionBody = new URLSearchParams({
        store_id: config.storeId,
        store_passwd: config.storePassword,
        total_amount: booking.totalAmount.toFixed(2),
        currency: 'BDT',
        tran_id: transactionId,
        success_url: successUrl,
        fail_url: failUrl,
        cancel_url: cancelUrl,
        ipn_url: ipnUrl,
        cus_name: customer.email ? customer.email.split('@')[0] : 'CaterPro Customer',
        cus_email: customer.email || `${customer.id}@customer.caterpro.local`,
        cus_phone: '01700000000',
        cus_add1: (booking.location || 'Dhaka').slice(0, 80),
        cus_city: 'Dhaka',
        cus_country: 'Bangladesh',
        shipping_method: 'NO',
        product_name: packageName.slice(0, 100),
        product_category: 'Catering',
        product_profile: 'general',
        value_a: bookingIdValue,
        value_b: customer.id,
      });

      const sessionResponse = await fetchGatewayJson(
        `${baseUrl}/gwprocess/v4/api.php`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: sessionBody.toString(),
        },
      );

      const gatewayUrl =
        pickString(sessionResponse.payload, ['GatewayPageURL', 'gatewayUrl']) ?? '';
      const sessionStatus =
        pickString(sessionResponse.payload, ['status'])?.toUpperCase() ?? '';

      if (!sessionResponse.ok || sessionStatus !== 'SUCCESS' || !gatewayUrl) {
        const reason =
          pickString(sessionResponse.payload, ['failedreason', 'error']) ||
          'The payment gateway rejected the session request.';
        throw new ApiError(502, `Could not start the payment: ${reason}`);
      }

      const payment: Payment = {
        bookingId: booking._id,
        customerId: booking.customerId,
        managerId: booking.managerId,
        amount: booking.totalAmount,
        method: input.method,
        transactionId,
        status: 'Pending',
        gatewayUrl,
        gatewayResponse: {
          status: 'SUCCESS',
          sessionkey: pickString(sessionResponse.payload, ['sessionkey']),
          GatewayPageURL: gatewayUrl,
        },
        createdAt: now,
        updatedAt: now,
      };

      try {
        const { insertedId } = await payments().insertOne(payment);

        await payments().updateMany(
          {
            bookingId: booking._id,
            status: 'Pending',
            _id: { $ne: insertedId },
          },
          {
            $set: {
              status: 'Failed',
              updatedAt: now,
              gatewayResponse: { status: 'SUPERSEDED' },
            },
          },
        );

        await bookings().updateOne(
          { _id: booking._id, status: 'Completed', paymentStatus: { $ne: 'Paid' } },
          { $set: { paymentStatus: 'Pending', updatedAt: now } },
        );

        return { ...payment, _id: insertedId };
      } catch (error) {
        if (!isDuplicateKeyError(error)) {
          throw error;
        }
      }
    }

    throw new ApiError(500, 'Could not generate a unique transaction id');
  } finally {
    await bookings()
      .updateOne({ _id: booking._id }, { $unset: { paymentLockUntil: '' } })
      .catch(() => undefined);
  }
}

async function verifyPendingPayment(
  payment: PaymentWithId,
  payload: VerifyPaymentInput,
): Promise<PaymentWithId> {
  if (payment.status !== 'Pending') {
    return payment;
  }

  const result = await verifyWithGateway(payment, payload);
  const now = new Date();

  let updated: PaymentWithId | null;

  try {
    updated = await payments().findOneAndUpdate(
      { _id: payment._id, status: 'Pending' },
      {
        $set: {
          status: result.status,
          gatewayResponse: result.gatewayResponse,
          updatedAt: now,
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
    const latest = await payments().findOne({ _id: payment._id });
    if (!latest) {
      throw new ApiError(404, 'Payment not found');
    }
    return latest;
  }

  if (result.status === 'Paid') {
    try {
      await markBookingPaid(payment.bookingId.toString(), payment._id.toString());
    } catch (error) {
      await payments()
        .updateOne(
          { _id: payment._id, status: 'Paid' },
          { $set: { status: 'Pending', updatedAt: new Date() } },
        )
        .catch(() => undefined);
      throw error;
    }

    try {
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
    } catch (error) {
      // Payment and booking are already committed as Paid. Do not fail the
      // verification response because a notification insert failed.
      console.error('Failed to create payment success notification:', error);
    }
  } else if (result.status === 'Failed') {
    await bookings()
      .updateOne(
        {
          _id: payment.bookingId,
          status: 'Completed',
          paymentStatus: { $ne: 'Paid' },
        },
        { $set: { paymentStatus: 'Failed', updatedAt: now } },
      )
      .catch(() => undefined);
  }

  return updated;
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

  return verifyPendingPayment(payment, payload);
}

export async function verifyPaymentByTransactionId(
  transactionId: string,
  payload: VerifyPaymentInput,
): Promise<PaymentWithId> {
  await ensurePaymentIndexes();

  const payment = await payments().findOne({ transactionId });

  if (!payment) {
    throw new ApiError(404, 'Payment not found');
  }

  return verifyPendingPayment(payment, payload);
}

export async function listCustomerPayments(
  customerId: string,
): Promise<PaymentWithId[]> {
  await ensurePaymentIndexes();

  return payments()
    .find({ customerId })
    .sort({ createdAt: -1 })
    .limit(PAYMENT_LIST_LIMIT)
    .toArray();
}

export async function listManagerPayments(
  managerId: string,
): Promise<PaymentWithId[]> {
  await ensurePaymentIndexes();

  return payments()
    .find({ managerId })
    .sort({ createdAt: -1 })
    .limit(PAYMENT_LIST_LIMIT)
    .toArray();
}

export async function listAllTransactions(): Promise<PaymentWithId[]> {
  await ensurePaymentIndexes();

  return payments()
    .find()
    .sort({ createdAt: -1 })
    .limit(ADMIN_TRANSACTION_LIMIT)
    .toArray();
}
