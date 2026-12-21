import type { NextFunction, Response } from 'express';
import { HttpError } from '../utils/http';
import type { AuthRequest } from './auth';

/** Used after protect: shared demo accounts cannot lock themselves out or take over each other */
export const forbidDemo = (req: AuthRequest, _res: Response, next: NextFunction): void => {
  if (req.user?.isDemo) {
    throw new HttpError(403, 'This action is disabled in the demo', 'DEMO_READ_ONLY');
  }
  next();
};
