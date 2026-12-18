import { env } from './config/env';
import app from './app';
import { connectDB } from './config/db';
import { ensurePackageIndexes } from './modules/package/package.service';

async function start(): Promise<void> {
  await connectDB();
  await ensurePackageIndexes();

  const server = app.listen(env.port, () => {
    console.log(`Server is running on http://localhost:${env.port}`);
  });

  server.on('error', (error) => {
    console.error('Server error:', error);
    process.exit(1);
  });
}

start().catch((error) => {
  console.error('Failed to start server:', error);
  process.exit(1);
});
