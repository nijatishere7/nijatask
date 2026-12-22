import { env } from './config/env';
import { connectDB, disconnectDB } from './config/db';
import { runMigrations } from './config/migrations';
import { createApp } from './app';
import { startReminderScheduler } from './services/reminders';

const start = async () => {
  // Without TRUST_PROXY behind a proxy, all users look like one IP and the login limiter blocks everyone
  if (env.isProduction && !process.env.TRUST_PROXY?.trim()) {
    throw new Error('TRUST_PROXY is not set: use the number of proxies in front of the server (0 if it is exposed directly to the internet), see docs/OPERATIONS.md');
  }
  await connectDB();
  console.log('MongoDB connected');
  await runMigrations();

  const server = createApp().listen(env.port, () => {
    console.log(`Server listening on http://localhost:${env.port}`);
  });
  const scheduler = startReminderScheduler();

  // Render sends SIGTERM when it ships a new version: stop accepting new requests, finish in-flight ones, then exit
  const shutdown = (signal: string) => {
    console.log(`${signal} received, shutting down the server`);
    clearInterval(scheduler);
    setTimeout(() => process.exit(1), 10_000).unref();
    server.close(() => {
      disconnectDB().finally(() => process.exit(0));
    });
    server.closeIdleConnections();
  };
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
};

start().catch((err) => {
  console.error('Server failed to start:', err instanceof Error ? err.message : err);
  process.exit(1);
});
