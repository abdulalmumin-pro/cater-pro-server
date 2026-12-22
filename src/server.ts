import { env } from './config/env';
import app from './app';
import { disconnectDB } from './config/db';
import { ensureAppReady } from './config/ready';

async function start(): Promise<void> {
  await ensureAppReady();

  const server = app.listen(env.port, () => {
    console.log(`Server is running on http://localhost:${env.port}`);
  });

  server.on('error', (error) => {
    console.error('Server error:', error);
    process.exit(1);
  });

  const shutdown = (signal: string): void => {
    console.log(`${signal} received, shutting down gracefully.`);
    server.close(() => {
      disconnectDB()
        .catch((error) => console.error('Failed to close database:', error))
        .finally(() => process.exit(0));
    });
  };

  process.once('SIGTERM', () => shutdown('SIGTERM'));
  process.once('SIGINT', () => shutdown('SIGINT'));
}

start().catch((error) => {
  console.error('Failed to start server:', error);
  process.exit(1);
});
