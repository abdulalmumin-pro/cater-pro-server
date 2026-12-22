import { ObjectId, type Collection, type Document } from 'mongodb';
import { getAuthDb, getDb } from '../../config/db';
import type { AuthUser, Role } from '../../types/express';
import { ApiError } from '../../utils/ApiError';
import type { UpdateProfileInput } from './profile.schema';

const USERS_COLLECTION = 'user';
const MANAGERS_COLLECTION = 'managers';

export interface Profile {
  id: string;
  name: string;
  email: string;
  phone: string;
  image: string;
  role: Role;
  businessName?: string;
  businessDescription?: string;
  address?: string;
  businessImage?: string;
}

function users(): Collection<Document> {
  return getAuthDb().collection<Document>(USERS_COLLECTION);
}

function managers(): Collection<Document> {
  return getDb().collection<Document>(MANAGERS_COLLECTION);
}

function readString(doc: Document | null, key: string): string {
  const value = doc?.[key];
  return typeof value === 'string' ? value.trim() : '';
}

function stringifyId(value: unknown): string | undefined {
  if (value instanceof ObjectId) return value.toHexString();
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed ? trimmed : undefined;
  }
  return undefined;
}

function userLookupFilter(id: string): Document {
  const conditions: Document[] = [{ _id: id }, { id }];

  if (ObjectId.isValid(id)) {
    conditions.push({ _id: new ObjectId(id) });
  }

  return { $or: conditions };
}

function managerLookupFilter(id: string): Document {
  const conditions: Document[] = [{ _id: id }, { id }, { userId: id }];

  if (ObjectId.isValid(id)) {
    const objectId = new ObjectId(id);
    conditions.push({ _id: objectId }, { userId: objectId });
  }

  return { $or: conditions };
}

async function findUserRecord(id: string): Promise<Document | null> {
  return users().findOne(userLookupFilter(id));
}

async function findManagerRecord(id: string): Promise<Document | null> {
  return managers().findOne(managerLookupFilter(id));
}

export async function getProfile(actor: AuthUser): Promise<Profile> {
  const [userDoc, managerDoc] = await Promise.all([
    findUserRecord(actor.id),
    actor.role === 'manager'
      ? findManagerRecord(actor.id)
      : Promise.resolve(null),
  ]);

  const profile: Profile = {
    id: actor.id || stringifyId(userDoc?._id) || '',
    name: readString(userDoc, 'name') || readString(managerDoc, 'name'),
    email:
      readString(userDoc, 'email') ||
      readString(managerDoc, 'email') ||
      actor.email,
    phone: readString(userDoc, 'phone') || readString(managerDoc, 'phone'),
    image:
      readString(userDoc, 'image') ||
      readString(managerDoc, 'image') ||
      readString(managerDoc, 'avatar'),
    role: actor.role,
  };

  if (actor.role === 'manager') {
    profile.businessName =
      readString(managerDoc, 'businessName') ||
      readString(userDoc, 'businessName');
    profile.businessDescription =
      readString(managerDoc, 'businessDescription') ||
      readString(userDoc, 'businessDescription');
    profile.address =
      readString(managerDoc, 'address') || readString(userDoc, 'address');
    profile.businessImage =
      readString(managerDoc, 'businessImage') ||
      readString(userDoc, 'businessImage');
  }

  return profile;
}

export async function updateProfile(
  actor: AuthUser,
  input: UpdateProfileInput,
): Promise<Profile> {
  const businessFields = [
    'businessName',
    'businessDescription',
    'address',
    'businessImage',
  ] as const;
  const hasBusinessField = businessFields.some(
    (field) => input[field] !== undefined,
  );

  if (hasBusinessField && actor.role !== 'manager') {
    throw new ApiError(403, 'Only managers can update business profile fields');
  }

  const now = new Date();
  const baseUpdates: Document = {};

  if (input.name !== undefined) baseUpdates.name = input.name;
  if (input.image !== undefined) baseUpdates.image = input.image;
  if (input.phone !== undefined) baseUpdates.phone = input.phone;

  if (Object.keys(baseUpdates).length > 0) {
    await users().updateOne(
      userLookupFilter(actor.id),
      {
        $set: { ...baseUpdates, updatedAt: now },
        $setOnInsert: {
          id: actor.id,
          email: actor.email,
          createdAt: now,
        },
      },
      { upsert: true },
    );
  }

  if (actor.role === 'manager') {
    const managerUpdates: Document = {};

    if (input.name !== undefined) managerUpdates.name = input.name;
    if (input.image !== undefined) managerUpdates.image = input.image;
    if (input.phone !== undefined) managerUpdates.phone = input.phone;
    if (input.businessName !== undefined) {
      managerUpdates.businessName = input.businessName;
    }
    if (input.businessDescription !== undefined) {
      managerUpdates.businessDescription = input.businessDescription;
    }
    if (input.address !== undefined) managerUpdates.address = input.address;
    if (input.businessImage !== undefined) {
      managerUpdates.businessImage = input.businessImage;
    }

    if (Object.keys(managerUpdates).length > 0) {
      const existing = await findManagerRecord(actor.id);

      if (existing) {
        await managers().updateOne(
          { _id: existing._id },
          {
            $set: {
              ...managerUpdates,
              userId: actor.id,
              role: 'manager',
              updatedAt: now,
            },
          },
        );
      } else {
        await managers().updateOne(
          { userId: actor.id },
          {
            $set: {
              ...managerUpdates,
              userId: actor.id,
              id: actor.id,
              role: 'manager',
              updatedAt: now,
            },
            $setOnInsert: {
              email: actor.email,
              createdAt: now,
            },
          },
          { upsert: true },
        );
      }
    }
  }

  return getProfile(actor);
}
