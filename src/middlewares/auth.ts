import type { NextFunction, Request, Response } from 'express';
import type { AuthUser, Role } from '../types/express';

const DEV_USER: AuthUser = {
  id: 'dev-user',
  name: 'Dev User',
  email: 'dev@caterpro.local',
  role: 'admin',
};

// TODO(manual): replace with real BetterAuth/JWT verification.
export const verifyJWT = (req: Request, _res: Response, next: NextFunction): void => {
  req.user = DEV_USER;
  next();
};

// TODO(manual): enforce role checks against the authenticated user.
export const requireRole = (..._roles: Role[]) => {
  return (req: Request, _res: Response, next: NextFunction): void => {
    req.user = DEV_USER;
    next();
  };
};
