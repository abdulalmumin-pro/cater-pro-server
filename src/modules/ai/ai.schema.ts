import { z } from 'zod';

const chatMessageSchema = z.object({
  role: z.enum(['user', 'assistant', 'model']),
  content: z
    .string()
    .trim()
    .min(1, 'Message content is required')
    .max(4000, 'Message content must be at most 4000 characters'),
});

export const chatRequestSchema = z.object({
  messages: z
    .array(chatMessageSchema)
    .min(1, 'At least one message is required')
    .max(50, 'At most 50 messages are allowed')
    .refine(
      (messages) => messages.some((message) => message.role === 'user'),
      { message: 'At least one user message is required' },
    ),
});

export type ChatMessage = z.infer<typeof chatMessageSchema>;
export type ChatRequestInput = z.infer<typeof chatRequestSchema>;
