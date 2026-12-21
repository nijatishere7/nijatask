import { createHash, randomInt } from 'node:crypto';
import User from '../models/User';

// Easily confused characters (0/O, 1/I) are left out
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const randomBlock = (length: number): string => {
  let out = '';
  for (let i = 0; i < length; i++) out += ALPHABET[randomInt(ALPHABET.length)];
  return out;
};

/** E.g. GRP-7KQ2-X9PA — cryptographically random, 32^8 ≈ 1 trillion variants */
export const generateCode = (prefix: string): string =>
  `${prefix}-${randomBlock(4)}-${randomBlock(4)}`;

/** Generates a unique group code for a mentor */
export const generateUniqueInviteCode = async (): Promise<string> => {
  for (let i = 0; i < 10; i++) {
    const code = generateCode('GRP');
    if (!(await User.exists({ inviteCode: code }))) return code;
  }
  throw new Error('Could not generate a unique group code');
};

export const normalizeCode = (code: string): string => code.trim().toUpperCase().replace(/\s+/g, '');

/** Mentor invite codes are stored hashed in the database, not in plain text */
export const hashCode = (code: string): string =>
  createHash('sha256').update(normalizeCode(code)).digest('hex');

/** Password reset code a mentor gives to a mentee: 1 hour, one use, burns after 5 failed attempts */
export const RESET_CODE_TTL_MS = 60 * 60 * 1000;
export const RESET_CODE_MAX_ATTEMPTS = 5;

/** Temporary password (for password recovery) */
export const generateTempPassword = (): string => `${randomBlock(4)}-${randomBlock(4)}-${randomBlock(4)}`;
