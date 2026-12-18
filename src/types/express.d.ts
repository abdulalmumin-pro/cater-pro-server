export type Role = 'admin' | 'manager' | 'customer';

export interface AuthUser {
  id: string;
  email: string;
  role: Role;
  isActive: boolean;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}
