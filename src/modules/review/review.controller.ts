import type { Request, Response } from 'express';
import type { AuthUser } from '../../types/express';
import { ApiError } from '../../utils/ApiError';
import {
  listReviewsQuerySchema,
  type CreateReviewInput,
  type ListReviewsQuery,
} from './review.schema';
import * as reviewService from './review.service';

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

function parseListQuery(query: unknown): ListReviewsQuery {
  const result = listReviewsQuerySchema.safeParse(query);

  if (!result.success) {
    const message = result.error.issues
      .map((issue) => {
        const path = issue.path.join('.');
        return path ? `${path}: ${issue.message}` : issue.message;
      })
      .join(', ');

    throw new ApiError(400, message);
  }

  return result.data;
}

export const createReview = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const review = await reviewService.createReview(
    getUser(req),
    req.body as CreateReviewInput,
  );

  res.status(201).json({
    success: true,
    data: review,
  });
};

export const listReviews = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const { packageId } = parseListQuery(req.query);
  const reviews = await reviewService.listLatestReviews(packageId);

  res.status(200).json({
    success: true,
    data: reviews,
  });
};

export const listPackageReviews = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const reviews = await reviewService.listPackageReviews(getParam(req, 'id'));

  res.status(200).json({
    success: true,
    data: reviews,
  });
};
