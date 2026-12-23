import {
  ObjectId,
  type Document,
  type Filter,
  type Sort,
} from 'mongodb';
import { getAuthDb, getDb } from '../../config/db';
import { ApiError } from '../../utils/ApiError';
import type { PackageWithId } from '../package/package.service';
import type { UpdatePackageInput } from '../package/package.schema';
import type {
  ListAdminBookingsQuery,
  ListAdminPackagesQuery,
  ListCustomersQuery,
  ListManagerBookingsQuery,
  ListManagerPackagesQuery,
  ListManagersQuery,
  AdminPackageVisibilityInput,
  AuthorizeManagerInput,
  UpdateCustomerRoleInput,
  UpdateManagerStatusInput,
} from './admin.schema';

const USERS_COLLECTION = 'user';
const MANAGERS_COLLECTION = 'managers';
const PACKAGES_COLLECTION = 'packages';
const CATEGORIES_COLLECTION = 'categories';
const BOOKINGS_COLLECTION = 'bookings';
const PAYMENTS_COLLECTION = 'payments';

type AnyRecord = Record<string, unknown>;
type DocFilter = Filter<any>;

function byId(id: unknown): DocFilter {
  return { _id: id } as DocFilter;
}

export interface PaginatedResult<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface AdminManager {
  id: string;
  userId?: string;
  profileId?: string;
  name: string;
  email: string;
  phone?: string;
  image?: string;
  businessName?: string;
  businessDescription?: string;
  address?: string;
  city?: string;
  area?: string;
  website?: string;
  role: 'manager';
  isActive: boolean;
  accountLinked: boolean;
  packageCount: number;
  activePackageCount: number;
  bookingCount: number;
  paidRevenue: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface AdminCustomer {
  id: string;
  name: string;
  email: string;
  phone?: string;
  image?: string;
  role: 'customer' | 'manager' | 'admin';
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
  bookingCount: number;
  paidTotal: number;
  lastBookingAt?: string;
}

export interface AdminPackage extends PackageWithId {
  managerName?: string;
  categoryName?: string;
  bookingCount: number;
  manager: AnyRecord | null;
  category: {
    _id: ObjectId;
    name: string;
    slug: string;
  } | null;
}

export type AdminBooking = AnyRecord;

export interface AuthorizeManagerResult {
  manager: AdminManager;
  created: boolean;
}

interface ManagerStatsMaps {
  packageStats: Map<string, { total: number; active: number }>;
  bookingStats: Map<string, { total: number }>;
  revenueStats: Map<string, number>;
}

interface ManagerView {
  id: string;
  name?: string;
  businessName?: string;
  manager: AnyRecord;
}

interface UserSummary {
  id: string;
  name?: string;
  email?: string;
  phone?: string;
  image?: string;
  role: string;
  isActive: boolean;
}

function db() {
  return getDb();
}

function users() {
  return getAuthDb().collection<Document>(USERS_COLLECTION);
}

function managers() {
  return db().collection<Document>(MANAGERS_COLLECTION);
}

function packages() {
  return db().collection<Document>(PACKAGES_COLLECTION);
}

function categories() {
  return db().collection<Document>(CATEGORIES_COLLECTION);
}

function bookings() {
  return db().collection<Document>(BOOKINGS_COLLECTION);
}

function payments() {
  return db().collection<Document>(PAYMENTS_COLLECTION);
}

function asRecord(value: unknown): AnyRecord | null {
  return value !== null && typeof value === 'object'
    ? (value as AnyRecord)
    : null;
}

function readString(doc: unknown, key: string): string | undefined {
  const record = asRecord(doc);
  const value = record?.[key];
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}

function readNumber(doc: unknown, key: string): number | undefined {
  const record = asRecord(doc);
  const value = record?.[key];
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

function stringifyId(value: unknown): string | undefined {
  if (value instanceof ObjectId) return value.toHexString();
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed ? trimmed : undefined;
  }
  if (typeof value === 'number') return String(value);
  return undefined;
}

function toIsoDate(value: unknown): string | undefined {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? undefined : value.toISOString();
  }
  if (typeof value === 'string' || typeof value === 'number') {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
  }
  return undefined;
}

function uniqueStrings(values: Array<string | undefined | null>): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const value of values) {
    if (!value || seen.has(value)) continue;
    seen.add(value);
    result.push(value);
  }
  return result;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function containsRegex(value: string): { $regex: string; $options: string } {
  return { $regex: escapeRegExp(value), $options: 'i' };
}

function exactCaseInsensitiveRegex(value: string): {
  $regex: string;
  $options: string;
} {
  return { $regex: `^${escapeRegExp(value)}$`, $options: 'i' };
}

function toPaginated<T>(
  data: T[],
  total: number,
  page: number,
  limit: number,
): PaginatedResult<T> {
  return {
    data,
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
  };
}

function toObjectId(id: string, label: string): ObjectId {
  if (!ObjectId.isValid(id)) {
    throw new ApiError(400, `Invalid ${label} id`);
  }
  return new ObjectId(id);
}

function userLookupFilter(id: string): DocFilter {
  const conditions: DocFilter[] = [{ _id: id }, { id }];
  if (ObjectId.isValid(id)) {
    conditions.push({ _id: new ObjectId(id) });
  }
  return { $or: conditions };
}

function profileIdConditions(keys: string[]): DocFilter[] {
  const conditions: DocFilter[] = [];
  for (const key of keys) {
    conditions.push({ _id: key }, { id: key }, { userId: key });
    if (ObjectId.isValid(key)) {
      const objectId = new ObjectId(key);
      conditions.push({ _id: objectId }, { userId: objectId });
    }
  }
  return conditions;
}

function mapKey(value: unknown): string | undefined {
  return stringifyId(value);
}

function addMapValue<T>(
  map: Map<string, T>,
  key: string | undefined,
  value: T,
): void {
  if (!key) return;
  map.set(key, value);
}

function buildUserSummary(doc: AnyRecord): UserSummary | null {
  const id = stringifyId(doc._id) ?? readString(doc, 'id');
  if (!id) return null;
  return {
    id,
    name: readString(doc, 'name'),
    email: readString(doc, 'email'),
    phone: readString(doc, 'phone'),
    image: readString(doc, 'image'),
    role: readString(doc, 'role') ?? 'customer',
    isActive: doc.isActive !== false,
  };
}

function buildManagerView(
  profile: AnyRecord | null,
  authUser: AnyRecord | null,
  fallbackId: string,
): ManagerView {
  const authId =
    (authUser ? stringifyId(authUser._id) : undefined) ??
    (authUser ? readString(authUser, 'id') : undefined);
  const profileId = profile ? stringifyId(profile._id) : undefined;
  const id =
    authId ??
    readString(profile, 'userId') ??
    readString(profile, 'id') ??
    profileId ??
    fallbackId;
  const name = readString(profile, 'name') ?? readString(authUser, 'name');
  const email =
    readString(profile, 'email') ?? readString(authUser, 'email');
  const phone =
    readString(profile, 'phone') ?? readString(authUser, 'phone');
  const image =
    readString(profile, 'image') ??
    readString(profile, 'avatar') ??
    readString(authUser, 'image');
  const businessName = readString(profile, 'businessName');
  const businessDescription = readString(profile, 'businessDescription');
  const address = readString(profile, 'address');
  const city = readString(profile, 'city');
  const area = readString(profile, 'area');
  const website = readString(profile, 'website');
  const isActive =
    (authUser ? authUser.isActive !== false : true) &&
    (profile ? profile.isActive !== false : true);

  const manager: AnyRecord = {
    _id: id,
    id,
    ...(name ? { name } : {}),
    ...(email ? { email } : {}),
    ...(phone ? { phone } : {}),
    ...(image ? { image } : {}),
    ...(businessName ? { businessName } : {}),
    ...(businessDescription ? { businessDescription } : {}),
    ...(address ? { address } : {}),
    ...(city ? { city } : {}),
    ...(area ? { area } : {}),
    ...(website ? { website } : {}),
    role: 'manager',
    isActive,
  };

  return {
    id,
    name,
    businessName,
    manager,
  };
}

async function loadManagerViews(
  managerIds: string[],
): Promise<Map<string, ManagerView>> {
  const requestedIds = uniqueStrings(managerIds);
  const result = new Map<string, ManagerView>();
  if (requestedIds.length === 0) return result;

  const requestedObjectIds = requestedIds
    .filter((id) => ObjectId.isValid(id))
    .map((id) => new ObjectId(id));

  const profileConditions: DocFilter[] = [
    { _id: { $in: requestedIds } },
    { id: { $in: requestedIds } },
    { userId: { $in: requestedIds } },
  ];
  if (requestedObjectIds.length > 0) {
    profileConditions.push(
      { _id: { $in: requestedObjectIds } },
      { userId: { $in: requestedObjectIds } },
    );
  }

  const profileDocsRaw = await managers()
    .find({ $or: profileConditions })
    .toArray();
  const profileDocs = profileDocsRaw
    .map(asRecord)
    .filter((doc): doc is AnyRecord => Boolean(doc));

  const userIds = new Set<string>(requestedIds);
  for (const profile of profileDocs) {
    const id = stringifyId(profile._id);
    const profileId = readString(profile, 'id');
    const profileUserId = stringifyId(profile.userId);
    if (id) userIds.add(id);
    if (profileId) userIds.add(profileId);
    if (profileUserId) userIds.add(profileUserId);
  }
  const allUserKeys = Array.from(userIds);
  const userObjectIds = allUserKeys
    .filter((id) => ObjectId.isValid(id))
    .map((id) => new ObjectId(id));

  const userConditions: DocFilter[] = [
    { _id: { $in: allUserKeys } },
    { id: { $in: allUserKeys } },
  ];
  if (userObjectIds.length > 0) {
    userConditions.push({ _id: { $in: userObjectIds } });
  }

  const userDocsRaw = await users().find({ $or: userConditions }).toArray();
  const profilesByKey = new Map<string, AnyRecord>();
  const usersByKey = new Map<string, AnyRecord>();

  for (const profile of profileDocs) {
    addMapValue(profilesByKey, stringifyId(profile._id), profile);
    addMapValue(profilesByKey, readString(profile, 'id'), profile);
    addMapValue(profilesByKey, stringifyId(profile.userId), profile);
  }
  for (const rawUser of userDocsRaw) {
    const user = asRecord(rawUser);
    if (!user) continue;
    addMapValue(usersByKey, stringifyId(user._id), user);
    addMapValue(usersByKey, readString(user, 'id'), user);
  }

  for (const requestedId of requestedIds) {
    let profile = profilesByKey.get(requestedId) ?? null;
    let authUser = usersByKey.get(requestedId) ?? null;
    if (profile && !authUser) {
      const profileUserId = stringifyId(profile.userId);
      const profileId = readString(profile, 'id');
      if (profileUserId) authUser = usersByKey.get(profileUserId) ?? null;
      if (!authUser && profileId) {
        authUser = usersByKey.get(profileId) ?? null;
      }
    }
    if (!profile && !authUser) continue;
    result.set(
      requestedId,
      buildManagerView(profile, authUser, requestedId),
    );
  }

  return result;
}

async function loadUserSummaries(
  userIds: string[],
): Promise<Map<string, UserSummary>> {
  const requestedIds = uniqueStrings(userIds);
  const result = new Map<string, UserSummary>();
  if (requestedIds.length === 0) return result;

  const conditions: DocFilter[] = [
    { _id: { $in: requestedIds } },
    { id: { $in: requestedIds } },
  ];
  const objectIds = requestedIds
    .filter((id) => ObjectId.isValid(id))
    .map((id) => new ObjectId(id));
  if (objectIds.length > 0) {
    conditions.push({ _id: { $in: objectIds } });
  }

  const docsRaw = await users().find({ $or: conditions }).toArray();
  for (const raw of docsRaw) {
    const doc = asRecord(raw);
    if (!doc) continue;
    const summary = buildUserSummary(doc);
    if (!summary) continue;
    addMapValue(result, summary.id, summary);
    addMapValue(result, stringifyId(doc._id), summary);
    addMapValue(result, readString(doc, 'id'), summary);
  }

  return result;
}

function profileMatchesIdentity(
  profile: AnyRecord,
  userId: string | undefined,
  email: string | undefined,
): boolean {
  const profileKeys = uniqueStrings([
    stringifyId(profile._id),
    readString(profile, 'id'),
    readString(profile, 'userId'),
  ]);
  if (userId && profileKeys.includes(userId)) return true;
  if (!email) return false;
  const profileEmail = readString(profile, 'email')?.toLowerCase();
  return Boolean(profileEmail && profileEmail === email.toLowerCase());
}

function buildManagerRecord(
  authUser: AnyRecord | null,
  profile: AnyRecord | null,
  stats: ManagerStatsMaps,
): AdminManager {
  const authId = authUser
    ? (stringifyId(authUser._id) ?? readString(authUser, 'id'))
    : undefined;
  const profileId = profile ? stringifyId(profile._id) : undefined;
  const userId =
    authId ??
    readString(profile, 'userId') ??
    readString(profile, 'id') ??
    undefined;
  const id =
    authId ??
    profileId ??
    userId ??
    readString(profile, 'email') ??
    'unknown-manager';

  const keys = uniqueStrings([
    authId,
    profileId,
    userId,
    readString(profile, 'id'),
    readString(profile, 'userId'),
  ]);

  let packageCount = 0;
  let activePackageCount = 0;
  let bookingCount = 0;
  let paidRevenue = 0;

  for (const key of keys) {
    const packageStat = stats.packageStats.get(key);
    if (packageStat) {
      packageCount += packageStat.total;
      activePackageCount += packageStat.active;
    }
    const bookingStat = stats.bookingStats.get(key);
    if (bookingStat) bookingCount += bookingStat.total;
    paidRevenue += stats.revenueStats.get(key) ?? 0;
  }

  const name =
    readString(profile, 'name') ??
    readString(authUser, 'name') ??
    'Unnamed manager';
  const email =
    readString(profile, 'email') ?? readString(authUser, 'email') ?? '';
  const phone =
    readString(profile, 'phone') ?? readString(authUser, 'phone');
  const image =
    readString(profile, 'image') ??
    readString(profile, 'avatar') ??
    readString(authUser, 'image');
  const businessName = readString(profile, 'businessName');
  const businessDescription = readString(profile, 'businessDescription');
  const address = readString(profile, 'address');
  const city = readString(profile, 'city');
  const area = readString(profile, 'area');
  const website = readString(profile, 'website');
  const createdAt =
    toIsoDate(profile?.createdAt) ?? toIsoDate(authUser?.createdAt);
  const updatedAt =
    toIsoDate(profile?.updatedAt) ?? toIsoDate(authUser?.updatedAt);

  return {
    id,
    ...(userId ? { userId } : {}),
    ...(profileId ? { profileId } : {}),
    name,
    email,
    ...(phone ? { phone } : {}),
    ...(image ? { image } : {}),
    ...(businessName ? { businessName } : {}),
    ...(businessDescription ? { businessDescription } : {}),
    ...(address ? { address } : {}),
    ...(city ? { city } : {}),
    ...(area ? { area } : {}),
    ...(website ? { website } : {}),
    role: 'manager',
    isActive:
      (authUser ? authUser.isActive !== false : true) &&
      (profile ? profile.isActive !== false : true),
    accountLinked: Boolean(authUser),
    packageCount,
    activePackageCount,
    bookingCount,
    paidRevenue,
    ...(createdAt ? { createdAt } : {}),
    ...(updatedAt ? { updatedAt } : {}),
  };
}

async function getManagerStatsMaps(): Promise<ManagerStatsMaps> {
  const [
    packageRows,
    bookingRows,
    paymentRows,
  ] = await Promise.all([
    packages()
      .aggregate<{ _id: unknown; total: number; active: number }>([
        { $match: { isDeleted: { $ne: true } } },
        {
          $group: {
            _id: '$managerId',
            total: { $sum: 1 },
            active: {
              $sum: { $cond: [{ $ne: ['$isActive', false] }, 1, 0] },
            },
          },
        },
      ])
      .toArray(),
    bookings()
      .aggregate<{ _id: unknown; total: number }>([
        { $group: { _id: '$managerId', total: { $sum: 1 } } },
      ])
      .toArray(),
    payments()
      .aggregate<{ _id: unknown; revenue: number }>([
        { $match: { status: 'Paid' } },
        { $group: { _id: '$managerId', revenue: { $sum: '$amount' } } },
      ])
      .toArray(),
  ]);

  const packageStats = new Map<string, { total: number; active: number }>();
  for (const row of packageRows) {
    const key = mapKey(row._id);
    if (!key) continue;
    packageStats.set(key, { total: row.total, active: row.active });
  }

  const bookingStats = new Map<string, { total: number }>();
  for (const row of bookingRows) {
    const key = mapKey(row._id);
    if (!key) continue;
    bookingStats.set(key, { total: row.total });
  }

  const revenueStats = new Map<string, number>();
  for (const row of paymentRows) {
    const key = mapKey(row._id);
    if (!key) continue;
    revenueStats.set(key, row.revenue);
  }

  return { packageStats, bookingStats, revenueStats };
}

async function buildAllManagerRecords(): Promise<AdminManager[]> {
  const [userDocsRaw, profileDocsRaw, stats] = await Promise.all([
    users().find({}).toArray(),
    managers().find({}).toArray(),
    getManagerStatsMaps(),
  ]);

  const userDocs = userDocsRaw
    .map(asRecord)
    .filter((doc): doc is AnyRecord => Boolean(doc));
  const profileDocs = profileDocsRaw
    .map(asRecord)
    .filter((doc): doc is AnyRecord => Boolean(doc));

  const managerUsers = userDocs.filter(
    (doc) => readString(doc, 'role') === 'manager',
  );

  const usedProfiles = new Set<AnyRecord>();
  const includedAuthIds = new Set<string>();
  const records: AdminManager[] = [];

  for (const authUser of managerUsers) {
    const authId =
      stringifyId(authUser._id) ?? readString(authUser, 'id');
    const authEmail = readString(authUser, 'email');
    const profile =
      profileDocs.find(
        (candidate) =>
          !usedProfiles.has(candidate) &&
          profileMatchesIdentity(candidate, authId, authEmail),
      ) ?? null;
    if (profile) usedProfiles.add(profile);

    records.push(buildManagerRecord(authUser, profile, stats));
    if (authId) includedAuthIds.add(authId);
  }

  for (const profile of profileDocs) {
    if (usedProfiles.has(profile)) continue;

    const linkedUser =
      userDocs.find((candidate) => {
        const candidateId =
          stringifyId(candidate._id) ?? readString(candidate, 'id');
        if (
          profileMatchesIdentity(
            profile,
            candidateId,
            readString(candidate, 'email'),
          )
        ) {
          return true;
        }
        const profileEmail = readString(profile, 'email')?.toLowerCase();
        const candidateEmail = readString(candidate, 'email')?.toLowerCase();
        return Boolean(
          profileEmail && candidateEmail && profileEmail === candidateEmail,
        );
      }) ?? null;

    if (linkedUser) {
      const linkedId =
        stringifyId(linkedUser._id) ?? readString(linkedUser, 'id');
      if (readString(linkedUser, 'role') !== 'manager') continue;
      if (linkedId && includedAuthIds.has(linkedId)) continue;
    }

    records.push(buildManagerRecord(linkedUser, profile, stats));
  }

  return records.sort(
    (a, b) =>
      (b.createdAt ? new Date(b.createdAt).getTime() : 0) -
        (a.createdAt ? new Date(a.createdAt).getTime() : 0) ||
      a.name.localeCompare(b.name),
  );
}

function managerMatchesIdentifier(
  manager: AdminManager,
  identifier: string,
): boolean {
  return (
    manager.id === identifier ||
    manager.userId === identifier ||
    manager.profileId === identifier
  );
}

async function resolveManagerOrThrow(
  identifier: string,
): Promise<AdminManager> {
  const managersList = await buildAllManagerRecords();
  const manager = managersList.find((item) =>
    managerMatchesIdentifier(item, identifier),
  );
  if (!manager) {
    throw new ApiError(404, 'Manager not found');
  }
  return manager;
}

async function findProfileForManager(
  manager: AdminManager,
): Promise<AnyRecord | null> {
  const keys = uniqueStrings([
    manager.profileId,
    manager.userId,
    manager.id,
  ]);
  if (keys.length === 0) return null;
  const conditions = profileIdConditions(keys);
  if (conditions.length === 0) return null;
  return asRecord(await managers().findOne({ $or: conditions }));
}

async function findProfileForUserDoc(
  userDoc: AnyRecord,
): Promise<AnyRecord | null> {
  const userId =
    stringifyId(userDoc._id) ?? readString(userDoc, 'id');
  const email = readString(userDoc, 'email');
  const conditions: DocFilter[] = [];
  if (userId) {
    conditions.push({ userId }, { id: userId });
    if (ObjectId.isValid(userId)) {
      conditions.push({ userId: new ObjectId(userId) });
    }
  }
  if (email) {
    conditions.push({ email: exactCaseInsensitiveRegex(email) });
  }
  if (conditions.length === 0) return null;
  return asRecord(await managers().findOne({ $or: conditions }));
}

async function ensureManagerProfileForUser(
  userDoc: AnyRecord,
  now: Date,
): Promise<void> {
  const userId = stringifyId(userDoc._id) ?? readString(userDoc, 'id');
  if (!userId) return;

  const existing = await findProfileForUserDoc(userDoc);
  if (existing) {
    const setFields: AnyRecord = {
      role: 'manager',
      isActive: true,
      updatedAt: now,
    };
    if (!readString(existing, 'userId')) setFields.userId = userId;
    if (!readString(existing, 'id')) setFields.id = userId;
    await managers().updateOne(
      byId(existing._id),
      { $set: setFields },
    );
    return;
  }

  const email = (readString(userDoc, 'email') ?? '').toLowerCase();
  const profile: AnyRecord = {
    userId,
    id: userId,
    name: readString(userDoc, 'name') ?? 'Manager',
    email,
    phone: readString(userDoc, 'phone') ?? '',
    image: readString(userDoc, 'image') ?? '',
    businessName: '',
    businessDescription: '',
    address: '',
    city: '',
    area: '',
    website: '',
    role: 'manager',
    isActive: true,
    createdAt: now,
    updatedAt: now,
  };
  await managers().insertOne(profile);
}

async function deactivateManagerProfileForUser(
  userDoc: AnyRecord,
  now: Date,
): Promise<void> {
  const existing = await findProfileForUserDoc(userDoc);
  if (!existing) return;
  await managers().updateOne(
    byId(existing._id),
    { $set: { isActive: false, updatedAt: now } },
  );
}

async function findAuthUserForManager(
  manager: AdminManager,
): Promise<AnyRecord | null> {
  if (!manager.accountLinked) return null;
  const key = manager.userId ?? manager.id;
  if (!key) return null;
  return asRecord(await users().findOne(userLookupFilter(key)));
}

async function getManagerKeys(manager: AdminManager): Promise<string[]> {
  const keys = new Set<string>(
    uniqueStrings([manager.id, manager.userId, manager.profileId]),
  );
  const profile = await findProfileForManager(manager);
  if (profile) {
    for (const key of uniqueStrings([
      stringifyId(profile._id),
      readString(profile, 'id'),
      readString(profile, 'userId'),
    ])) {
      keys.add(key);
    }
  }
  return Array.from(keys);
}

async function resolveManagerKeysByIdentifier(
  identifier: string,
): Promise<string[]> {
  const allManagers = await buildAllManagerRecords();
  const manager = allManagers.find((item) =>
    managerMatchesIdentifier(item, identifier),
  );
  if (manager) return getManagerKeys(manager);

  const profileConditions: DocFilter[] = [
    ...profileIdConditions([identifier]),
    { email: exactCaseInsensitiveRegex(identifier) },
  ];
  const profile = asRecord(
    await managers().findOne({ $or: profileConditions }),
  );
  if (profile) {
    const keys = uniqueStrings([
      identifier,
      stringifyId(profile._id),
      readString(profile, 'id'),
      readString(profile, 'userId'),
    ]);
    return keys.length > 0 ? keys : [identifier];
  }

  const userDoc = asRecord(
    await users().findOne({
      $or: [
        ...(userLookupFilter(identifier).$or as DocFilter[]),
        { email: exactCaseInsensitiveRegex(identifier) },
      ],
    }),
  );
  if (userDoc && readString(userDoc, 'role') === 'manager') {
    const keys = uniqueStrings([
      identifier,
      stringifyId(userDoc._id),
      readString(userDoc, 'id'),
    ]);
    return keys.length > 0 ? keys : [identifier];
  }

  return [identifier];
}

export async function listManagers(
  query: ListManagersQuery,
): Promise<PaginatedResult<AdminManager>> {
  const allManagers = await buildAllManagerRecords();
  const search = query.search?.toLowerCase();

  const filtered = allManagers.filter((manager) => {
    if (
      query.isActive !== undefined &&
      manager.isActive !== query.isActive
    ) {
      return false;
    }
    if (!search) return true;
    const haystack = [
      manager.name,
      manager.email,
      manager.phone ?? '',
      manager.businessName ?? '',
      manager.businessDescription ?? '',
      manager.address ?? '',
      manager.area ?? '',
      manager.city ?? '',
      manager.id,
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(search);
  });

  const start = (query.page - 1) * query.limit;
  return toPaginated(
    filtered.slice(start, start + query.limit),
    filtered.length,
    query.page,
    query.limit,
  );
}

export async function getManagerDetails(
  managerId: string,
): Promise<AdminManager> {
  return resolveManagerOrThrow(managerId);
}

export async function authorizeManager(
  actorId: string,
  input: AuthorizeManagerInput,
): Promise<AuthorizeManagerResult> {
  let filter: DocFilter;
  if (input.userId) {
    filter = userLookupFilter(input.userId);
  } else {
    filter = { email: exactCaseInsensitiveRegex(input.email ?? '') };
  }

  const userDoc = asRecord(await users().findOne(filter));
  if (!userDoc) {
    throw new ApiError(404, 'User not found');
  }

  const userId = stringifyId(userDoc._id) ?? readString(userDoc, 'id');
  if (!userId) {
    throw new ApiError(404, 'User not found');
  }

  const currentRole = readString(userDoc, 'role');
  if (currentRole === 'admin' || userId === actorId) {
    throw new ApiError(
      409,
      'Admin accounts cannot be converted to manager accounts',
    );
  }

  const alreadyManager = currentRole === 'manager';
  const now = new Date();

  await users().updateOne(userLookupFilter(userId), {
    $set: {
      role: 'manager',
      isActive: true,
      updatedAt: now,
    },
  });

  await ensureManagerProfileForUser(userDoc, now);

  const allManagers = await buildAllManagerRecords();
  const manager =
    allManagers.find(
      (item) =>
        item.userId === userId ||
        item.id === userId ||
        item.accountLinked === true && item.userId === userId,
    ) ?? null;

  if (!manager) {
    throw new ApiError(500, 'Could not load the authorized manager');
  }

  return { manager, created: !alreadyManager };
}

export async function updateManagerStatus(
  managerId: string,
  input: UpdateManagerStatusInput,
): Promise<AdminManager> {
  const manager = await resolveManagerOrThrow(managerId);
  const nextActive = input.isActive ?? !manager.isActive;
  const now = new Date();

  const [profile, authUser] = await Promise.all([
    findProfileForManager(manager),
    findAuthUserForManager(manager),
  ]);

  if (!profile && !authUser) {
    throw new ApiError(404, 'Manager account could not be updated');
  }

  if (profile) {
    await managers().updateOne(
      byId(profile._id),
      { $set: { isActive: nextActive, updatedAt: now } },
    );
  }

  if (authUser) {
    const authUserId =
      stringifyId(authUser._id) ?? readString(authUser, 'id');
    if (authUserId) {
      await users().updateOne(userLookupFilter(authUserId), {
        $set: { isActive: nextActive, updatedAt: now },
      });
    }
  }

  return resolveManagerOrThrow(manager.id);
}

async function getCustomerStats(
  customerIds: string[],
): Promise<
  Map<
    string,
    { bookingCount: number; paidTotal: number; lastBookingAt?: string }
  >
> {
  const ids = uniqueStrings(customerIds);
  const result = new Map<
    string,
    { bookingCount: number; paidTotal: number; lastBookingAt?: string }
  >();
  if (ids.length === 0) return result;

  const [bookingRows, paymentRows] = await Promise.all([
    bookings()
      .aggregate<{ _id: unknown; count: number; lastBookingAt?: unknown }>([
        { $match: { customerId: { $in: ids } } },
        {
          $group: {
            _id: '$customerId',
            count: { $sum: 1 },
            lastBookingAt: {
              $max: { $ifNull: ['$eventDate', '$createdAt'] },
            },
          },
        },
      ])
      .toArray(),
    payments()
      .aggregate<{ _id: unknown; total: number }>([
        { $match: { customerId: { $in: ids }, status: 'Paid' } },
        { $group: { _id: '$customerId', total: { $sum: '$amount' } } },
      ])
      .toArray(),
  ]);

  for (const row of bookingRows) {
    const key = mapKey(row._id);
    if (!key) continue;
    const current = result.get(key) ?? { bookingCount: 0, paidTotal: 0 };
    current.bookingCount = row.count;
    const lastBookingAt = toIsoDate(row.lastBookingAt);
    if (lastBookingAt) current.lastBookingAt = lastBookingAt;
    result.set(key, current);
  }

  for (const row of paymentRows) {
    const key = mapKey(row._id);
    if (!key) continue;
    const current = result.get(key) ?? { bookingCount: 0, paidTotal: 0 };
    current.paidTotal = row.total;
    result.set(key, current);
  }

  return result;
}

function serializeAdminCustomer(
  doc: AnyRecord,
  stats?: { bookingCount: number; paidTotal: number; lastBookingAt?: string },
): AdminCustomer | null {
  const id = stringifyId(doc._id) ?? readString(doc, 'id');
  if (!id) return null;
  const rawRole = readString(doc, 'role');
  const role: AdminCustomer['role'] =
    rawRole === 'manager' || rawRole === 'admin' ? rawRole : 'customer';
  const phone = readString(doc, 'phone');
  const image = readString(doc, 'image');
  const createdAt = toIsoDate(doc.createdAt);
  const updatedAt = toIsoDate(doc.updatedAt);
  const lastBookingAt = stats?.lastBookingAt;

  return {
    id,
    name: readString(doc, 'name') ?? 'Unnamed customer',
    email: readString(doc, 'email') ?? '',
    ...(phone ? { phone } : {}),
    ...(image ? { image } : {}),
    role,
    isActive: doc.isActive !== false,
    ...(createdAt ? { createdAt } : {}),
    ...(updatedAt ? { updatedAt } : {}),
    bookingCount: stats?.bookingCount ?? 0,
    paidTotal: stats?.paidTotal ?? 0,
    ...(lastBookingAt ? { lastBookingAt } : {}),
  };
}

export async function listCustomers(
  query: ListCustomersQuery,
): Promise<PaginatedResult<AdminCustomer>> {
  const conditions: DocFilter[] = [];

  if (query.search) {
    const regex = containsRegex(query.search);
    conditions.push({
      $or: [{ name: regex }, { email: regex }],
    });
  }

  if (query.role) {
    if (query.role === 'customer') {
      conditions.push({
        $or: [
          { role: 'customer' },
          { role: { $exists: false } },
          { role: null },
        ],
      });
    } else {
      conditions.push({ role: query.role });
    }
  }

  if (query.isActive !== undefined) {
    conditions.push(
      query.isActive
        ? { isActive: { $ne: false } }
        : { isActive: false },
    );
  }

  const filter: DocFilter =
    conditions.length > 0 ? { $and: conditions } : {};

  const [docsRaw, total] = await Promise.all([
    users()
      .find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .toArray(),
    users().countDocuments(filter),
  ]);

  const docs = docsRaw
    .map(asRecord)
    .filter((doc): doc is AnyRecord => Boolean(doc));
  const ids = uniqueStrings(
    docs.map(
      (doc) => stringifyId(doc._id) ?? readString(doc, 'id'),
    ),
  );
  const stats = await getCustomerStats(ids);

  const data = docs
    .map((doc) => {
      const id = stringifyId(doc._id) ?? readString(doc, 'id');
      return serializeAdminCustomer(doc, id ? stats.get(id) : undefined);
    })
    .filter((customer): customer is AdminCustomer => customer !== null);

  return toPaginated(data, total, query.page, query.limit);
}

export async function getCustomerDetails(
  customerId: string,
): Promise<AdminCustomer> {
  const doc = asRecord(await users().findOne(userLookupFilter(customerId)));
  if (!doc) {
    throw new ApiError(404, 'Customer not found');
  }
  const id = stringifyId(doc._id) ?? readString(doc, 'id');
  const stats = id ? await getCustomerStats([id]) : new Map();
  const customer = serializeAdminCustomer(
    doc,
    id ? stats.get(id) : undefined,
  );
  if (!customer) {
    throw new ApiError(404, 'Customer not found');
  }
  return customer;
}

export async function updateCustomerRole(
  actorId: string,
  customerId: string,
  input: UpdateCustomerRoleInput,
): Promise<{ id: string; role: UpdateCustomerRoleInput['role'] }> {
  if (customerId === actorId) {
    throw new ApiError(
      400,
      'You cannot change the role of your own admin account',
    );
  }

  const userDoc = asRecord(await users().findOne(userLookupFilter(customerId)));
  if (!userDoc) {
    throw new ApiError(404, 'Customer not found');
  }
  const userId = stringifyId(userDoc._id) ?? readString(userDoc, 'id');
  if (!userId) {
    throw new ApiError(404, 'Customer not found');
  }
  if (userId === actorId) {
    throw new ApiError(
      400,
      'You cannot change the role of your own admin account',
    );
  }

  const now = new Date();
  const role = input.role;

  await users().updateOne(userLookupFilter(userId), {
    $set: { role, updatedAt: now },
  });

  if (role === 'manager') {
    await ensureManagerProfileForUser(userDoc, now);
  } else {
    await deactivateManagerProfileForUser(userDoc, now);
  }

  return { id: userId, role };
}

async function resolveCategoryId(
  category: string,
): Promise<ObjectId | null> {
  if (ObjectId.isValid(category)) {
    return new ObjectId(category);
  }
  const regex = exactCaseInsensitiveRegex(category);
  const doc = await categories().findOne(
    { $or: [{ slug: category }, { name: category }, { slug: regex }, { name: regex }] },
    { projection: { _id: 1 } },
  );
  return doc && doc._id instanceof ObjectId ? doc._id : null;
}

async function getBookingCountsForPackages(
  packageIds: ObjectId[],
): Promise<Map<string, number>> {
  const result = new Map<string, number>();
  if (packageIds.length === 0) return result;

  const rows = await bookings()
    .aggregate<{ _id: unknown; count: number }>([
      {
        $match: {
          $or: [
            { packageId: { $in: packageIds } },
            { 'packageSnapshot.packageId': { $in: packageIds } },
          ],
        },
      },
      {
        $project: {
          packageRef: {
            $ifNull: ['$packageId', '$packageSnapshot.packageId'],
          },
        },
      },
      { $group: { _id: '$packageRef', count: { $sum: 1 } } },
    ])
    .toArray();

  for (const row of rows) {
    const key = mapKey(row._id);
    if (key) result.set(key, row.count);
  }
  return result;
}

async function enrichAdminPackages(
  rawDocs: Document[],
): Promise<AdminPackage[]> {
  if (rawDocs.length === 0) return [];

  const docs = rawDocs
    .map(asRecord)
    .filter((doc): doc is AnyRecord => Boolean(doc));
  const packageIds = docs
    .map((doc) => doc._id)
    .filter((id): id is ObjectId => id instanceof ObjectId);

  const categoryKeys = uniqueStrings(
    docs.map((doc) => stringifyId(doc.categoryId)),
  );
  const categoryObjectIds = categoryKeys
    .filter((id) => ObjectId.isValid(id))
    .map((id) => new ObjectId(id));
  const categoryDocsRaw =
    categoryKeys.length > 0
      ? await categories()
          .find({
            _id: { $in: [...categoryObjectIds, ...categoryKeys] } as never,
          })
          .toArray()
      : [];
  const categoryMap = new Map<string, AnyRecord>();
  for (const raw of categoryDocsRaw) {
    const category = asRecord(raw);
    if (!category) continue;
    addMapValue(categoryMap, stringifyId(category._id), category);
  }

  const managerIds = uniqueStrings(
    docs.map((doc) => stringifyId(doc.managerId)),
  );
  const [managerViews, bookingCounts] = await Promise.all([
    loadManagerViews(managerIds),
    getBookingCountsForPackages(packageIds),
  ]);

  return docs.map((doc) => {
    const pkg = doc as unknown as PackageWithId;
    const categoryKey = stringifyId(doc.categoryId);
    const category = categoryKey ? categoryMap.get(categoryKey) ?? null : null;
    const managerKey = stringifyId(doc.managerId);
    const managerView = managerKey
      ? managerViews.get(managerKey) ?? null
      : null;
    const packageId = stringifyId(doc._id);
    const categoryName = readString(category, 'name');
    const categorySlug = readString(category, 'slug');
    const managerName = managerView
      ? managerView.businessName ?? managerView.name ?? 'Manager'
      : undefined;

    return {
      ...pkg,
      ...(managerName ? { managerName } : {}),
      ...(categoryName ? { categoryName } : {}),
      bookingCount: packageId ? bookingCounts.get(packageId) ?? 0 : 0,
      manager: managerView ? managerView.manager : null,
      category:
        category &&
        category._id instanceof ObjectId &&
        categoryName &&
        categorySlug
          ? {
              _id: category._id,
              name: categoryName,
              slug: categorySlug,
            }
          : null,
    };
  });
}

interface PackageQueryInternal {
  search?: string;
  category?: string;
  isActive?: boolean;
  isFeatured?: boolean;
  minPrice?: number;
  maxPrice?: number;
  sort: ListAdminPackagesQuery['sort'];
  page: number;
  limit: number;
}

async function listAdminPackagesInternal(
  query: PackageQueryInternal,
  options: {
    fixedManagerKeys?: string[];
    managerIdentifier?: string;
  } = {},
): Promise<PaginatedResult<AdminPackage>> {
  const conditions: DocFilter[] = [{ isDeleted: { $ne: true } }];

  if (options.fixedManagerKeys) {
    conditions.push({ managerId: { $in: options.fixedManagerKeys } });
  }
  if (options.managerIdentifier) {
    const keys = await resolveManagerKeysByIdentifier(
      options.managerIdentifier,
    );
    conditions.push({ managerId: { $in: keys } });
  }

  if (query.search) {
    const regex = containsRegex(query.search);
    const searchConditions: DocFilter[] = [
      { name: regex },
      { description: regex },
      { additionalInfo: regex },
    ];

    const [matchingCategories, matchingProfiles] = await Promise.all([
      categories()
        .find({ $or: [{ name: regex }, { slug: regex }] })
        .project({ _id: 1 })
        .toArray(),
      managers()
        .find({
          $or: [
            { name: regex },
            { businessName: regex },
            { businessDescription: regex },
            { email: regex },
            { id: regex },
            { userId: regex },
          ],
        })
        .project({ _id: 1, id: 1, userId: 1 })
        .toArray(),
    ]);

    const matchingCategoryIds = matchingCategories
      .map((doc) => doc._id)
      .filter((id): id is ObjectId => id instanceof ObjectId);
    if (matchingCategoryIds.length > 0) {
      searchConditions.push({ categoryId: { $in: matchingCategoryIds } });
    }

    const matchingUserDocs = await users()
      .find({ $or: [{ name: regex }, { email: regex }] })
      .project({ _id: 1, id: 1 })
      .toArray();
    const managerKeys = new Set<string>();
    for (const raw of matchingProfiles) {
      const profile = asRecord(raw);
      if (!profile) continue;
      for (const key of uniqueStrings([
        stringifyId(profile._id),
        readString(profile, 'id'),
        readString(profile, 'userId'),
      ])) {
        managerKeys.add(key);
      }
    }
    for (const raw of matchingUserDocs) {
      const user = asRecord(raw);
      if (!user) continue;
      for (const key of uniqueStrings([
        stringifyId(user._id),
        readString(user, 'id'),
      ])) {
        managerKeys.add(key);
      }
    }
    if (managerKeys.size > 0) {
      searchConditions.push({
        managerId: { $in: Array.from(managerKeys) },
      });
    }

    conditions.push({ $or: searchConditions });
  }

  if (query.category) {
    const categoryId = await resolveCategoryId(query.category);
    if (!categoryId) {
      return toPaginated([], 0, query.page, query.limit);
    }
    conditions.push({ categoryId });
  }

  if (query.isActive !== undefined) {
    conditions.push({ isActive: query.isActive });
  }
  if (query.isFeatured !== undefined) {
    conditions.push({ isFeatured: query.isFeatured });
  }
  if (query.minPrice !== undefined || query.maxPrice !== undefined) {
    const priceFilter: Record<string, number> = {};
    if (query.minPrice !== undefined) priceFilter.$gte = query.minPrice;
    if (query.maxPrice !== undefined) priceFilter.$lte = query.maxPrice;
    conditions.push({ pricePerPerson: priceFilter });
  }

  const filter: DocFilter =
    conditions.length > 0 ? { $and: conditions } : {};

  const sortOptions: Record<ListAdminPackagesQuery['sort'], Sort> = {
    newest: { createdAt: -1, _id: -1 },
    oldest: { createdAt: 1, _id: 1 },
    price_asc: { pricePerPerson: 1, name: 1 },
    price_desc: { pricePerPerson: -1, name: 1 },
    name_asc: { name: 1 },
    name_desc: { name: -1 },
  };

  const [docs, total] = await Promise.all([
    packages()
      .find(filter)
      .sort(sortOptions[query.sort])
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .toArray(),
    packages().countDocuments(filter),
  ]);

  const data = await enrichAdminPackages(docs);
  return toPaginated(data, total, query.page, query.limit);
}

export async function listAdminPackages(
  query: ListAdminPackagesQuery,
): Promise<PaginatedResult<AdminPackage>> {
  return listAdminPackagesInternal(
    {
      search: query.search,
      category: query.category,
      isActive: query.isActive,
      isFeatured: query.isFeatured,
      minPrice: query.minPrice,
      maxPrice: query.maxPrice,
      sort: query.sort,
      page: query.page,
      limit: query.limit,
    },
    { managerIdentifier: query.managerId ?? query.manager },
  );
}

export async function listManagerPackages(
  managerId: string,
  query: ListManagerPackagesQuery,
): Promise<PaginatedResult<AdminPackage>> {
  const manager = await resolveManagerOrThrow(managerId);
  const keys = await getManagerKeys(manager);
  return listAdminPackagesInternal(
    {
      search: query.search,
      category: query.category,
      isActive: query.isActive,
      isFeatured: query.isFeatured,
      minPrice: query.minPrice,
      maxPrice: query.maxPrice,
      sort: query.sort,
      page: query.page,
      limit: query.limit,
    },
    { fixedManagerKeys: keys },
  );
}

async function findPackageOrThrow(packageId: string): Promise<AnyRecord> {
  const _id = toObjectId(packageId, 'package');
  const doc = asRecord(
    await packages().findOne({ _id, isDeleted: { $ne: true } }),
  );
  if (!doc) {
    throw new ApiError(404, 'Package not found');
  }
  return doc;
}

export async function getAdminPackage(
  packageId: string,
): Promise<AdminPackage> {
  const doc = await findPackageOrThrow(packageId);
  const [result] = await enrichAdminPackages([doc]);
  if (!result) {
    throw new ApiError(404, 'Package not found');
  }
  return result;
}

export async function updateAdminPackage(
  packageId: string,
  input: UpdatePackageInput,
): Promise<AdminPackage> {
  const existing = await findPackageOrThrow(packageId);
  const updates: AnyRecord = {};

  if (input.name !== undefined) updates.name = input.name;
  if (input.description !== undefined) {
    updates.description = input.description;
  }
  if (input.image !== undefined) updates.image = input.image;
  if (input.pricePerPerson !== undefined) {
    updates.pricePerPerson = input.pricePerPerson;
  }
  if (input.minGuests !== undefined) updates.minGuests = input.minGuests;
  if (input.additionalInfo !== undefined) {
    updates.additionalInfo = input.additionalInfo;
  }
  if (input.isActive !== undefined) updates.isActive = input.isActive;
  if (input.isFeatured !== undefined) updates.isFeatured = input.isFeatured;

  if (input.categoryId !== undefined) {
    const categoryId = new ObjectId(input.categoryId);
    const category = await categories().findOne(
      { _id: categoryId },
      { projection: { _id: 1 } },
    );
    if (!category) {
      throw new ApiError(400, 'Category not found');
    }
    updates.categoryId = categoryId;
  }

  if (input.menuItems !== undefined) {
    updates.menuItems = input.menuItems.map((item) => ({
      _id: item._id ? new ObjectId(item._id) : new ObjectId(),
      name: item.name,
      description: item.description,
      foodCategory: item.foodCategory,
      ...(item.image !== undefined ? { image: item.image } : {}),
    }));
  }

  updates.updatedAt = new Date();

  await packages().updateOne(
    byId(existing._id),
    { $set: updates },
  );

  return getAdminPackage(packageId);
}

export async function deleteAdminPackage(
  packageId: string,
): Promise<{ softDeleted: boolean }> {
  const existing = await findPackageOrThrow(packageId);
  const _id = existing._id as ObjectId;

  const hasBookings = await bookings().findOne(
    {
      $or: [
        { packageId: _id },
        { package: _id },
        { 'packageSnapshot.packageId': _id },
      ],
    },
    { projection: { _id: 1 } },
  );

  if (hasBookings) {
    await packages().updateOne(
      { _id },
      {
        $set: {
          isActive: false,
          isDeleted: true,
          updatedAt: new Date(),
        },
      },
    );
    return { softDeleted: true };
  }

  await packages().deleteOne({ _id });
  return { softDeleted: false };
}

export async function toggleAdminPackageVisibility(
  packageId: string,
  input: AdminPackageVisibilityInput,
): Promise<AdminPackage> {
  const existing = await findPackageOrThrow(packageId);
  const currentlyActive = existing.isActive !== false;
  const isActive = input.isActive ?? !currentlyActive;

  await packages().updateOne(
    byId(existing._id),
    { $set: { isActive, updatedAt: new Date() } },
  );

  return getAdminPackage(packageId);
}

async function findUserIdsMatchingSearch(
  search: string,
): Promise<{ userIds: string[]; profileManagerKeys: string[] }> {
  const regex = containsRegex(search);
  const [userDocsRaw, profileDocsRaw] = await Promise.all([
    users()
      .find({ $or: [{ name: regex }, { email: regex }] })
      .project({ _id: 1, id: 1 })
      .toArray(),
    managers()
      .find({
        $or: [
          { name: regex },
          { businessName: regex },
          { email: regex },
          { id: regex },
          { userId: regex },
        ],
      })
      .project({ _id: 1, id: 1, userId: 1 })
      .toArray(),
  ]);

  const userIds = new Set<string>();
  for (const raw of userDocsRaw) {
    const user = asRecord(raw);
    if (!user) continue;
    for (const key of uniqueStrings([
      stringifyId(user._id),
      readString(user, 'id'),
    ])) {
      userIds.add(key);
    }
  }

  const profileManagerKeys = new Set<string>();
  for (const raw of profileDocsRaw) {
    const profile = asRecord(raw);
    if (!profile) continue;
    for (const key of uniqueStrings([
      stringifyId(profile._id),
      readString(profile, 'id'),
      readString(profile, 'userId'),
    ])) {
      profileManagerKeys.add(key);
    }
  }

  return {
    userIds: Array.from(userIds),
    profileManagerKeys: Array.from(profileManagerKeys),
  };
}

function buildEventDateFilter(query: {
  date?: string;
  from?: string;
  to?: string;
}): Record<string, Date> | null {
  const filter: Record<string, Date> = {};
  const parseDay = (value: string): Date =>
    new Date(`${value}T00:00:00.000Z`);
  const addDay = (date: Date): Date =>
    new Date(date.getTime() + 24 * 60 * 60 * 1000);

  if (query.date) {
    const start = parseDay(query.date);
    filter.$gte = start;
    filter.$lt = addDay(start);
  }
  if (query.from) {
    const start = parseDay(query.from);
    if (!filter.$gte || start.getTime() > filter.$gte.getTime()) {
      filter.$gte = start;
    }
  }
  if (query.to) {
    const end = addDay(parseDay(query.to));
    if (!filter.$lt || end.getTime() < filter.$lt.getTime()) {
      filter.$lt = end;
    }
  }

  return Object.keys(filter).length > 0 ? filter : null;
}

async function enrichAdminBookings(
  rawDocs: Document[],
  includeNested: boolean,
): Promise<AdminBooking[]> {
  if (rawDocs.length === 0) return [];

  const docs = rawDocs
    .map(asRecord)
    .filter((doc): doc is AnyRecord => Boolean(doc));

  const customerIds = uniqueStrings(
    docs.map((doc) => stringifyId(doc.customerId)),
  );
  const managerIds = uniqueStrings(
    docs.map((doc) => stringifyId(doc.managerId)),
  );

  const [customerMap, managerViews] = await Promise.all([
    loadUserSummaries(customerIds),
    loadManagerViews(managerIds),
  ]);

  return docs.map((doc) => {
    const customerId = stringifyId(doc.customerId);
    const managerId = stringifyId(doc.managerId);
    const customer = customerId
      ? customerMap.get(customerId) ?? null
      : null;
    const managerView = managerId
      ? managerViews.get(managerId) ?? null
      : null;
    const snapshot = asRecord(doc.packageSnapshot);
    const packageName =
      readString(snapshot, 'name') ?? readString(doc, 'packageName');

    const enriched: AdminBooking = {
      ...doc,
      ...(customer?.name ? { customerName: customer.name } : {}),
      ...(customer?.email ? { customerEmail: customer.email } : {}),
      ...(customer?.phone ? { customerPhone: customer.phone } : {}),
      ...(managerView?.name || managerView?.businessName
        ? {
            managerName:
              managerView.name ?? managerView.businessName,
          }
        : {}),
      ...(managerView?.businessName
        ? { managerBusinessName: managerView.businessName }
        : {}),
      ...(packageName ? { packageName } : {}),
    };

    if (includeNested) {
      enriched.customer = customer
        ? {
            id: customer.id,
            ...(customer.name ? { name: customer.name } : {}),
            ...(customer.email ? { email: customer.email } : {}),
            ...(customer.phone ? { phone: customer.phone } : {}),
            ...(customer.image ? { image: customer.image } : {}),
            role: customer.role,
            isActive: customer.isActive,
          }
        : null;
      enriched.manager = managerView ? managerView.manager : null;
    }

    return enriched;
  });
}

interface BookingQueryInternal {
  search?: string;
  date?: string;
  from?: string;
  to?: string;
  paymentStatus?: string;
  bookingStatus?: string;
  page: number;
  limit: number;
}

async function listBookingsInternal(
  query: BookingQueryInternal,
  options: {
    fixedManagerKeys?: string[];
    managerIdentifier?: string;
  } = {},
): Promise<PaginatedResult<AdminBooking>> {
  const conditions: DocFilter[] = [];

  if (options.fixedManagerKeys) {
    conditions.push({ managerId: { $in: options.fixedManagerKeys } });
  }
  if (options.managerIdentifier) {
    const keys = await resolveManagerKeysByIdentifier(
      options.managerIdentifier,
    );
    conditions.push({ managerId: { $in: keys } });
  }

  if (query.paymentStatus) {
    conditions.push({ paymentStatus: query.paymentStatus });
  }
  if (query.bookingStatus) {
    conditions.push({ status: query.bookingStatus });
  }

  const eventDateFilter = buildEventDateFilter({
    date: query.date,
    from: query.from,
    to: query.to,
  });
  if (eventDateFilter) {
    conditions.push({ eventDate: eventDateFilter });
  }

  if (query.search) {
    const regex = containsRegex(query.search);
    const { userIds, profileManagerKeys } =
      await findUserIdsMatchingSearch(query.search);

    const searchConditions: DocFilter[] = [
      { eventType: regex },
      { location: regex },
      { 'packageSnapshot.name': regex },
      { customerId: { $in: userIds } },
      { managerId: { $in: [...userIds, ...profileManagerKeys] } },
    ];
    if (ObjectId.isValid(query.search)) {
      searchConditions.push({ _id: new ObjectId(query.search) });
    }
    conditions.push({ $or: searchConditions });
  }

  const filter: DocFilter =
    conditions.length > 0 ? { $and: conditions } : {};

  const [docs, total] = await Promise.all([
    bookings()
      .find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .toArray(),
    bookings().countDocuments(filter),
  ]);

  const data = await enrichAdminBookings(docs, false);
  return toPaginated(data, total, query.page, query.limit);
}

export async function listAdminBookings(
  query: ListAdminBookingsQuery,
): Promise<PaginatedResult<AdminBooking>> {
  return listBookingsInternal(
    {
      search: query.search,
      date: query.date,
      from: query.from,
      to: query.to,
      paymentStatus: query.paymentStatus,
      bookingStatus: query.bookingStatus ?? query.status,
      page: query.page,
      limit: query.limit,
    },
    { managerIdentifier: query.managerId ?? query.manager },
  );
}

export async function listManagerBookings(
  managerId: string,
  query: ListManagerBookingsQuery,
): Promise<PaginatedResult<AdminBooking>> {
  const manager = await resolveManagerOrThrow(managerId);
  const keys = await getManagerKeys(manager);
  return listBookingsInternal(
    {
      search: query.search,
      date: query.date,
      from: query.from,
      to: query.to,
      paymentStatus: query.paymentStatus,
      bookingStatus: query.bookingStatus ?? query.status,
      page: query.page,
      limit: query.limit,
    },
    { fixedManagerKeys: keys },
  );
}

export async function getAdminBookingDetails(
  bookingId: string,
): Promise<AdminBooking> {
  const _id = toObjectId(bookingId, 'booking');
  const doc = asRecord(await bookings().findOne({ _id }));
  if (!doc) {
    throw new ApiError(404, 'Booking not found');
  }
  const [result] = await enrichAdminBookings([doc], true);
  if (!result) {
    throw new ApiError(404, 'Booking not found');
  }
  return result;
}
