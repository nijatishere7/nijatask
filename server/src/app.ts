import express, { type Request, type RequestHandler } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { ipKeyGenerator, rateLimit, type Options } from 'express-rate-limit';
import { env } from './config/env';
import { LIMITS } from './config/limits';
import { RENEWED_TOKEN_HEADER, requestToken } from './middleware/auth';
import authRoutes from './routes/auth';
import mentorRoutes from './routes/mentor';
import groupRoutes from './routes/group';
import taskRoutes from './routes/tasks';
import notificationRoutes from './routes/notifications';
import uploadRoutes from './routes/uploads';
import pushRoutes from './routes/push';
import internalRoutes from './routes/internal';
import mongoose from 'mongoose';
import { z } from 'zod';
import { counter } from './utils/counter';
import { errorHandler, notFoundHandler, parse } from './utils/http';

const clientErrorSchema = z.object({
  message: z.string().max(500),
  stack: z.string().max(4000).optional(),
  url: z.string().max(300),
});

const WINDOW_MS = 15 * 60 * 1000;

// shortcut: counters live in process memory, so each server instance has its own limit; switch to a Redis/Mongo store when running several instances
const limiter = (limit: Options['limit'], message: string, options: Partial<Options> = {}) =>
  rateLimit({
    windowMs: WINDOW_MS,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { message },
    skip: () => env.isTest,
    ...options,
  });

/**
 * Signed-in requests are counted per user and address, so that a class or an office behind one address does not share
 * one allowance. The address stays in the key: demo visitors share accounts. A token that is not genuine counts as none.
 */
export const apiLimitKey = (req: Request): string => {
  const address = ipKeyGenerator(req.ip!);
  const userId = requestToken(req)?.sub;
  return userId ? `${userId}@${address}` : address;
};

const FAILED_ATTEMPTS = 'Too many failed attempts. Try again in 15 minutes.';

/**
 * Refuses an address after too many failed sign-ins. A request counts once it has failed, not while it runs
 * (as with skipSuccessfulRequests): people who sign in at the same moment do not refuse each other.
 * Only a wrong request or credential is a failure, not closed sign-ups (403), another limit (429) or a full database (503).
 */
const failureLimiter = (limit: number): RequestHandler => {
  const failures = counter(WINDOW_MS);
  return async (req, res, next) => {
    if (env.isTest) return next();
    const address = ipKeyGenerator(req.ip!);
    if (((await failures.get(address))?.totalHits ?? 0) >= limit) {
      res.status(429).json({ message: FAILED_ATTEMPTS });
      return;
    }
    res.on('finish', () => {
      if ([400, 401].includes(res.statusCode)) void failures.increment(address);
    });
    next();
  };
};

const READ_METHODS = ['GET', 'HEAD', 'OPTIONS'];
const SIGN_IN_PATHS = ['/auth/google', '/auth/demo'];

export const createApp = () => {
  const app = express();

  app.set('trust proxy', env.trustProxy);
  app.use(helmet());
  app.use(cors({ origin: env.clientOrigins, exposedHeaders: ['X-Archived-Count', RENEWED_TOKEN_HEADER] }));
  // The signature of this one covers the exact bytes, so its body stays a Buffer (express.json skips a body already read)
  app.post('/api/internal/cloudinary', express.raw({ type: () => true, limit: '50kb' }));
  app.use(express.json({ limit: '50kb' }));

  // Only failed attempts are counted, so many people can sign in from the same Wi-Fi (meetups, dorms)
  app.use('/api/auth/google', failureLimiter(20));
  // Against guessing group codes. Each has its own counter, per user: an old invite link opened by a whole class blocks nobody else.
  for (const path of ['/api/auth/join-mentor', '/api/group/invite']) {
    app.use(path, limiter(20, FAILED_ATTEMPTS, { skipSuccessfulRequests: true, keyGenerator: apiLimitKey }));
  }
  // Demo logins always succeed, so they are counted: stops a script from hammering the shared accounts
  app.post('/api/auth/demo', limiter(30, 'Too many demo logins. Try again in 15 minutes.'));
  // Successful sign-ins are not counted above: a separate, wider limit stops mass account creation from one address
  app.use('/api/auth/google', limiter(60, 'Too many sign-ins from this network. Try again in 15 minutes.'));
  app.use('/api', limiter(600, 'Too many requests. Try again in a little while.', { keyGenerator: apiLimitKey }));
  // Per address, whoever is signed in: one address cannot collect allowances with many accounts. It comes second, so requests
  // refused above do not use it up for a whole school, and it sends no headers, so they keep describing the limit above.
  app.use('/api', limiter(6000, 'Too many requests from this network. Try again in a little while.', { standardHeaders: false }));

  // Monitoring (UptimeRobot, Render health check): the database connection is checked too, 503 if it is down
  app.get('/api/health', (_req, res) => {
    const dbUp = mongoose.connection.readyState === 1;
    res.status(dbUp ? 200 : 503).json({ status: dbUp ? 'ok' : 'error', db: dbUp ? 'ok' : 'down', app: 'NijaTask API' });
  });

  // Unexpected browser errors end up in the server log (no sign-in required: the error may happen on the login page too)
  app.post('/api/client-errors', limiter(30, 'Too many error reports'), (req, res) => {
    const { message, stack, url } = parse(clientErrorSchema, req.body);
    console.error('[client error]', url, message, stack ? `\n${stack}` : '');
    res.status(204).end();
  });

  // Requests that change something fill the database and notify others, so a signed-in user gets fewer of them.
  // Sign-in is counted above, and the scheduler and Cloudinary (/api/internal) carry no token of a user.
  app.use(
    '/api',
    limiter(
      (req) => (requestToken(req)?.demo ? LIMITS.demoWritesPerQuarter : LIMITS.writesPerQuarter),
      "You're doing that too often. Try again in a few minutes.",
      {
        keyGenerator: apiLimitKey,
        skip: (req) => env.isTest || READ_METHODS.includes(req.method) || SIGN_IN_PATHS.includes(req.path) || !requestToken(req),
      }
    )
  );

  app.use('/api/auth', authRoutes);
  app.use('/api/mentor', mentorRoutes);
  app.use('/api/group', groupRoutes);
  app.use('/api/tasks', taskRoutes);
  app.use('/api/notifications', notificationRoutes);
  app.use('/api/uploads', uploadRoutes);
  app.use('/api/push', pushRoutes);
  app.use('/api/internal', internalRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
};
