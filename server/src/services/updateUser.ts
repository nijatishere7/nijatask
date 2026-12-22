import type { UserDoc } from '../models/User';
import { fullNameSchema } from '../routes/auth';

export interface NameChange {
  from: string;
  to: string;
}

/** Validates and changes the name using the sign-up rules. With apply=false it only returns the change (null if there is none). */
export const updateUser = async (user: UserDoc, fullName: string, apply: boolean): Promise<NameChange | null> => {
  const r = fullNameSchema.safeParse(fullName);
  if (!r.success) throw new Error(r.error.issues[0].message);
  if (r.data === user.fullName) return null;

  const change = { from: user.fullName, to: r.data };
  if (apply) {
    user.fullName = r.data;
    await user.save();
  }
  return change;
};
