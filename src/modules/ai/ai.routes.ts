import { Router } from 'express';
import { createRateLimiter } from '../../middlewares/rateLimit';
import { validate } from '../../middlewares/validate';
import { chat } from './ai.controller';
import { chatRequestSchema } from './ai.schema';

const router = Router();

const chatRateLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 30,
  message: 'Too many assistant requests. Please wait a moment and try again.',
});

router.post('/chat', chatRateLimiter, validate(chatRequestSchema), chat);

export default router;
