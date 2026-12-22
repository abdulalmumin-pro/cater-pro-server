import path from 'node:path';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

function stripTrailingSlash(value: string): string {
  return value.trim().replace(/\/+$/, '');
}

export const env = {
  nodeEnv: process.env.NODE_ENV ?? 'development',
  port: Number(process.env.PORT) || 8000,
  mongodbUri: process.env.MONGODB_URI?.trim() ?? '',
  clientUrl: stripTrailingSlash(process.env.CLIENT_URL ?? 'http://localhost:3000'),
  authUrl: stripTrailingSlash(process.env.AUTH_URL ?? ''),
  geminiApiKey: process.env.GEMINI_API_KEY?.trim() ?? '',
};
