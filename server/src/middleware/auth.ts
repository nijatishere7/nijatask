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
}

/** An aging token is replaced by a new one via this header; the client stores it */
export const RENEWED_TOKEN_HEADER = 'X-Renewed-Token';
const RENEW_AFTER_S = 24 * 3600;

export const signToken = (user: UserDoc): string =>
  jwt.sign({ tv: user.tokenVersion }, env.jwtSecret, {
    subject: user._id.toString(),
    expiresIn: env.jwtExpiresIn,
    algorithm: 'HS256',
  });

/**
 * Verifies the token and reads the user from the database on EVERY request.
 * This way role, mentor link and password changes take effect immediately.
 */
export const protect = async (req: AuthRequest, res: Response, next: NextFunction): Promise<void> => {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    throw new HttpError(401, 'Sign in required');
  }

  let payload: TokenPayload;
  try {
    payload = jwt.verify(header.slice(7), env.jwtSecret, { algorithms: ['HS256'] }) as TokenPayload;
  } catch {
    throw new HttpError(401, 'Your session has expired, please sign in again');
  }

  const user = await User.findById(payload.sub);
  if (!user || user.tokenVersion !== payload.tv) {
    throw new HttpError(401, 'Your session has expired, please sign in again');
  }

  // A new token once a day: someone who uses the app is never signed out, while a password change still invalidates all of them
  if (Date.now() / 1000 - payload.iat > RENEW_AFTER_S) res.setHeader(RENEWED_TOKEN_HEADER, signToken(user));

  req.user = user;
  next();
};

/** A user signed in with a temporary password must change it first */
export const requirePasswordChanged = (req: AuthRequest, _res: Response, next: NextFunction): void => {
  if (req.user?.mustChangePassword) {
    throw new HttpError(403, 'Change your password to continue', 'PASSWORD_CHANGE_REQUIRED');
  }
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
