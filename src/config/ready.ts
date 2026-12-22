import { connectDB } from './db';
import { ensurePackageIndexes } from '../modules/package/package.service';

const globalForReadiness = globalThis as typeof globalThis & {
  __caterProReadyPromise?: Promise<void> | null;
};

/**
 * Connects to MongoDB and prepares required indexes once per process.
 * The promise is cached across serverless invocations and reset on failure
 * so the next request can retry.
 */
export function ensureAppReady(): Promise<void> {
  if (!globalForReadiness.__caterProReadyPromise) {
    const promise = (async () => {
      await connectDB();
      await ensurePackageIndexes();
    })();

    globalForReadiness.__caterProReadyPromise = promise;
    promise.catch(() => {
      if (globalForReadiness.__caterProReadyPromise === promise) {
        globalForReadiness.__caterProReadyPromise = null;
      }
    });
  }

  return globalForReadiness.__caterProReadyPromise;
}
