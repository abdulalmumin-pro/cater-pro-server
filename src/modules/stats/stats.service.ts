import {
  ObjectId,
  type Document,
  type Filter,
} from 'mongodb';
import { getAuthDb, getDb } from '../../config/db';
import type { Booking } from '../booking/booking.service';
import {
  BOOKING_STATUSES,
  type BookingStatus,
  type PaymentStatus,
} from '../booking/booking.state';
import type { Package } from '../package/package.service';
import type { Payment } from '../payment/payment.service';

const BOOKINGS_COLLECTION = 'bookings';
const PACKAGES_COLLECTION = 'packages';
const PAYMENTS_COLLECTION = 'payments';
const MANAGERS_COLLECTION = 'managers';
const USERS_COLLECTION = 'user';

const MONTHS_BACK = 12;
const TOP_PACKAGES_LIMIT = 5;
const AWAITING_PAYMENT_STATUSES: PaymentStatus[] = [
  'Unpaid',
  'Pending',
  'Failed',
];

export interface MonthlyRevenuePoint {
  month: string;
  revenue: number;
}

export interface BookingStatusCount {
  status: BookingStatus;
  count: number;
}

export interface PopularPackage {
  packageId: string;
  name: string;
  bookings: number;
  revenue: number;
}

export interface AwaitingPaymentBooking {
  _id: ObjectId;
  customerId: string;
  managerId: string;
  packageName: string;
  eventType: string;
  eventDate: Date;
  guestCount: number;
  totalAmount: number;
  status: BookingStatus;
  paymentStatus: PaymentStatus;
  createdAt: Date;
}

export interface AwaitingPaymentSummary {
  count: number;
  totalAmount: number;
  bookings: AwaitingPaymentBooking[];
}

export interface AdminStats {
  totalCustomers: number;
  totalManagers: number;
  totalPackages: number;
  totalBookings: number;
  completedEvents: number;
  totalRevenue: number;
  bookingStatusDistribution: BookingStatusCount[];
  monthlyRevenue: MonthlyRevenuePoint[];
  topPackages: PopularPackage[];
  awaitingPayment: AwaitingPaymentSummary;
}

export interface ManagerStats {
  totalPackages: number;
  totalBookings: number;
  totalRequests: number;
  confirmedBookings: number;
  completedBookings: number;
  totalRevenue: number;
  successfulTransactions: number;
  bookingStatusDistribution: BookingStatusCount[];
  monthlyRevenue: MonthlyRevenuePoint[];
  topPackages: PopularPackage[];
  awaitingPayment: AwaitingPaymentSummary;
}

export interface CustomerStats {
  totalBookings: number;
  pendingBookings: number;
  confirmedBookings: number;
  completedBookings: number;
  totalPaid: number;
}

interface BookingTotals {
  totalBookings: number;
  pendingBookings: number;
  confirmedBookings: number;
  completedBookings: number;
}

interface BookingFacets {
  totals: BookingTotals[];
  statusDistribution: Array<{ _id: BookingStatus; count: number }>;
  awaitingPayment?: AwaitingPaymentBooking[];
  awaitingPaymentSummary?: Array<{ count: number; totalAmount: number }>;
  topPackages?: PopularPackage[];
}

interface PaymentFacets {
  totals: Array<{ totalRevenue: number; successfulTransactions: number }>;
  monthly: Array<{ _id: string; revenue: number }>;
}

interface PaymentStats {
  totalRevenue: number;
  successfulTransactions: number;
  monthlyRevenue: MonthlyRevenuePoint[];
}

interface BookingAggregationOptions {
  includeAwaitingPayment?: boolean;
  includeTopPackages?: boolean;
}

function getMonthRange(): { start: Date; months: string[] } {
  const now = new Date();
  const start = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (MONTHS_BACK - 1), 1),
  );
  const months: string[] = [];

  for (let offset = 0; offset < MONTHS_BACK; offset += 1) {
    const date = new Date(
      Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + offset, 1),
    );
    months.push(
      `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`,
    );
  }

  return { start, months };
}

function toStatusDistribution(
  rows: Array<{ _id: BookingStatus; count: number }>,
): BookingStatusCount[] {
  const counts = new Map(rows.map((row) => [row._id, row.count]));

  return BOOKING_STATUSES.map((status) => ({
    status,
    count: counts.get(status) ?? 0,
  }));
}

async function aggregateBookings(
  filter: Filter<Booking>,
  options: BookingAggregationOptions = {},
): Promise<BookingFacets> {
  const facet: Document = {
    totals: [
      {
        $group: {
          _id: null,
          totalBookings: { $sum: 1 },
          pendingBookings: {
            $sum: { $cond: [{ $eq: ['$status', 'Pending'] }, 1, 0] },
          },
          confirmedBookings: {
            $sum: { $cond: [{ $eq: ['$status', 'Confirmed'] }, 1, 0] },
          },
          completedBookings: {
            $sum: { $cond: [{ $eq: ['$status', 'Completed'] }, 1, 0] },
          },
        },
      },
    ],
    statusDistribution: [
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ],
  };

  if (options.includeAwaitingPayment) {
    const awaitingMatch = {
      status: 'Completed',
      paymentStatus: { $in: AWAITING_PAYMENT_STATUSES },
    };

    facet.awaitingPaymentSummary = [
      { $match: awaitingMatch },
      {
        $group: {
          _id: null,
          count: { $sum: 1 },
          totalAmount: { $sum: '$totalAmount' },
        },
      },
    ];
    facet.awaitingPayment = [
      { $match: awaitingMatch },
      { $sort: { eventDate: 1, createdAt: 1 } },
      {
        $project: {
          _id: 1,
          customerId: 1,
          managerId: 1,
          packageName: '$packageSnapshot.name',
          eventType: 1,
          eventDate: 1,
          guestCount: 1,
          totalAmount: 1,
          status: 1,
          paymentStatus: 1,
          createdAt: 1,
        },
      },
    ];
  }

  if (options.includeTopPackages) {
    facet.topPackages = [
      {
        $match: {
          status: { $nin: ['Rejected', 'Cancelled'] },
          'packageSnapshot.packageId': { $ne: null },
        },
      },
      {
        $lookup: {
          from: PAYMENTS_COLLECTION,
          let: { bookingId: '$_id' },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    { $eq: ['$bookingId', '$$bookingId'] },
                    { $eq: ['$status', 'Paid'] },
                  ],
                },
              },
            },
            { $project: { _id: 0, amount: 1 } },
          ],
          as: 'paidPayments',
        },
      },
      {
        $group: {
          _id: '$packageSnapshot.packageId',
          name: { $first: '$packageSnapshot.name' },
          bookings: { $sum: 1 },
          revenue: { $sum: { $sum: '$paidPayments.amount' } },
        },
      },
      { $sort: { bookings: -1, revenue: -1, name: 1 } },
      { $limit: TOP_PACKAGES_LIMIT },
      {
        $project: {
          _id: 0,
          packageId: { $toString: '$_id' },
          name: 1,
          bookings: 1,
          revenue: 1,
        },
      },
    ];
  }

  const [result] = await getDb()
    .collection<Booking>(BOOKINGS_COLLECTION)
    .aggregate<BookingFacets>([{ $match: filter }, { $facet: facet }])
    .toArray();

  return {
    totals: result?.totals ?? [],
    statusDistribution: result?.statusDistribution ?? [],
    awaitingPayment: result?.awaitingPayment ?? [],
    awaitingPaymentSummary: result?.awaitingPaymentSummary ?? [],
    topPackages: result?.topPackages ?? [],
  };
}

async function aggregatePayments(
  match: Filter<Payment>,
): Promise<PaymentStats> {
  const { start, months } = getMonthRange();
  const paidMatch: Filter<Payment> = { ...match, status: 'Paid' };

  const [result] = await getDb()
    .collection<Payment>(PAYMENTS_COLLECTION)
    .aggregate<PaymentFacets>([
      { $match: paidMatch },
      {
        $facet: {
          totals: [
            {
              $group: {
                _id: null,
                totalRevenue: { $sum: '$amount' },
                successfulTransactions: { $sum: 1 },
              },
            },
          ],
          monthly: [
            { $match: { createdAt: { $gte: start } } },
            {
              $group: {
                _id: {
                  $dateToString: { format: '%Y-%m', date: '$createdAt' },
                },
                revenue: { $sum: '$amount' },
              },
            },
          ],
        },
      },
    ])
    .toArray();

  const totals = result?.totals[0];
  const byMonth = new Map(
    (result?.monthly ?? []).map((row) => [row._id, row.revenue]),
  );

  return {
    totalRevenue: totals?.totalRevenue ?? 0,
    successfulTransactions: totals?.successfulTransactions ?? 0,
    monthlyRevenue: months.map((month) => ({
      month,
      revenue: byMonth.get(month) ?? 0,
    })),
  };
}

async function countCustomers(): Promise<number> {
  const [result] = await getAuthDb()
    .collection(USERS_COLLECTION)
    .aggregate<{ total: number }>([
      { $match: { $or: [{ role: 'customer' }, { role: null }] } },
      { $count: 'total' },
    ])
    .toArray();

  return result?.total ?? 0;
}

async function countManagers(): Promise<number> {
  // Auth users live in the BetterAuth database while manager profiles live in
  // the application database, so aggregate both and dedupe by email/id.
  const keyProjection = {
    $project: {
      _id: 0,
      key: {
        $toLower: { $ifNull: ['$email', { $toString: '$_id' }] },
      },
    },
  };

  const [profileRows, authRows] = await Promise.all([
    getDb()
      .collection(MANAGERS_COLLECTION)
      .aggregate<{ _id: string }>([keyProjection, { $group: { _id: '$key' } }])
      .toArray(),
    getAuthDb()
      .collection(USERS_COLLECTION)
      .aggregate<{ _id: string }>([
        { $match: { role: 'manager' } },
        keyProjection,
        { $group: { _id: '$key' } },
      ])
      .toArray(),
  ]);

  const keys = new Set<string>();
  for (const row of profileRows) {
    if (typeof row._id === 'string' && row._id) keys.add(row._id);
  }
  for (const row of authRows) {
    if (typeof row._id === 'string' && row._id) keys.add(row._id);
  }

  return keys.size;
}

async function countPackages(filter: Filter<Package>): Promise<number> {
  const [result] = await getDb()
    .collection<Package>(PACKAGES_COLLECTION)
    .aggregate<{ total: number }>([{ $match: filter }, { $count: 'total' }])
    .toArray();

  return result?.total ?? 0;
}

async function getCustomerPaidTotal(customerId: string): Promise<number> {
  const [result] = await getDb()
    .collection<Payment>(PAYMENTS_COLLECTION)
    .aggregate<{ total: number }>([
      { $match: { customerId, status: 'Paid' } },
      { $group: { _id: null, total: { $sum: '$amount' } } },
    ])
    .toArray();

  return result?.total ?? 0;
}

export async function getAdminStats(): Promise<AdminStats> {
  const [bookings, payments, totalCustomers, totalManagers, totalPackages] =
    await Promise.all([
      aggregateBookings(
        {},
        { includeAwaitingPayment: true, includeTopPackages: true },
      ),
      aggregatePayments({}),
      countCustomers(),
      countManagers(),
      countPackages({ isDeleted: { $ne: true } }),
    ]);

  const totals = bookings.totals[0];
  const awaitingSummary = bookings.awaitingPaymentSummary?.[0];

  return {
    totalCustomers,
    totalManagers,
    totalPackages,
    totalBookings: totals?.totalBookings ?? 0,
    completedEvents: totals?.completedBookings ?? 0,
    totalRevenue: payments.totalRevenue,
    bookingStatusDistribution: toStatusDistribution(
      bookings.statusDistribution,
    ),
    monthlyRevenue: payments.monthlyRevenue,
    topPackages: bookings.topPackages ?? [],
    awaitingPayment: {
      count: awaitingSummary?.count ?? 0,
      totalAmount: awaitingSummary?.totalAmount ?? 0,
      bookings: bookings.awaitingPayment ?? [],
    },
  };
}

export async function getManagerStats(managerId: string): Promise<ManagerStats> {
  const [bookings, payments, totalPackages] = await Promise.all([
    aggregateBookings(
      { managerId },
      { includeAwaitingPayment: true, includeTopPackages: true },
    ),
    aggregatePayments({ managerId }),
    countPackages({ managerId, isDeleted: { $ne: true } }),
  ]);

  const totals = bookings.totals[0];
  const awaitingSummary = bookings.awaitingPaymentSummary?.[0];

  return {
    totalPackages,
    totalBookings: totals?.totalBookings ?? 0,
    totalRequests: totals?.pendingBookings ?? 0,
    confirmedBookings: totals?.confirmedBookings ?? 0,
    completedBookings: totals?.completedBookings ?? 0,
    totalRevenue: payments.totalRevenue,
    successfulTransactions: payments.successfulTransactions,
    bookingStatusDistribution: toStatusDistribution(
      bookings.statusDistribution,
    ),
    monthlyRevenue: payments.monthlyRevenue,
    topPackages: bookings.topPackages ?? [],
    awaitingPayment: {
      count: awaitingSummary?.count ?? 0,
      totalAmount: awaitingSummary?.totalAmount ?? 0,
      bookings: bookings.awaitingPayment ?? [],
    },
  };
}

export async function getCustomerStats(
  customerId: string,
): Promise<CustomerStats> {
  const [bookings, totalPaid] = await Promise.all([
    aggregateBookings({ customerId }),
    getCustomerPaidTotal(customerId),
  ]);

  const totals = bookings.totals[0];

  return {
    totalBookings: totals?.totalBookings ?? 0,
    pendingBookings: totals?.pendingBookings ?? 0,
    confirmedBookings: totals?.confirmedBookings ?? 0,
    completedBookings: totals?.completedBookings ?? 0,
    totalPaid,
  };
}
