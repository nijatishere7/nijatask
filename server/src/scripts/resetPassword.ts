import bcrypt from 'bcryptjs';
import { findOneByEmail } from '../models/User';
import { generateTempPassword } from '../utils/codes';
import { requireArg, runCli } from './_cli';

const USAGE = 'npm run reset-password -- --email name@example.com';

runCli(USAGE, { email: { type: 'string' } }, async (values) => {
  const email = requireArg(values, 'email', USAGE).toLowerCase();
  // Google accounts have no password to reset
  const user = await findOneByEmail(email, { passwordHash: { $exists: true } });
  if (!user) throw new Error(`No password account found with email ${email}`);

  const tempPassword = generateTempPassword();
  user.passwordHash = await bcrypt.hash(tempPassword, 12);
  user.mustChangePassword = true;
  user.tokenVersion += 1; // all open sessions end
  await user.save();

  console.log(`\n${user.fullName} (${user.email}) temporary password: ${tempPassword}`);
  console.log('The user will be required to change it at first login.\n');
});
