import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';
import { getOrCreateUser } from '../db/queries.ts';

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  adminDbUser?: {
    id: number;
    uid: string;
    email: string;
    displayName: string;
    role: string;
  };
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Authentication required. Missing token.' });
    return;
  }

  try {
    req.user = await adminAuth.verifyIdToken(token);
    next();
    return;
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error);
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    return;
  }
};

export const requireAdmin = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  await requireAuth(req, res, async () => {
    try {
      const decoded = req.user;
      if (!decoded) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const { user } = await getOrCreateUser(
        decoded.uid,
        decoded.email ?? '',
        Boolean(decoded.email_verified),
        decoded.name ?? '',
        decoded.picture ?? '',
        {
          authProvider: decoded.firebase?.sign_in_provider || 'google.com',
        },
      );
      if (user.role !== 'admin') {
        res.status(403).json({ error: 'Super Admin access required. This route is restricted to platform owners.' });
        return;
      }
      req.adminDbUser = {
        id: user.id,
        uid: user.uid,
        email: user.email,
        displayName: user.displayName,
        role: user.role,
      };
      next();
    } catch (error) {
      console.error('Admin verification error:', error);
      res.status(500).json({ error: 'Unable to verify administrator permissions.' });
    }
  });
};
