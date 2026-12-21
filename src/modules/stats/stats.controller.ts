import type { Request, Response } from 'express';
import type { AuthUser } from '../../types/express';
import { ApiError } from '../../utils/ApiError';
import * as statsService from './stats.service';

function getUser(req: Request): AuthUser {
  if (!req.user) {
    throw new ApiError(401, 'Unauthorized');
  }

  return req.user;
}

export const getAdminStats = async (
  _req: Request,
  res: Response,
): Promise<void> => {
  const stats = await statsService.getAdminStats();

  res.status(200).json({
    success: true,
    data: stats,
  });
};

export const getManagerStats = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const stats = await statsService.getManagerStats(getUser(req).id);

  res.status(200).json({
    success: true,
    data: stats,
  });
};

export const getCustomerStats = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const stats = await statsService.getCustomerStats(getUser(req).id);

  res.status(200).json({
    success: true,
    data: stats,
  });
};
