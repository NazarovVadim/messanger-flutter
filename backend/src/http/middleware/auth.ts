import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';

export type AuthedUser = {
  id: string;
  email?: string;
};

export type AuthedRequest = Request & { user?: AuthedUser };

function getBearerToken(req: Request): string | null {
  const header = req.header('authorization');
  if (!header) return null;
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match?.[1] ?? null;
}

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const token = getBearerToken(req);
  if (!token) {
    return res.status(401).json({ error: { code: 'UNAUTHENTICATED', message: 'Missing token' } });
  }

  const secret = process.env.JWT_ACCESS_SECRET;
  if (!secret) {
    return res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'JWT secret not configured' } });
  }

  try {
    const payload = jwt.verify(token, secret) as { sub?: string; email?: string };
    if (!payload.sub) {
      return res.status(401).json({ error: { code: 'UNAUTHENTICATED', message: 'Invalid token' } });
    }
    req.user = { id: payload.sub, email: payload.email };
    return next();
  } catch {
    return res.status(401).json({ error: { code: 'UNAUTHENTICATED', message: 'Invalid token' } });
  }
}

