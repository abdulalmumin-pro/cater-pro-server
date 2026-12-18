import {
  ObjectId,
  type Collection,
  type UpdateFilter,
  type WithId,
} from 'mongodb';
import { getDb } from '../../config/db';
import { ApiError } from '../../utils/ApiError';
import type {
  CreateMenuItemInput,
  CreatePackageInput,
  FoodCategory,
  MenuItemInput,
  UpdateMenuItemInput,
  UpdatePackageInput,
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

const PACKAGES_COLLECTION = 'packages';
const CATEGORIES_COLLECTION = 'categories';
const BOOKINGS_COLLECTION = 'bookings';

function packages(): Collection<Package> {
  return getDb().collection<Package>(PACKAGES_COLLECTION);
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
      { $or: [{ packageId: pkg._id }, { package: pkg._id }] },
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
