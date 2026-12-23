import { ObjectId, type Collection, type WithId } from 'mongodb';
import { getDb } from '../../config/db';
import { ApiError } from '../../utils/ApiError';

export interface Notification {
  userId: string;
  message: string;
  type: string;
  read: boolean;
  createdAt: Date;
}

export type NotificationWithId = WithId<Notification>;

export interface CreateNotificationInput {
  userId: string;
  message: string;
  type: string;
}

const NOTIFICATIONS_COLLECTION = 'notifications';
const NOTIFICATION_LIST_LIMIT = 100;

function notifications(): Collection<Notification> {
  return getDb().collection<Notification>(NOTIFICATIONS_COLLECTION);
}

let indexesPromise: Promise<string[]> | null = null;

function ensureNotificationIndexes(): Promise<string[]> {
  if (!indexesPromise) {
    indexesPromise = Promise.all([
      notifications().createIndex({ userId: 1, createdAt: -1 }),
      notifications().createIndex({ userId: 1, read: 1 }),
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

export async function createNotification(
  input: CreateNotificationInput,
): Promise<NotificationWithId> {
  const userId = input.userId.trim();
  const message = input.message.trim();
  const type = input.type.trim();

  if (!userId || !message || !type) {
    throw new ApiError(
      400,
      'Notification userId, message and type are required',
    );
  }

  await ensureNotificationIndexes();

  const notification: Notification = {
    userId,
    message,
    type,
    read: false,
    createdAt: new Date(),
  };

  const { insertedId } = await notifications().insertOne(notification);

  return { ...notification, _id: insertedId };
}

export async function listNotifications(
  userId: string,
): Promise<NotificationWithId[]> {
  await ensureNotificationIndexes();

  return notifications()
    .find({ userId })
    .sort({ createdAt: -1 })
    .limit(NOTIFICATION_LIST_LIMIT)
    .toArray();
}

export async function markAllNotificationsRead(
  userId: string,
): Promise<number> {
  await ensureNotificationIndexes();

  const result = await notifications().updateMany(
    { userId, read: false },
    { $set: { read: true } },
  );

  return result.modifiedCount;
}

export async function markNotificationRead(
  userId: string,
  notificationId: string,
): Promise<NotificationWithId> {
  await ensureNotificationIndexes();

  const _id = toObjectId(notificationId, 'notification');
  const notification = await notifications().findOne({ _id });

  if (!notification) {
    throw new ApiError(404, 'Notification not found');
  }

  if (notification.userId !== userId) {
    throw new ApiError(403, 'You do not have access to this notification');
  }

  if (notification.read) {
    return notification;
  }

  const updated = await notifications().findOneAndUpdate(
    { _id, userId },
    { $set: { read: true } },
    { returnDocument: 'after' },
  );

  if (!updated) {
    throw new ApiError(409, 'Notification could not be updated');
  }

  return updated;
}
