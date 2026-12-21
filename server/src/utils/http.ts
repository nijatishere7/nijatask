import type { ErrorRequestHandler, RequestHandler } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string
  ) {
    super(message);
  }
}

/** Validates request data against the schema; returns 400 if it does not match. */
export const parse = <T extends z.ZodType>(schema: T, data: unknown): z.infer<T> => {
  const result = schema.safeParse(data);
  if (!result.success) {
    throw new HttpError(400, result.error.issues[0]?.message || 'The submitted data is invalid');
  }
  return result.data;
};

export const objectId = z
  .string({ message: 'Invalid ID' })
  .refine((v) => mongoose.isValidObjectId(v), { message: 'Invalid ID' });

export const notFoundHandler: RequestHandler = (_req, res) => {
  res.status(404).json({ message: 'Route not found' });
};

export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  if (err instanceof HttpError) {
    res.status(err.status).json({ message: err.message, ...(err.code ? { code: err.code } : {}) });
    return;
  }

  // JSON parse error, request too large, etc.
  const bodyErrType = (err as { type?: string })?.type;
  if (bodyErrType === 'entity.parse.failed') {
    res.status(400).json({ message: 'Request body is not valid JSON' });
    return;
  }
  if (bodyErrType === 'entity.too.large') {
    res.status(413).json({ message: 'Request is too large' });
    return;
  }

  if (err instanceof mongoose.Error.CastError || err instanceof mongoose.Error.ValidationError) {
    res.status(400).json({ message: 'The submitted data is invalid' });
    return;
  }

  if ((err as { code?: number })?.code === 11000) {
    res.status(409).json({ message: 'This data already exists' });
    return;
  }

  // Internal details are not shown to the user, only written to the server log
  console.error('[server error]', req.method, req.originalUrl, err);
  res.status(500).json({ message: 'Unexpected server error' });
};
