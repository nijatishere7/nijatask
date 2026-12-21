import User from '../models/User';
import { emailSchema, fullNameSchema } from '../routes/auth';

export interface UserChange {
  field: 'fullName' | 'email';
  from: string;
  to: string;
}

/** Validates and changes the name and/or email using the registration rules. With apply=false it only returns the changes. */
export const updateUser = async (
  email: string,
  next: { fullName?: string; email?: string },
  apply: boolean
): Promise<UserChange[]> => {
  const user = await User.findOne({ email: email.trim().toLowerCase() });
  if (!user) throw new Error(`No user found with ${email}`);

  const changes: UserChange[] = [];
  if (next.fullName !== undefined) {
    const r = fullNameSchema.safeParse(next.fullName);
    if (!r.success) throw new Error(r.error.issues[0].message);
    if (r.data !== user.fullName) changes.push({ field: 'fullName', from: user.fullName, to: r.data });
  }
  if (next.email !== undefined) {
    const r = emailSchema.safeParse(next.email);
    if (!r.success) throw new Error(r.error.issues[0].message);
    if (r.data !== user.email) {
      if (await User.exists({ email: r.data })) throw new Error(`${r.data} is already used by another account`);
      changes.push({ field: 'email', from: user.email, to: r.data });
    }
  }

  if (apply && changes.length > 0) {
    for (const c of changes) user.set(c.field, c.to);
    await user.save();
  }
  return changes;
};
