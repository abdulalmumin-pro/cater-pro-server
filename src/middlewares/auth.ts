import type { JWTVerifyGetKey } from 'jose' with { 'resolution-mode': 'import' };
import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env';
import type { AuthUser, Role } from '../types/express';

const authUrl = env.authUrl.replace(/\/$/, '');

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

    if (payload.isActive === false) {
      res.status(403).json({ success: false, message: 'Account is inactive' });
      return;
    }

    req.user = {
      id: String(payload.id ?? ''),
      email: String(payload.email ?? ''),
      role: payload.role as Role,
      isActive: payload.isActive !== false,
    } satisfies AuthUser;

    next();
  } catch {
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
