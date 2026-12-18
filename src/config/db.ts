import { MongoClient, type Db } from 'mongodb';
import { env } from './env';

let client: MongoClient | null = null;
let db: Db | null = null;

export async function connectDB(): Promise<Db> {
  if (db) {
    return db;
  }

  if (!env.mongodbUri) {
    throw new Error('MONGODB_URI is not defined');
  }

  client = new MongoClient(env.mongodbUri);
  await client.connect();
  db = client.db();

  return db;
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
