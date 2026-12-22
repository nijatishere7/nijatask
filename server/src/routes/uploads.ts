import { Router } from 'express';
import { z } from 'zod';
import { rateLimit } from 'express-rate-limit';
import { approvedMentorId } from '../models/User';
import { protect, requirePasswordChanged, currentUser, type AuthRequest } from '../middleware/auth';
import { HttpError, parse } from '../utils/http';
import { forbidDemo } from '../middleware/demo';
import { storage } from '../services/storage';
import { checkSize, formatsFor, newPublicId, ruleFor, uploadConfig } from '../services/attachments';

const router = Router();
router.use(protect, requirePasswordChanged);

const signSchema = z.object({
  name: z.string({ message: 'File name is missing' }).trim().min(1).max(200),
  size: z.number({ message: 'File size is missing' }).int().min(1, { message: 'File is empty' }),
  mime: z.string().max(150).optional().default(''),
});

// Rules and whether the service is enabled (checked before the form uploads)
router.get('/config', (_req, res) => {
  res.json(uploadConfig());
});

/** Upload signatures a user can get per hour: so the Cloudinary limit cannot be filled with files that never get attached */
export const SIGN_LIMIT_PER_HOUR = 100;
const signLimiter = rateLimit({
  windowMs: 3600_000,
  limit: SIGN_LIMIT_PER_HOUR,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  // shortcut: the counter lives in process memory, move to a shared store when running several server instances
  keyGenerator: (req) => String((req as AuthRequest).user?._id),
  message: { message: 'Too many files uploaded in an hour. Try again in a little while' },
});

// A signed upload permission for one file: the browser sends the file directly to Cloudinary.
// The real size and format are checked again from Cloudinary when it is attached to a task/submission.
router.post('/sign', forbidDemo, signLimiter, (req: AuthRequest, res) => {
  const user = currentUser(req);
  // Only a mentor or an approved mentee can attach files: a pending account must not burn the upload limit
  if (user.role === 'mentee' && !approvedMentorId(user)) {
    throw new HttpError(403, 'Your mentor must approve your join request before you can upload files');
  }
  const { name, size, mime } = parse(signSchema, req.body);
  const { ext, kind } = ruleFor(name, mime);
  checkSize(name, kind, size);
  if (!storage.enabled) throw new HttpError(503, 'File uploads are not enabled yet');

  const publicId = newPublicId(user._id, ext, kind);
  res.json({ publicId, kind, ...storage.signUpload(publicId, kind, formatsFor(kind)) });
});

export default router;
