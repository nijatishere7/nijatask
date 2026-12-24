// Must be imported BEFORE other modules: the env module reads these values at load time.
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret-'.padEnd(48, 'x');
// The real URI is passed to connectDB separately in tests (in-memory MongoDB)
process.env.MONGO_URI = 'mongodb://placeholder-for-tests';
process.env.CRON_SECRET = 'cron-secret-'.padEnd(40, 'y');
// A developer's .env must not give tests (or the scripts they start) a real service: dotenv never overrides a set variable
for (const name of ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET', 'VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY', 'RENDER_EXTERNAL_URL']) {
  process.env[name] = '';
}
