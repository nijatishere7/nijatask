/**
 * Test users made directly in the database, shaped like the ones the app creates.
 */
import type { Types } from 'mongoose';
import { signToken } from '../middleware/auth';
import User, { type MentorLinkStatus } from '../models/User';
import { generateUniqueInviteCode } from '../utils/codes';
import { publicUser } from '../utils/serializers';

export type PublicUser = Awaited<ReturnType<typeof publicUser>>;

let count = 0;

/** A signed-in user: alone, a mentor with a group code (`mentor`), or a mentee of `mentorId` (pending unless `status` says otherwise) */
export const createUser = async (
  name: string,
  opts: { mentor?: boolean; mentorId?: Types.ObjectId | string; status?: MentorLinkStatus } = {}
): Promise<{ token: string; user: PublicUser }> => {
  const user = await User.create({
    fullName: name,
    email: `${name.toLowerCase().trim().replace(/\s+/g, '.')}@example.com`,
    googleId: `test-${++count}`,
    role: opts.mentor ? 'mentor' : 'mentee',
    ...(opts.mentor ? { inviteCode: await generateUniqueInviteCode() } : {}),
    ...(opts.mentorId ? { mentorId: opts.mentorId, mentorLinkStatus: opts.status ?? 'pending' } : {}),
  });
  return { token: signToken(user), user: await publicUser(user) };
};
