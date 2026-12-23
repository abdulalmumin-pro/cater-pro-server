import {
  ObjectId,
  type Collection,
  type Document,
  type Filter,
  type FilterOperators,
  type Sort,
  type UpdateFilter,
  type WithId,
} from 'mongodb';
import { getAuthDb, getDb } from '../../config/db';
import { ApiError } from '../../utils/ApiError';
import {
  listPackagesQuerySchema,
  type CreateMenuItemInput,
  type CreatePackageInput,
  type FoodCategory,
  type MenuItemInput,
  type UpdateMenuItemInput,
  type UpdatePackageInput,
} from './package.schema';

export interface MenuItem {
  _id: ObjectId;
  name: string;
  image?: string;
  description: string;
  foodCategory: FoodCategory;
}

export interface Package {
  managerId: string;
  name: string;
  description: string;
  categoryId: ObjectId;
  image: string;
  pricePerPerson: number;
  minGuests: number;
  additionalInfo: string;
  isActive: boolean;
  isFeatured: boolean;
  isDeleted: boolean;
  menuItems: MenuItem[];
  createdAt: Date;
  updatedAt: Date;
}

export type PackageWithId = WithId<Package>;

export interface DeletePackageResult {
  softDeleted: boolean;
}

export interface PublicPackageListResult {
  data: PackageWithId[];
  total: number;
  page: number;
  totalPages: number;
}

export type PublicPackageDetail = PackageWithId & {
  manager: Record<string, unknown> | null;
};

const PACKAGES_COLLECTION = 'packages';
const CATEGORIES_COLLECTION = 'categories';
const BOOKINGS_COLLECTION = 'bookings';
const MANAGER_APP_COLLECTIONS = ['managers', 'users'];

function packages(): Collection<Package> {
  return getDb().collection<Package>(PACKAGES_COLLECTION);
}

let indexesPromise: Promise<string[]> | null = null;

export async function ensurePackageIndexes(): Promise<string[]> {
  if (!indexesPromise) {
    indexesPromise = Promise.all([
      packages().createIndex({ name: 1 }),
      packages().createIndex({ categoryId: 1 }),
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

async function assertCategoryExists(categoryId: ObjectId): Promise<void> {
  const category = await getDb()
    .collection(CATEGORIES_COLLECTION)
    .findOne({ _id: categoryId }, { projection: { _id: 1 } });

  if (!category) {
    throw new ApiError(400, 'Category not found');
  }
}

function buildMenuItem(input: MenuItemInput): MenuItem {
  const item: MenuItem = {
    _id: input._id ? new ObjectId(input._id) : new ObjectId(),
    name: input.name,
    description: input.description,
    foodCategory: input.foodCategory,
  };

  if (input.image !== undefined) {
    item.image = input.image;
  }

  return item;
}

async function findOwnedPackage(
  managerId: string,
  packageId: string,
): Promise<PackageWithId> {
  const _id = toObjectId(packageId, 'package');
  const pkg = await packages().findOne({ _id });

  if (!pkg || pkg.isDeleted) {
    throw new ApiError(404, 'Package not found');
  }

  if (pkg.managerId !== managerId) {
    throw new ApiError(403, 'You do not own this package');
  }

  return pkg;
}

export async function createPackage(
  managerId: string,
  input: CreatePackageInput,
): Promise<PackageWithId> {
  await ensurePackageIndexes();

  const categoryId = new ObjectId(input.categoryId);
  await assertCategoryExists(categoryId);

  const now = new Date();
  const pkg: Package = {
    managerId,
    name: input.name,
    description: input.description ?? '',
    categoryId,
    image: input.image ?? '',
    pricePerPerson: input.pricePerPerson,
    minGuests: input.minGuests,
    additionalInfo: input.additionalInfo ?? '',
    isActive: input.isActive ?? true,
    isFeatured: input.isFeatured ?? false,
    isDeleted: false,
    menuItems: (input.menuItems ?? []).map(buildMenuItem),
    createdAt: now,
    updatedAt: now,
  };

  const { insertedId } = await packages().insertOne(pkg);

  return { ...pkg, _id: insertedId };
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function formatZodIssues(
  issues: Array<{ path: PropertyKey[]; message: string }>,
): string {
  return issues
    .map((issue) => {
      const path = issue.path.join('.');
      return path ? `${path}: ${issue.message}` : issue.message;
    })
    .join(', ');
}

async function resolveCategoryId(category: string): Promise<ObjectId | null> {
  if (ObjectId.isValid(category)) {
    return new ObjectId(category);
  }

  const doc = await getDb()
    .collection(CATEGORIES_COLLECTION)
    .findOne(
      { $or: [{ slug: category }, { name: category }] },
      { projection: { _id: 1 } },
    );

  return doc ? (doc._id as ObjectId) : null;
}

async function findManagerInfo(
  managerId: string,
): Promise<Record<string, unknown> | null> {
  const conditions: Record<string, unknown>[] = [
    { _id: managerId },
    { id: managerId },
    { userId: managerId },
  ];

  if (ObjectId.isValid(managerId)) {
    const objectId = new ObjectId(managerId);
    conditions.push({ _id: objectId }, { userId: objectId });
  }

  const query = { $or: conditions };
  const projection = {
    _id: 1,
    name: 1,
    email: 1,
    phone: 1,
    image: 1,
    avatar: 1,
    businessName: 1,
    businessDescription: 1,
    address: 1,
    city: 1,
    area: 1,
    website: 1,
    role: 1,
  };

  const db = getDb();
  for (const collectionName of MANAGER_APP_COLLECTIONS) {
    const manager = await db
      .collection(collectionName)
      .findOne(query, { projection });

    if (manager) {
      return manager as Record<string, unknown>;
    }
  }

  const authConditions: Filter<Document>[] = [{ id: managerId }];

  if (ObjectId.isValid(managerId)) {
    const objectId = new ObjectId(managerId);
    authConditions.push({ _id: objectId }, { userId: objectId });
  } else {
    authConditions.push({ _id: managerId as unknown as ObjectId });
  }

  const authUser = await getAuthDb()
    .collection('user')
    .findOne({ $or: authConditions }, { projection });

  return (authUser as Record<string, unknown> | null) ?? null;
}

export async function listPublicPackages(
  rawQuery: unknown,
): Promise<PublicPackageListResult> {
  const parsedQuery = listPackagesQuerySchema.safeParse(rawQuery);

  if (!parsedQuery.success) {
    throw new ApiError(400, formatZodIssues(parsedQuery.error.issues));
  }

  await ensurePackageIndexes();

  const { search, category, minPrice, maxPrice, sort, page, limit } =
    parsedQuery.data;

  const filter: Filter<Package> = {
    isActive: true,
    isDeleted: { $ne: true },
  };

  if (search) {
    filter.name = { $regex: escapeRegExp(search), $options: 'i' };
  }

  if (category) {
    const categoryId = await resolveCategoryId(category);

    if (!categoryId) {
      return { data: [], total: 0, page, totalPages: 0 };
    }

    filter.categoryId = categoryId;
  }

  if (minPrice !== undefined || maxPrice !== undefined) {
    const priceFilter: FilterOperators<number> = {};

    if (minPrice !== undefined) priceFilter.$gte = minPrice;
    if (maxPrice !== undefined) priceFilter.$lte = maxPrice;

    filter.pricePerPerson = priceFilter;
  }

  const sortOptions: Record<string, Sort> = {
    price_asc: { pricePerPerson: 1 },
    price_desc: { pricePerPerson: -1 },
    newest: { createdAt: -1 },
  };

  const [data, total] = await Promise.all([
    packages()
      .find(filter)
      .sort(sortOptions[sort])
      .skip((page - 1) * limit)
      .limit(limit)
      .toArray(),
    packages().countDocuments(filter),
  ]);

  return {
    data,
    total,
    page,
    totalPages: Math.ceil(total / limit),
  };
}

export async function listFeaturedPackages(): Promise<PackageWithId[]> {
  await ensurePackageIndexes();

  return packages()
    .find({ isActive: true, isDeleted: { $ne: true }, isFeatured: true })
    .sort({ createdAt: -1 })
    .limit(6)
    .toArray();
}

export async function getPublicPackage(
  packageId: string,
): Promise<PublicPackageDetail> {
  const _id = toObjectId(packageId, 'package');
  const pkg = await packages().findOne({
    _id,
    isActive: true,
    isDeleted: { $ne: true },
  });

  if (!pkg) {
    throw new ApiError(404, 'Package not found');
  }

  const manager = await findManagerInfo(pkg.managerId);

  return { ...pkg, manager };
}

export async function listOwnedPackages(
  managerId: string,
): Promise<PackageWithId[]> {
  return packages()
    .find({ managerId, isDeleted: { $ne: true } })
    .sort({ createdAt: -1 })
    .toArray();
}

export async function getOwnedPackage(
  managerId: string,
  packageId: string,
): Promise<PackageWithId> {
  return findOwnedPackage(managerId, packageId);
}

export async function updateOwnedPackage(
  managerId: string,
  packageId: string,
  input: UpdatePackageInput,
): Promise<PackageWithId> {
  const pkg = await findOwnedPackage(managerId, packageId);
  const updates: Partial<Package> = {};

  if (input.name !== undefined) updates.name = input.name;
  if (input.description !== undefined) updates.description = input.description;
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
    await assertCategoryExists(categoryId);
    updates.categoryId = categoryId;
  }

  if (input.menuItems !== undefined) {
    updates.menuItems = input.menuItems.map(buildMenuItem);
  }

  updates.updatedAt = new Date();

  await packages().updateOne(
    { _id: pkg._id, managerId },
    { $set: updates },
  );

  const updated = await packages().findOne({ _id: pkg._id });

  if (!updated) {
    throw new ApiError(404, 'Package not found');
  }

  return updated;
}

export async function addMenuItem(
  managerId: string,
  packageId: string,
  input: CreateMenuItemInput,
): Promise<PackageWithId> {
  const pkg = await findOwnedPackage(managerId, packageId);

  const item: MenuItem = {
    _id: new ObjectId(),
    name: input.name,
    description: input.description,
    foodCategory: input.foodCategory,
  };

  if (input.image !== undefined) {
    item.image = input.image;
  }

  await packages().updateOne(
    { _id: pkg._id, managerId },
    {
      $push: { menuItems: item },
      $set: { updatedAt: new Date() },
    },
  );

  const updated = await packages().findOne({ _id: pkg._id });

  if (!updated) {
    throw new ApiError(404, 'Package not found');
  }

  return updated;
}

export async function updateMenuItem(
  managerId: string,
  packageId: string,
  menuItemId: string,
  input: UpdateMenuItemInput,
): Promise<PackageWithId> {
  const pkg = await findOwnedPackage(managerId, packageId);
  const itemId = toObjectId(menuItemId, 'menu item');

  const existing = pkg.menuItems.find((item) => item._id.equals(itemId));

  if (!existing) {
    throw new ApiError(404, 'Menu item not found');
  }

  const updates: Record<string, unknown> = { updatedAt: new Date() };

  if (input.name !== undefined) {
    updates['menuItems.$[item].name'] = input.name;
  }
  if (input.image !== undefined) {
    updates['menuItems.$[item].image'] = input.image;
  }
  if (input.description !== undefined) {
    updates['menuItems.$[item].description'] = input.description;
  }
  if (input.foodCategory !== undefined) {
    updates['menuItems.$[item].foodCategory'] = input.foodCategory;
  }

  await packages().updateOne(
    { _id: pkg._id, managerId },
    { $set: updates } as UpdateFilter<Package>,
    { arrayFilters: [{ 'item._id': itemId }] },
  );

  const updated = await packages().findOne({ _id: pkg._id });

  if (!updated) {
    throw new ApiError(404, 'Package not found');
  }

  return updated;
}

export async function removeMenuItem(
  managerId: string,
  packageId: string,
  menuItemId: string,
): Promise<PackageWithId> {
  const pkg = await findOwnedPackage(managerId, packageId);
  const itemId = toObjectId(menuItemId, 'menu item');

  const exists = pkg.menuItems.some((item) => item._id.equals(itemId));

  if (!exists) {
    throw new ApiError(404, 'Menu item not found');
  }

  await packages().updateOne(
    { _id: pkg._id, managerId },
    {
      $pull: { menuItems: { _id: itemId } },
      $set: { updatedAt: new Date() },
    } as UpdateFilter<Package>,
  );

  const updated = await packages().findOne({ _id: pkg._id });

  if (!updated) {
    throw new ApiError(404, 'Package not found');
  }

  return updated;
}

export async function deleteOwnedPackage(
  managerId: string,
  packageId: string,
): Promise<DeletePackageResult> {
  const pkg = await findOwnedPackage(managerId, packageId);

  const hasBookings = await getDb()
    .collection(BOOKINGS_COLLECTION)
    .findOne(
      {
        $or: [
          { packageId: pkg._id },
          { package: pkg._id },
          { 'packageSnapshot.packageId': pkg._id },
        ],
      },
      { projection: { _id: 1 } },
    );

  if (hasBookings) {
    await packages().updateOne(
      { _id: pkg._id, managerId },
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

  await packages().deleteOne({ _id: pkg._id, managerId });

  return { softDeleted: false };
}
