import { MongoClient, type Db } from 'mongodb';
import { env } from './env';

let client: MongoClient | null = null;
let db: Db | null = null;

export async function connectDB(): Promise<Db> {
  if (db) {
    return db;
  }

  if (!env.mongodbUri) {
    throw new Error(
      'MONGODB_URI is not defined. Set it in your .env file or environment variables.',
    );
  }

  const mongoClient = new MongoClient(env.mongodbUri);
  client = mongoClient;

  try {
    await mongoClient.connect();
    db = mongoClient.db();

    return db;
  } catch (error) {
    db = null;
    client = null;
    await mongoClient.close().catch(() => undefined);
    throw error;
  }
}

export function getDb(): Db {
  if (!db) {
    throw new Error('Database is not connected. Call connectDB() first.');
  }

  return db;
}

export async function disconnectDB(): Promise<void> {
  if (client) {
    await client.close();
    client = null;
    db = null;
  }
}
