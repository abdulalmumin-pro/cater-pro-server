import { MongoClient, type Db } from 'mongodb';
import { env } from './env';

interface MongoConnectionCache {
  client: MongoClient | null;
  db: Db | null;
  connectPromise: Promise<Db> | null;
}

const globalForMongo = globalThis as typeof globalThis & {
  __caterProMongoCache?: MongoConnectionCache;
};

const cache = (globalForMongo.__caterProMongoCache ??= {
  client: null,
  db: null,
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
        const connectedDb = mongoClient.db();
        cache.db = connectedDb;
        return connectedDb;
      } catch (error) {
        cache.db = null;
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

export async function disconnectDB(): Promise<void> {
  const pending = cache.connectPromise;

  if (pending) {
    await pending.catch(() => undefined);
  }

  const client = cache.client;
  cache.client = null;
  cache.db = null;
  cache.connectPromise = null;

  if (client) {
    await client.close();
  }
}
