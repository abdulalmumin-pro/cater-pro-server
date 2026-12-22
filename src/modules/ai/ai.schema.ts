import { z } from 'zod';

const chatMessageSchema = z.object({
  role: z.enum(['user', 'assistant', 'model']),
  content: z
    .string()
    .trim()
    .min(1, 'Message content is required')
    .max(4000, 'Message content must be at most 4000 characters'),
});

const messagesPayloadSchema = z.object({
  messages: z
    .array(chatMessageSchema)
    .min(1, 'At least one message is required')
    .max(50, 'At most 50 messages are allowed')
    .refine(
      (messages) => messages.some((message) => message.role === 'user'),
      { message: 'At least one user message is required' },
    ),
});

// Accept both the canonical `{ messages: [...] }` payload and the legacy
// `{ message, history }` shape so older clients keep working.
export const chatRequestSchema = z.preprocess((value) => {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const record = value as Record<string, unknown>;
    if (
      !Array.isArray(record.messages) &&
      typeof record.message === 'string' &&
      record.message.trim()
    ) {
      const history = Array.isArray(record.history) ? record.history : [];
      return {
        messages: [...history, { role: 'user', content: record.message }],
      };
    }
  }

  return value;
}, messagesPayloadSchema);

export type ChatMessage = z.infer<typeof chatMessageSchema>;
export type ChatRequestInput = z.infer<typeof chatRequestSchema>;
