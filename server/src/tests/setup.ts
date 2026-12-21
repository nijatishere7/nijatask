// Must be imported BEFORE other modules: the env module reads these values at load time.
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret-'.padEnd(48, 'x');
// The real URI is passed to connectDB separately in tests (in-memory MongoDB)
process.env.MONGO_URI = 'mongodb://placeholder-for-tests';
process.env.CRON_SECRET = 'cron-secret-'.padEnd(40, 'y');
