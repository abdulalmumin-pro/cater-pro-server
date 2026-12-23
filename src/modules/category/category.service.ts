import { ObjectId, type Collection, type WithId } from 'mongodb';
import { getDb } from '../../config/db';
import { ApiError } from '../../utils/ApiError';
import type { CreateCategoryInput, UpdateCategoryInput } from './category.schema';

export interface Category {
  name: string;
  slug: string;
  description: string;
  image: string;
  createdAt: Date;
}

export type CategoryWithId = WithId<Category>;

const CATEGORIES_COLLECTION = 'categories';
const PACKAGES_COLLECTION = 'packages';

function categories(): Collection<Category> {
  return getDb().collection<Category>(CATEGORIES_COLLECTION);
}

let slugIndexPromise: Promise<string> | null = null;

function ensureSlugIndex(): Promise<string> {
  if (!slugIndexPromise) {
    slugIndexPromise = categories()
      .createIndex({ slug: 1 }, { unique: true })
      .catch((error: unknown) => {
        slugIndexPromise = null;
        throw error;
      });
  }

  return slugIndexPromise;
}

function toObjectId(id: string): ObjectId {
  if (!ObjectId.isValid(id)) {
    throw new ApiError(400, 'Invalid category id');
  }

  return new ObjectId(id);
}

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: number }).code === 11000
  );
}

export async function listCategories(): Promise<CategoryWithId[]> {
  return categories().find().sort({ createdAt: -1 }).toArray();
}

export async function createCategory(input: CreateCategoryInput): Promise<CategoryWithId> {
  await ensureSlugIndex();

  const existing = await categories().findOne(
    { slug: input.slug },
    { projection: { _id: 1 } },
  );

  if (existing) {
    throw new ApiError(409, 'A category with this slug already exists');
  }

  const category: Category = {
    name: input.name,
    slug: input.slug,
    description: input.description ?? '',
    image: input.image ?? '',
    createdAt: new Date(),
  };

  try {
    const { insertedId } = await categories().insertOne(category);
    return { ...category, _id: insertedId };
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw new ApiError(409, 'A category with this slug already exists');
    }

    throw error;
  }
}

export async function updateCategory(
  id: string,
  input: UpdateCategoryInput,
): Promise<CategoryWithId> {
  await ensureSlugIndex();

  const _id = toObjectId(id);

  if (input.slug !== undefined) {
    const existing = await categories().findOne(
      { slug: input.slug, _id: { $ne: _id } },
      { projection: { _id: 1 } },
    );

    if (existing) {
      throw new ApiError(409, 'A category with this slug already exists');
    }
  }

  const updates: Partial<Category> = {};

  if (input.name !== undefined) updates.name = input.name;
  if (input.slug !== undefined) updates.slug = input.slug;
  if (input.description !== undefined) updates.description = input.description;
  if (input.image !== undefined) updates.image = input.image;

  try {
    const result = await categories().updateOne({ _id }, { $set: updates });

    if (result.matchedCount === 0) {
      throw new ApiError(404, 'Category not found');
    }
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw new ApiError(409, 'A category with this slug already exists');
    }

    throw error;
  }

  const updated = await categories().findOne({ _id });

  if (!updated) {
    throw new ApiError(404, 'Category not found');
  }

  return updated;
}

export async function deleteCategory(id: string): Promise<CategoryWithId> {
  const _id = toObjectId(id);

  const category = await categories().findOne({ _id });

  if (!category) {
    throw new ApiError(404, 'Category not found');
  }

  const usedByPackage = await getDb()
    .collection(PACKAGES_COLLECTION)
    .findOne(
      { $or: [{ categoryId: _id }, { category: _id }] },
      { projection: { _id: 1 } },
    );

  if (usedByPackage) {
    throw new ApiError(409, 'Category is used by a package and cannot be deleted');
  }

  await categories().deleteOne({ _id });

  return category;
}
