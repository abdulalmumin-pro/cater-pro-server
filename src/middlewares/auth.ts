import type { JWTVerifyGetKey } from 'jose' with { 'resolution-mode': 'import' };
import type { NextFunction, Request, Response } from 'express';
import { ObjectId, type Document } from 'mongodb';
import { getAuthDb } from '../config/db';
import { env } from '../config/env';
import type { AuthUser, Role } from '../types/express';

const authUrl = env.authUrl.replace(/\/$/, '');
const VALID_ROLES: readonly Role[] = ['admin', 'manager', 'customer'];

type JoseModule = typeof import('jose', { with: { 'resolution-mode': 'import' } });

let josePromise: Promise<JoseModule> | null = null;
let jwksPromise: Promise<JWTVerifyGetKey> | null = null;

function loadJose(): Promise<JoseModule> {
  if (!josePromise) {
    // jose is ESM-only; load it dynamically from this CommonJS project.
    josePromise = import('jose');
  }

  return josePromise;
}

async function getJwks(): Promise<JWTVerifyGetKey> {
  if (!jwksPromise) {
    jwksPromise = loadJose().then(({ createRemoteJWKSet }) =>
      createRemoteJWKSet(new URL(`${authUrl}/api/auth/jwks`)),
    );
  }

  return jwksPromise;
}

async function findAuthAccount(userId: string): Promise<Document | null> {
  if (!userId) return null;

  const conditions: Document[] = [{ _id: userId }, { id: userId }];
  if (ObjectId.isValid(userId)) {
    conditions.push({ _id: new ObjectId(userId) });
  }

  return getAuthDb()
    .collection<Document>('user')
    .findOne(
      { $or: conditions },
      { projection: { role: 1, isActive: 1 } },
    );
}

export const verifyJWT = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authorization = req.headers.authorization;

  if (!authorization?.startsWith('Bearer ')) {
    res.status(401).json({ success: false, message: 'Unauthorized' });
    return;
  }

  const token = authorization.slice('Bearer '.length).trim();

  if (!token) {
    res.status(401).json({ success: false, message: 'Unauthorized' });
    return;
  }

  try {
    const { jwtVerify } = await loadJose();
    const { payload } = await jwtVerify(token, await getJwks(), {
      issuer: authUrl,
      audience: authUrl,
    });

    const userId = typeof payload.id === 'string' ? payload.id.trim() : '';
    if (!userId) {
      res.status(401).json({ success: false, message: 'Invalid or expired token' });
      return;
    }

    if (payload.isActive === false) {
      res.status(403).json({ success: false, message: 'Account is inactive' });
      return;
    }

    const tokenRole = payload.role as Role;
    let role: Role = VALID_ROLES.includes(tokenRole) ? tokenRole : 'customer';
    let isActive = true;

    // Keep deactivation and role changes effective immediately instead of
    // waiting for the current token to expire.
    const account = await findAuthAccount(userId);
    if (account) {
      if (account.isActive === false) {
        res.status(403).json({ success: false, message: 'Account is inactive' });
        return;
      }
      if (
        typeof account.role === 'string' &&
        VALID_ROLES.includes(account.role as Role)
      ) {
        role = account.role as Role;
      }
    }

    req.user = {
      id: userId,
      email: String(payload.email ?? ''),
      role,
      isActive,
    } satisfies AuthUser;

    next();
  } catch (error) {
    console.error('JWT verification failed:', error);
    res.status(401).json({ success: false, message: 'Invalid or expired token' });
  }
};

export const requireRole = (...roles: Role[]) => {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    if (!roles.includes(req.user.role)) {
      res.status(403).json({ success: false, message: 'Forbidden' });
      return;
    }

    next();
  };
};
