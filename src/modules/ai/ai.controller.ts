import type { Request, Response } from 'express';
import { ApiError } from '../../utils/ApiError';
import type { ChatRequestInput } from './ai.schema';
import * as aiService from './ai.service';

export const chat = async (req: Request, res: Response): Promise<void> => {
  try {
    const reply = await aiService.chat(req.body as ChatRequestInput);

    res.status(200).json({
      success: true,
      data: {
        reply,
        message: reply,
        content: reply,
        role: 'assistant',
      },
    });
  } catch (error) {
    if (error instanceof ApiError) {
      res.status(error.statusCode).json({
        success: false,
        message: error.message,
      });
      return;
    }

    throw error;
  }
};
