import type { NextFunction, Request, Response } from 'express';
import {
  MongoNetworkError,
  MongoServerSelectionError,
} from 'mongodb';
import { env } from '../config/env';
import { ApiError } from '../utils/ApiError';

const isMongoConnectivityError = (err: unknown): boolean =>
  err instanceof MongoNetworkError || err instanceof MongoServerSelectionError;

export const errorHandler = (
  err: unknown,
  _req: Request,
  res: Response,
  next: NextFunction,
): void => {
  if (res.headersSent) {
    next(err);
    return;
  }

  const connectivityFailure = isMongoConnectivityError(err);
  const statusCode = err instanceof ApiError ? err.statusCode : connectivityFailure ? 503 : 500;
  const message =
    err instanceof ApiError
      ? err.message
      : statusCode === 503
        ? 'Database temporarily unavailable. Please try again shortly.'
        : statusCode >= 500 && env.nodeEnv === 'production'
          ? 'Internal server error'
          : err instanceof Error
            ? err.message
            : 'Internal server error';

  res.status(statusCode).json({
    success: false,
    message,
  });
};
