import { parseArgs, type ParseArgsConfig } from 'node:util';
import { isValidObjectId } from 'mongoose';
import { connectDB, disconnectDB } from '../config/db';
import User, { findOneByEmail, type UserDoc } from '../models/User';

/** Shared runner for terminal scripts: parses arguments, connects to the database, reports errors cleanly */
export const runCli = async <O extends NonNullable<ParseArgsConfig['options']>>(
  usage: string,
  options: O,
  main: (values: Record<string, string | boolean | undefined>) => Promise<void>
): Promise<void> => {
  let values: Record<string, string | boolean | undefined>;
  try {
    values = parseArgs({ options, allowPositionals: false }).values as typeof values;
  } catch (err) {
    console.error(`Error: ${(err as Error).message}\n\nUsage: ${usage}`);
    process.exit(1);
  }

  try {
    await connectDB();
    await main(values);
  } catch (err) {
    console.error(`Error: ${(err as Error).message}`);
    process.exitCode = 1;
  } finally {
    await disconnectDB();
  }
};

export const requireArg = (values: Record<string, unknown>, name: string, usage: string): string => {
  const v = values[name];
  if (typeof v !== 'string' || !v.trim()) {
    throw new Error(`--${name} is required.\nUsage: ${usage}`);
  }
  return v.trim();
};

/** The two ways to name one account. Two Google accounts can share an email; the ID is always exact. */
export const USER_OPTIONS = { email: { type: 'string' }, id: { type: 'string' } } as const;

export const requireUser = async (values: Record<string, unknown>, usage: string): Promise<UserDoc> => {
  if ((values.email === undefined) === (values.id === undefined)) {
    throw new Error(`Give either --email or --id.\nUsage: ${usage}`);
  }
  const by = values.id === undefined ? 'email' : 'id';
  const value = requireArg(values, by, usage);
  const user = by === 'email' ? await findOneByEmail(value) : isValidObjectId(value) ? await User.findById(value) : null;
  if (!user) throw new Error(`No user found with ${by} ${value}`);
  return user;
};
