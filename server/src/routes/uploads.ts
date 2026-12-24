import { Router } from 'express';
import { z } from 'zod';
import { rateLimit } from 'express-rate-limit';
import { LIMITS } from '../config/limits';
import { protect, currentUser, type AuthRequest } from '../middleware/auth';
import { HttpError, parse } from '../utils/http';
import { forbidDemo } from '../middleware/demo';
import { storage } from '../services/storage';
import { uploadsFull } from '../services/capacity';
import { reserveSpace } from '../services/uploadQuota';
import { deleteFormerFiles, fileSpace } from '../services/formerFiles';
import { checkSize, formatsFor, newPublicId, ruleFor, uploadConfig } from '../services/attachments';

const router = Router();
router.use(protect);

const signSchema = z.object({
  name: z.string({ message: 'File name is missing' }).trim().min(1).max(200),
  size: z.number({ message: 'File size is missing' }).int().min(1, { message: 'File is empty' }),
  mime: z.string().max(150).optional().default(''),
});

// Rules and whether the service is enabled (checked before the form uploads)
router.get('/config', (_req, res) => {
  res.json(uploadConfig());
});

// How much space the user's files take up, and how much of it is on tasks of former groups
router.get('/space', forbidDemo, async (req: AuthRequest, res) => {
  res.json(await fileSpace(currentUser(req)));
});

// Deletes the files the user handed in on tasks of former groups
router.delete('/former', forbidDemo, async (req: AuthRequest, res) => {
  const user = currentUser(req);
  await deleteFormerFiles(user);
  res.json(await fileSpace(user));
});

// Per user: so the Cloudinary limit cannot be filled with files that never get attached
const signLimiter = rateLimit({
  windowMs: 3600_000,
  limit: LIMITS.uploadSignaturesPerHour,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  // shortcut: the counter lives in process memory, move to a shared store when running several server instances
  keyGenerator: (req) => String((req as AuthRequest).user?._id),
  message: { message: 'Too many files uploaded in an hour. Try again in a little while' },
});

// A signed upload permission for one file: the browser sends the file directly to Cloudinary.
// Its size counts towards the user's space from here on. The real size is checked when Cloudinary reports the upload
// (POST /internal/cloudinary) and, with the format, when the file is attached to a task/submission.
router.post('/sign', forbidDemo, signLimiter, async (req: AuthRequest, res) => {
  const user = currentUser(req);
  const { name, size, mime } = parse(signSchema, req.body);
  const { ext, kind } = ruleFor(name, mime);
  checkSize(name, kind, size);
  if (!storage.enabled) throw new HttpError(503, 'File uploads are not enabled yet');
  if (await uploadsFull()) throw new HttpError(503, 'Uploads are paused for now. Please try again later.');

  const publicId = newPublicId(user._id, ext, kind);
  await reserveSpace({ publicId, userId: user._id, kind, bytes: size });
  res.json({ publicId, kind, ...storage.signUpload(publicId, kind, formatsFor(kind)) });
});

export default router;
