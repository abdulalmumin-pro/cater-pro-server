import path from 'node:path';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

function stripTrailingSlash(value: string): string {
  return value.trim().replace(/\/+$/, '');
}

function readBoolean(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined) return fallback;
  const normalized = value.trim().toLowerCase();
  if (['true', '1', 'yes'].includes(normalized)) return true;
  if (['false', '0', 'no'].includes(normalized)) return false;
  return fallback;
}

const vercelUrl = process.env.VERCEL_URL?.trim();
const serverUrl =
  process.env.SERVER_URL?.trim() ||
  (vercelUrl ? `https://${vercelUrl}` : '');

function readFirstDefined(...values: Array<string | undefined>): string | undefined {
  return values.find((value) => value !== undefined && value.trim() !== '');
}

const sslcommerzSandboxValue = readFirstDefined(
  process.env.SSLCOMMERZ_SANDBOX,
  process.env.SSLCZ_SANDBOX,
);

export const env = {
  nodeEnv: process.env.NODE_ENV ?? 'development',
  port: Number(process.env.PORT) || 8000,
  mongodbUri: process.env.MONGODB_URI?.trim() ?? '',
  mongodbDb: process.env.MONGODB_DB?.trim() ?? '',
  mongodbAppDb: process.env.MONGODB_APP_DB?.trim() ?? '',
  clientUrl: stripTrailingSlash(process.env.CLIENT_URL ?? 'http://localhost:3000'),
  authUrl: stripTrailingSlash(process.env.AUTH_URL ?? ''),
  serverUrl: stripTrailingSlash(serverUrl),
  geminiApiKey: process.env.GEMINI_API_KEY?.trim() ?? '',
  geminiModel:
    process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite',
  sslcommerzStoreId:
    readFirstDefined(
      process.env.SSLCOMMERZ_STORE_ID,
      process.env.SSLCZ_STORE_ID,
    )?.trim() ?? '',
  sslcommerzStorePassword:
    readFirstDefined(
      process.env.SSLCOMMERZ_STORE_PASSWORD,
      process.env.SSLCZ_STORE_PASSWORD,
    )?.trim() ?? '',
  sslcommerzSandbox: readBoolean(sslcommerzSandboxValue, true),
};
