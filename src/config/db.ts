import { MongoClient, type Db } from 'mongodb';
import { env } from './env';

interface MongoConnectionCache {
  client: MongoClient | null;
  db: Db | null;
  authDb: Db | null;
  connectPromise: Promise<Db> | null;
}

const globalForMongo = globalThis as typeof globalThis & {
  __caterProMongoCache?: MongoConnectionCache;
};

const cache = (globalForMongo.__caterProMongoCache ??= {
  client: null,
  db: null,
  authDb: null,
  connectPromise: null,
});

export async function connectDB(): Promise<Db> {
  if (cache.db) {
    return cache.db;
  }

  if (!cache.connectPromise) {
    if (!env.mongodbUri) {
      throw new Error(
        'MONGODB_URI is not defined. Set it in your .env file or environment variables.',
      );
    }

    const mongoClient = new MongoClient(env.mongodbUri, {
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 5_000,
      connectTimeoutMS: 5_000,
    });

    cache.client = mongoClient;
    cache.connectPromise = (async () => {
      try {
        await mongoClient.connect();
        const connectedDb = mongoClient.db(env.mongodbAppDb || undefined);
        const authDb = mongoClient.db(env.mongodbDb || undefined);
        cache.db = connectedDb;
        cache.authDb = authDb;
        return connectedDb;
      } catch (error) {
        cache.db = null;
        cache.authDb = null;
        cache.client = null;
        await mongoClient.close().catch(() => undefined);
        throw error;
      } finally {
        cache.connectPromise = null;
      }
    })();
  }

  return cache.connectPromise;
}

export function getDb(): Db {
  if (!cache.db) {
    throw new Error('Database is not connected. Call connectDB() first.');
  }

  return cache.db;
}

/**
 * Database used by BetterAuth (the `user`, `session`, `account`, `jwks`
 * collections). Configured through MONGODB_DB; defaults to the database in
 * MONGODB_URI when unset, matching the client's BetterAuth configuration.
 */
export function getAuthDb(): Db {
  if (!cache.authDb) {
    throw new Error('Database is not connected. Call connectDB() first.');
  }

  return cache.authDb;
}

export async function disconnectDB(): Promise<void> {
  const pending = cache.connectPromise;

  if (pending) {
    await pending.catch(() => undefined);
  }

  const client = cache.client;
  cache.client = null;
  cache.db = null;
  cache.authDb = null;
  cache.connectPromise = null;

  if (client) {
    await client.close();
  }
}
