import type { IncomingMessage, ServerResponse } from 'node:http';
import app from '../src/app';

/**
 * Vercel serverless entry point. `vercel.json` rewrites all requests to this
 * function, and the Express app handles routing and cold-start readiness.
 */
export default function handler(
  req: IncomingMessage,
  res: ServerResponse,
): void {
  app(req, res);
}
