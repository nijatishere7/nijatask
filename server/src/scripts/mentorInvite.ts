import MentorInvite from '../models/MentorInvite';
import User from '../models/User';
import { generateCode, hashCode, normalizeCode } from '../utils/codes';
import { requireArg, runCli } from './_cli';

const USAGE =
  'npm run mentor-invite -- --name "Full Name" [--days 7]   |   npm run mentor-invite -- --list   |   ' +
  'npm run mentor-invite -- --revoke MNT-XXXX-XXXX';

runCli(
  USAGE,
  {
    name: { type: 'string' },
    days: { type: 'string' },
    list: { type: 'boolean' },
    revoke: { type: 'string' },
  },
  async (values) => {
    if (typeof values.revoke === 'string') {
      // If the code went to the wrong person: invalidate the unused code immediately
      const res = await MentorInvite.updateOne(
        { codeHash: hashCode(normalizeCode(values.revoke)), usedAt: null, expiresAt: { $gt: new Date() } },
        { $set: { expiresAt: new Date() } }
      );
      if (res.modifiedCount === 0) throw new Error('No active (unused) code like that was found');
      console.log('\nCode revoked. It can no longer be used to register.\n');
      return;
    }

    if (values.list) {
      const invites = await MentorInvite.find().sort({ createdAt: -1 }).limit(50);
      if (invites.length === 0) {
        console.log('No invite codes have been created yet.');
        return;
      }
      const users = await User.find({ _id: { $in: invites.map((i) => i.usedBy).filter(Boolean) } }).select('email');
      const emailOf = new Map(users.map((u) => [u._id.toString(), u.email]));
      console.table(
        invites.map((i) => ({
          For: i.label,
          Created: i.createdAt.toLocaleString('en-GB'),
          Status: i.usedAt
            ? `Used (${emailOf.get(String(i.usedBy)) ?? '?'})`
            : i.expiresAt < new Date()
              ? 'Expired'
              : `Active (until ${i.expiresAt.toLocaleDateString('en-GB')})`,
        }))
      );
      return;
    }

    const label = requireArg(values, 'name', USAGE);
    const days = values.days ? Number(values.days) : 7;
    if (!Number.isInteger(days) || days < 1 || days > 30) {
      throw new Error('--days must be a whole number between 1 and 30');
    }

    const code = generateCode('MNT');
    const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
    await MentorInvite.create({ codeHash: hashCode(code), label, expiresAt });

    console.log('\nMentor invite code created');
    console.log('────────────────────────────');
    console.log(`For:         ${label}`);
    console.log(`Code:        ${code}`);
    console.log(`Valid:       until ${expiresAt.toLocaleString('en-GB')}, single use`);
    console.log('\nSend the code only to that person, in a private message. The code is not stored in the database and cannot be shown again.\n');
  }
);
