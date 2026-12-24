import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import User, { type Role, type UserDoc } from '../models/User';
import { HttpError } from '../utils/http';

export interface AuthRequest extends Request {
  user?: UserDoc;
}

interface TokenPayload {
  sub: string;
  tv: number;
  iat: number;
  // Set for demo accounts
  demo?: true;
}

/** An aging token is replaced by a new one via this header; the client stores it */
export const RENEWED_TOKEN_HEADER = 'X-Renewed-Token';
const RENEW_AFTER_S = 24 * 3600;

export const signToken = (user: UserDoc): string =>
  jwt.sign({ tv: user.tokenVersion, ...(user.isDemo ? { demo: true } : {}) }, env.jwtSecret, {
    subject: user._id.toString(),
    expiresIn: env.jwtExpiresIn,
    algorithm: 'HS256',
  });

/** The token of the request's Authorization header, if it has one */
const bearerToken = (req: Request): string | null => {
  const header = req.headers.authorization;
  return header?.startsWith('Bearer ') ? header.slice(7) : null;
};

/** What a token says if its signature and expiry are valid, else null. No database read. */
const verifyToken = (token: string): TokenPayload | null => {
  try {
    return jwt.verify(token, env.jwtSecret, { algorithms: ['HS256'] }) as TokenPayload;
  } catch {
    return null;
  }
};

/** What the token of a request says, if it carries a genuine one. For counting requests, not for access: that is `protect`. */
export const requestToken = (req: Request): TokenPayload | null => {
  const token = bearerToken(req);
  return token ? verifyToken(token) : null;
};

/**
 * Verifies the token and reads the user from the database on EVERY request.
 * This way role, mentor link and token version changes take effect immediately.
 */
export const protect = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  const token = bearerToken(req);
  if (token === null) {
    throw new HttpError(401, 'Sign in required');
  }

  const payload = verifyToken(token);
  if (!payload) {
    throw new HttpError(401, 'Your session has expired, please sign in again');
  }

  const user = await User.findById(payload.sub);
  if (!user || user.tokenVersion !== payload.tv) {
    throw new HttpError(401, 'Your session has expired, please sign in again');
  }

  // A new token once a day: someone who uses the app is never signed out, while raising tokenVersion still invalidates all of them
  if (Date.now() / 1000 - payload.iat > RENEW_AFTER_S) res.setHeader(RENEWED_TOKEN_HEADER, signToken(user));

  req.user = user;
  next();
};

export const requireRole =
  (role: Role) =>
  (req: AuthRequest, _res: Response, next: NextFunction): void => {
    if (req.user?.role !== role) {
      throw new HttpError(403, 'You do not have permission for this action');
    }
    next();
  };

/** Used after protect */
export const currentUser = (req: AuthRequest): UserDoc => {
  if (!req.user) throw new HttpError(401, 'Sign in required');
  return req.user;
};
