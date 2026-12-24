import dotenv from 'dotenv';

dotenv.config();

const required = (name: string): string => {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`${name} environment variable is not set (check your .env file)`);
  }
  return value;
};

const jwtSecret = required('JWT_SECRET');
if (jwtSecret.length < 32) {
  throw new Error('JWT_SECRET must be at least 32 characters (see the README for how to generate one)');
}

const nodeEnv = process.env.NODE_ENV?.trim() || 'development';

export const env = {
  nodeEnv,
  isProduction: nodeEnv === 'production',
  isTest: nodeEnv === 'test',
  port: Number(process.env.PORT) || 5000,
  mongoUri: required('MONGO_URI'),
  jwtSecret,
  // Renewed as it is used (middleware/auth.ts): only a session left unopened for 30 days expires
  jwtExpiresIn: '30d' as const,
  // Comma-separated list of allowed frontend origins
  clientOrigins: (process.env.CLIENT_ORIGIN || 'http://localhost:5173')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  // Number of reverse proxies in front of the server (docs/OPERATIONS.md, "Rate limits and TRUST_PROXY")
  trustProxy: Number(process.env.TRUST_PROXY) || 0,
  // The server's own public address, set by Render: Cloudinary reports finished uploads to it. Null on a local machine.
  publicUrl: process.env.RENDER_EXTERNAL_URL?.trim().replace(/\/+$/, '') || null,
  // File uploads (Cloudinary). If any of the three is missing, attachments are disabled and everything else works.
  cloudinary: cloudinaryConfig(),
  // Phone/browser notifications (Web Push). Disabled when the keys are missing; in-app notifications keep working.
  vapid: vapidConfig(),
  // Secret key that lets an external scheduler (cron-job.org etc.) trigger internal jobs. The endpoint is disabled when empty.
  cronSecret: cronSecret(),
  // Sign in with Google: the OAuth client ID (public, but different per deployment). Disabled when empty.
  googleClientId: process.env.GOOGLE_CLIENT_ID?.trim() || null,
  // 1 = new accounts can be created with Google; existing accounts can always sign in
  signupOpen: process.env.SIGNUP_OPEN?.trim() === '1',
  // Public demo: one-click demo accounts and the daily reset endpoint (POST /api/internal/reset-demo)
  demoMode: process.env.DEMO_MODE?.trim() === '1',
};

function cronSecret() {
  const value = process.env.CRON_SECRET?.trim();
  if (!value) return null;
  if (value.length < 32) throw new Error('CRON_SECRET must be at least 32 characters');
  return value;
}

function vapidConfig() {
  const publicKey = process.env.VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  if (!publicKey && !privateKey) return null;
  if (!publicKey || !privateKey) {
    throw new Error('VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY must be set together');
  }
  // So the push service knows whom to contact if there is a problem: a mailto: or https address
  const origin = (process.env.CLIENT_ORIGIN || '').split(',')[0]?.trim();
  const subject = process.env.VAPID_SUBJECT?.trim() || (origin?.startsWith('https://') ? origin : 'mailto:admin@example.com');
  return { publicKey, privateKey, subject };
}

function cloudinaryConfig() {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim();
  const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim();
  if (!cloudName && !apiKey && !apiSecret) return null;
  if (!cloudName || !apiKey || !apiSecret) {
    throw new Error('CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET must be set together');
  }
  return { cloudName, apiKey, apiSecret };
}
