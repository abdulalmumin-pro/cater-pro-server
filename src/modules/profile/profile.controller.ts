import type { Request, Response } from 'express';
import type { AuthUser } from '../../types/express';
import { ApiError } from '../../utils/ApiError';
import type { UpdateProfileInput } from './profile.schema';
import * as profileService from './profile.service';

function getUser(req: Request): AuthUser {
  if (!req.user) {
    throw new ApiError(401, 'Unauthorized');
  }

  return req.user;
}

export const getProfile = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const profile = await profileService.getProfile(getUser(req));

  res.status(200).json({
    success: true,
    data: profile,
  });
};

export const updateProfile = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const profile = await profileService.updateProfile(
    getUser(req),
    req.body as UpdateProfileInput,
  );

  res.status(200).json({
    success: true,
    message: 'Profile updated successfully',
    data: profile,
  });
};
