import type { ZodType } from 'zod';
import type { RequestHandler } from 'express';
import { ApiError } from '../utils/ApiError';

export const validate = (schema: ZodType): RequestHandler => {
  return (req, _res, next) => {
    const result = schema.safeParse(req.body);

    if (!result.success) {
      const message = result.error.issues
        .map((issue) => {
          const path = issue.path.join('.');
          return path ? `${path}: ${issue.message}` : issue.message;
        })
        .join(', ');

      next(new ApiError(400, message));
      return;
    }

    req.body = result.data;
    next();
  };
};
