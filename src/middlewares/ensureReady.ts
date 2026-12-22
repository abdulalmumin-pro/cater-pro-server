import type { NextFunction, Request, Response } from 'express';
import { ensureAppReady } from '../config/ready';
import { ApiError } from '../utils/ApiError';

/**
 * Ensures the database connection and startup indexes are ready before
 * handling API requests. This prevents cold-start 404/504 responses on
 * serverless platforms.
 */
export const ensureReady = async (
  _req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    await ensureAppReady();
    next();
  } catch (error) {
    console.error('Application readiness check failed:', error);
    next(new ApiError(503, 'Service temporarily unavailable. Please try again.'));
  }
};
