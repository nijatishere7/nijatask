import { parseArgs, type ParseArgsConfig } from 'node:util';
import { connectDB, disconnectDB } from '../config/db';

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
