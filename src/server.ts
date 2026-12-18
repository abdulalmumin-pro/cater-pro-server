import app from './app';
import { env } from './config/env';
import { connectDB } from './config/db';
import { ensurePackageIndexes } from './modules/package/package.service';

async function start(): Promise<void> {
  try {
    await connectDB();
    await ensurePackageIndexes();
    app.listen(env.port, () => {
      console.log(`Server is running on http://localhost:${env.port}`);
    });
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
}

void start();
