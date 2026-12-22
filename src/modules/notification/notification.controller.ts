import type { Request, Response } from 'express';
import type { AuthUser } from '../../types/express';
import { ApiError } from '../../utils/ApiError';
import * as notificationService from './notification.service';

export const markAllNotificationsRead = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const modifiedCount = await notificationService.markAllNotificationsRead(
    getUser(req).id,
  );

  res.status(200).json({
    success: true,
    message: 'All notifications marked as read.',
    data: { modifiedCount },
  });
};

function getUser(req: Request): AuthUser {
  if (!req.user) {
    throw new ApiError(401, 'Unauthorized');
  }

  return req.user;
}

function getParam(req: Request, name: string): string {
  const value = req.params[name];
  return Array.isArray(value) ? (value[0] ?? '') : value;
}

export const listNotifications = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const notifications = await notificationService.listNotifications(
    getUser(req).id,
  );

  res.status(200).json({
    success: true,
    data: notifications,
  });
};

export const markNotificationRead = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const notification = await notificationService.markNotificationRead(
    getUser(req).id,
    getParam(req, 'id'),
  );

  res.status(200).json({
    success: true,
    data: notification,
  });
};
