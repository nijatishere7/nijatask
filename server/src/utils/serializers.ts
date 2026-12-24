import User, { type UserDoc } from '../models/User';

/** Safe form of a user to send to the client (no Google ID, no tokenVersion) */
export const publicUser = async (user: UserDoc) => {
  let mentorName: string | null = null;
  if (user.role === 'mentee' && user.mentorId) {
    const mentor = await User.findById(user.mentorId).select('fullName');
    mentorName = mentor?.fullName ?? null;
  }

  return {
    id: user._id.toString(),
    fullName: user.fullName,
    email: user.email,
    role: user.role,
    mentorId: user.mentorId?.toString() ?? null,
    mentorLinkStatus: user.role === 'mentee' ? user.mentorLinkStatus : null,
    mentorName,
    inviteCode: user.role === 'mentor' ? (user.inviteCode ?? null) : null,
    isDemo: user.isDemo === true,
  };
};
